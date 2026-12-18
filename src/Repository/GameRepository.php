<?php

namespace App\Repository;

use App\Entity\Game;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\ORM\QueryBuilder;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<Game> */
class GameRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Game::class);
    }

    /**
     * The latest first: those that follow a place in the list ([$after]), or everything down to it ([$downTo]).
     *
     * @return list<Game>
     */
    public function findRecent(User $player, int $limit = 20, ?GameSource $source = null, ?Speed $speed = null, ?GameResult $result = null, ?GameCursor $after = null, ?GameCursor $downTo = null): array
    {
        $qb = $this->from($player, $source)
            ->orderBy('g.playedAt', 'DESC')->addOrderBy('g.id', 'DESC')
            ->setMaxResults($limit);
        if ($speed) {
            $qb->andWhere('g.speed = :speed')->setParameter('speed', $speed);
        }
        if ($result) {
            $qb->andWhere('g.result = :result')->setParameter('result', $result);
        }
        if ($after) {
            $qb->andWhere('g.playedAt < :after OR (g.playedAt = :after AND g.id < :afterId)')
                ->setParameter('after', $after->playedAt)->setParameter('afterId', $after->id);
        }
        if ($downTo) {
            $qb->andWhere('g.playedAt > :downTo OR (g.playedAt = :downTo AND g.id >= :downToId)')
                ->setParameter('downTo', $downTo->playedAt)->setParameter('downToId', $downTo->id);
        }

        return $qb->getQuery()->getResult();
    }

    /** The last game played against someone, on a site (neither against a bot of the app nor against Lichess's). */
    public function lastOnline(User $player): ?Game
    {
        return $this->from($player, null)->andWhere('g.source != :bot')->andWhere('g.bot IS NULL')->setParameter('bot', GameSource::Bot)
            ->orderBy('g.playedAt', 'DESC')->addOrderBy('g.id', 'DESC')->setMaxResults(1)->getQuery()->getOneOrNullResult();
    }

    /** @return list<GameSource> where the player has games: the sites, then the bots (see from()) */
    public function sources(User $player): array
    {
        $sources = [];
        foreach ($this->createQueryBuilder('g')->select('g.source AS source, COUNT(g.id) AS games, COUNT(g.bot) AS bots')
            ->where('g.player = :player')->setParameter('player', $player)
            ->groupBy('g.source')->getQuery()->getArrayResult() as $row) {
            $bots = GameSource::Bot === $row['source'];
            if (!$bots && $row['games'] > $row['bots']) {
                $sources[$row['source']->value] = $row['source'];
            }
            if ($bots || $row['bots'] > 0) {
                $sources[GameSource::Bot->value] = GameSource::Bot;
            }
        }

        return array_values(array_filter([GameSource::Lichess, GameSource::ChessCom, GameSource::Bot], static fn (GameSource $source): bool => isset($sources[$source->value])));
    }

    public function countFor(User $player): int
    {
        return $this->count(['player' => $player]);
    }

    /**
     * @param list<string> $ids ids of games on their site
     *
     * @return list<string> those already kept
     */
    public function knownIds(User $player, GameSource $source, array $ids): array
    {
        $known = [];
        foreach (array_chunk($ids, 200) as $some) {
            $known = [...$known, ...$this->createQueryBuilder('g')->select('g.externalId')
                ->where('g.player = :player')->andWhere('g.source = :source')->andWhere('g.externalId IN (:ids)')
                ->setParameter('player', $player)->setParameter('source', $source)->setParameter('ids', $some)
                ->getQuery()->getSingleColumnResult()];
        }

        return array_map('strval', $known);
    }

    /**
     * Wins, losses and draws, overall or against one opponent (case-insensitive).
     *
     * @return array{win: int, loss: int, draw: int}
     */
    public function record(User $player, ?string $opponent = null, ?Speed $speed = null, ?GameSource $source = null): array
    {
        $qb = $this->from($player, $source)
            ->select('g.result AS result, COUNT(g.id) AS n')
            ->groupBy('g.result');
        if (null !== $opponent) {
            $qb->andWhere('LOWER(g.opponent) = :opponent')->setParameter('opponent', mb_strtolower($opponent));
        }
        if (null !== $speed) {
            $qb->andWhere('g.speed = :speed')->setParameter('speed', $speed);
        }
        $record = ['win' => 0, 'loss' => 0, 'draw' => 0];
        foreach ($qb->getQuery()->getArrayResult() as $row) {
            $result = $row['result'] instanceof GameResult ? $row['result']->value : (string) $row['result'];
            if (isset($record[$result])) {
                $record[$result] = (int) $row['n'];
            }
        }

        return $record;
    }

    /**
     * The player's last games against someone on a site, the latest first (case-insensitive).
     *
     * @return list<Game>
     */
    public function findAgainst(User $player, string $opponent, GameSource $source, int $limit = 5): array
    {
        return $this->from($player, $source)
            ->andWhere('LOWER(g.opponent) = :opponent')->setParameter('opponent', mb_strtolower($opponent))
            ->orderBy('g.playedAt', 'DESC')->addOrderBy('g.id', 'DESC')
            ->setMaxResults($limit)
            ->getQuery()->getResult();
    }

    /**
     * The player's games against another player of Hortus, on both sites: the games name the opponent as the
     * site does, not by their pseudo here.
     *
     * @return array{win: int, loss: int, draw: int}
     */
    public function recordAgainst(User $player, User $opponent): array
    {
        $total = ['win' => 0, 'loss' => 0, 'draw' => 0];
        foreach ([[GameSource::Lichess, $opponent->getLichessUsername()], [GameSource::ChessCom, $opponent->getChesscomUsername()]] as [$source, $name]) {
            if (null !== $name && '' !== $name) {
                foreach ($this->record($player, $name, source: $source) as $result => $count) {
                    $total[$result] += $count;
                }
            }
        }

        return $total;
    }

    /**
     * The latest rating the player had at each speed on a site (each has its own scale), from their rated games.
     *
     * @return array<string, int> speed value => rating
     */
    public function latestRatings(User $player, GameSource $source): array
    {
        $rows = $this->from($player, $source)->select('g.speed AS speed, g.playerRating AS rating')
            ->andWhere('g.playerRating IS NOT NULL')->andWhere('g.rated = true')
            ->orderBy('g.playedAt', 'DESC')->getQuery()->getArrayResult();
        $ratings = [];
        foreach ($rows as $row) {
            $ratings[$row['speed']->value] ??= (int) $row['rating'];
        }

        return $ratings;
    }

    /**
     * How each game of a site ended since a day, without the games themselves (their moves are long): what the
     * figures of a profile are made of (App\Stats\PlayerStatsReader).
     *
     * @return list<array{speed: Speed, result: GameResult, playedAt: \DateTimeImmutable, rating: int|null, rated: bool}> oldest first
     */
    public function outcomes(User $player, GameSource $source, \DateTimeImmutable $since): array
    {
        return $this->from($player, $source)
            ->select('g.speed AS speed, g.result AS result, g.playedAt AS playedAt, g.playerRating AS rating, g.rated AS rated')
            ->andWhere('g.playedAt >= :since')->setParameter('since', $since)
            ->orderBy('g.playedAt', 'ASC')->getQuery()->getArrayResult();
    }

    /**
     * The player's games on a site, against people; « Bot »: those against a bot, ours or Lichess's Stockfish.
     * Without a site, all of them.
     */
    private function from(User $player, ?GameSource $source): QueryBuilder
    {
        $qb = $this->createQueryBuilder('g')->where('g.player = :player')->setParameter('player', $player);
        if (GameSource::Bot === $source) {
            $qb->andWhere('g.source = :source OR g.bot IS NOT NULL')->setParameter('source', $source);
        } elseif (null !== $source) {
            $qb->andWhere('g.source = :source')->andWhere('g.bot IS NULL')->setParameter('source', $source);
        }

        return $qb;
    }

    /**
     * The opponents faced the most, with the record against each.
     *
     * @return list<array{opponent: string, games: int}>
     */
    public function frequentOpponents(User $player, int $limit = 5): array
    {
        $rows = $this->createQueryBuilder('g')
            ->select('g.opponent AS opponent, COUNT(g.id) AS games')
            ->where('g.player = :player')->andWhere('g.source != :bot')
            ->setParameter('player', $player)->setParameter('bot', GameSource::Bot)
            ->groupBy('g.opponent')->orderBy('games', 'DESC')
            ->setMaxResults($limit)->getQuery()->getArrayResult();

        return array_map(static fn (array $r) => ['opponent' => $r['opponent'], 'games' => (int) $r['games']], $rows);
    }

    /** @return list<Game> games played but not reviewed yet, newest first */
    public function findUnreviewed(User $player, int $limit = 10, ?GameSource $source = null): array
    {
        return $this->from($player, $source)->andWhere('g.analysis IS NULL')
            ->orderBy('g.playedAt', 'DESC')->setMaxResults($limit)
            ->getQuery()->getResult();
    }

    /** @return array<string, int> the openings played the most, name => count */
    public function favouriteOpenings(User $player, string $color, int $limit = 5): array
    {
        $rows = $this->createQueryBuilder('g')
            ->select('g.openingName AS name, COUNT(g.id) AS n')
            ->where('g.player = :player')->andWhere('g.color = :color')->andWhere('g.openingName IS NOT NULL')
            ->setParameter('player', $player)->setParameter('color', $color)
            ->groupBy('g.openingName')->orderBy('n', 'DESC')->setMaxResults($limit)
            ->getQuery()->getArrayResult();
        $openings = [];
        foreach ($rows as $row) {
            $openings[(string) $row['name']] = (int) $row['n'];
        }

        return $openings;
    }
}
