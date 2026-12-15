<?php

namespace App\Repository;

use App\Entity\Game;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<Game> */
class GameRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Game::class);
    }

    /** @return list<Game> */
    public function findRecent(User $player, int $limit = 20, int $offset = 0, ?GameSource $source = null, ?Speed $speed = null, ?GameResult $result = null): array
    {
        $qb = $this->createQueryBuilder('g')
            ->where('g.player = :player')->setParameter('player', $player)
            ->orderBy('g.playedAt', 'DESC')->addOrderBy('g.id', 'DESC')
            ->setFirstResult($offset)->setMaxResults($limit);
        if ($source) {
            $qb->andWhere('g.source = :source')->setParameter('source', $source);
        }
        if ($speed) {
            $qb->andWhere('g.speed = :speed')->setParameter('speed', $speed);
        }
        if ($result) {
            $qb->andWhere('g.result = :result')->setParameter('result', $result);
        }

        return $qb->getQuery()->getResult();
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
        $qb = $this->createQueryBuilder('g')
            ->select('g.result AS result, COUNT(g.id) AS n')
            ->where('g.player = :player')->setParameter('player', $player)
            ->groupBy('g.result');
        if (null !== $opponent) {
            $qb->andWhere('LOWER(g.opponent) = :opponent')->setParameter('opponent', mb_strtolower($opponent));
        }
        if (null !== $speed) {
            $qb->andWhere('g.speed = :speed')->setParameter('speed', $speed);
        }
        if (null !== $source) {
            $qb->andWhere('g.source = :source')->setParameter('source', $source);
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
     * The latest rating the player had at each speed, from their imported games: those of one site (each has
     * its own scale), or of both together.
     *
     * @return array<string, int> speed value => rating
     */
    public function latestRatings(User $player, ?GameSource $source = null): array
    {
        $ratings = [];
        $qb = $this->createQueryBuilder('g')
            ->where('g.player = :player')->andWhere('g.playerRating IS NOT NULL')->andWhere('g.rated = true')
            ->setParameter('player', $player)
            ->orderBy('g.playedAt', 'DESC')->setMaxResults(400);
        if (null !== $source) {
            $qb->andWhere('g.source = :source')->setParameter('source', $source);
        }
        foreach ($qb->getQuery()->getResult() as $game) {
            $ratings[$game->getSpeed()->value] ??= $game->getPlayerRating();
        }

        return $ratings;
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
        $qb = $this->createQueryBuilder('g')
            ->where('g.player = :player')->andWhere('g.analysis IS NULL')
            ->setParameter('player', $player)
            ->orderBy('g.playedAt', 'DESC')->setMaxResults($limit);
        if (null !== $source) {
            $qb->andWhere('g.source = :source')->setParameter('source', $source);
        }

        return $qb->getQuery()->getResult();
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
