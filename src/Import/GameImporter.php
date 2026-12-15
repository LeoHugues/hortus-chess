<?php

namespace App\Import;

use App\ChessCom\ChessComApi;
use App\Entity\Game;
use App\Entity\GameHistory;
use App\Entity\User;
use App\Enum\GameSource;
use App\Lichess\LichessApi;
use App\Lichess\RatingHistory;
use App\Repository\GameHistoryRepository;
use App\Repository\GameRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;

/**
 * Brings the player's games from Lichess and Chess.com. Each site has its own history (App\Entity\GameHistory),
 * so that one out of reach loses nothing of what was played there:
 *
 * - refresh(): the new ones since the last time; the first time, the last few months, at once;
 * - extend(): a month further back, until a year is known. Asked by the background command
 *   (App\Command\ImportGamesCommand), never by a page.
 */
final readonly class GameImporter
{
    /** How far back the first import goes, while the player waits. */
    public const FIRST_IMPORT_MONTHS = 3;
    /** How far back the history goes in the end: what the figures of a year need. */
    private const HORIZON = '-1 year';

    private const REFRESH_LIMIT = 300;
    private const EXTEND_LIMIT = 1000;

    public function __construct(
        private LichessApi $lichess,
        private ChessComApi $chesscom,
        private LichessGameMapper $lichessMapper,
        private ChessComGameMapper $chesscomMapper,
        private GameRepository $games,
        private GameHistoryRepository $histories,
        private RatingHistory $ratings,
        private EntityManagerInterface $em,
        private LoggerInterface $logger,
    ) {
    }

    /** The new games of every site linked. */
    public function import(User $player): ImportReport
    {
        $report = new ImportReport();
        foreach ([GameSource::Lichess, GameSource::ChessCom] as $source) {
            if (null !== $player->accountOn($source)) {
                $this->refresh($player, $source, $report);
            }
        }

        return $report;
    }

    /** The games played on a site since the last time. False when it does not answer: the next time will do. */
    public function refresh(User $player, GameSource $source, ImportReport $report = new ImportReport()): bool
    {
        $account = (string) $player->accountOn($source);
        $now = new \DateTimeImmutable();
        $known = $this->histories->of($player, $source);
        $since = $known?->getKnownTo()->modify('-1 day') ?? $now->modify(\sprintf('-%d months', self::FIRST_IMPORT_MONTHS));
        try {
            $batch = $this->fetch($source, $account, $since, null, self::REFRESH_LIMIT);
            $finished = GameSource::Lichess === $source ? $this->correspondence($account) : [];
        } catch (\Throwable $e) {
            $this->logger->warning('{site} import failed: {message}', ['site' => $source->label(), 'message' => $e->getMessage()]);
            $report->errors[] = \sprintf('%s n’a pas pu être lu.', $source->label());

            return false;
        }

        // More new games than asked for: what is before the oldest one is to be read again, from there back.
        $from = $batch->cutAt ?? $known?->getKnownFrom() ?? $since;
        $history = $known ?? $this->histories->findOneBy(['player' => $player, 'source' => $source]);
        if (null === $history) {
            $this->em->persist(new GameHistory($player, $source, $account, $from, $now));
        } else {
            $history->restart($account, $from, $now);
        }
        $player->setGamesImportedAt($now);
        $report->imported[$source->value] += $this->keep($player, $source, $account, [...$batch->games, ...$finished]);

        return true;
    }

    /**
     * The games of the month before what is known. False when there is nothing further back to look for, or when
     * the site does not answer (an exception).
     *
     * @throws \Throwable when the site does not answer
     */
    public function extend(User $player, GameSource $source): bool
    {
        $history = $this->histories->of($player, $source);
        if (null === $history || !self::canExtend($history)) {
            return false;
        }
        $account = (string) $player->accountOn($source);
        $from = $history->getKnownFrom();
        $since = $from->modify('first day of this month midnight');
        if ($since >= $from) {
            $since = $from->modify('first day of previous month midnight');
        }
        $batch = $this->fetch($source, $account, $since, $from, self::EXTEND_LIMIT);
        $history->reachBackTo($batch->cutAt ?? $since);
        $this->keep($player, $source, $account, $batch->games);

        return true;
    }

    public static function canExtend(GameHistory $history): bool
    {
        return $history->getKnownFrom() > self::horizon();
    }

    private static function horizon(): \DateTimeImmutable
    {
        return (new \DateTimeImmutable(self::HORIZON))->modify('first day of this month midnight');
    }

    private function fetch(GameSource $source, string $account, \DateTimeImmutable $since, ?\DateTimeImmutable $until, int $limit): GameBatch
    {
        return match ($source) {
            GameSource::Lichess => $this->fromLichess($account, $since, $until, $limit),
            GameSource::ChessCom => $this->fromChessCom($account, $since, $until, $limit),
            GameSource::Bot => new GameBatch([]),
        };
    }

    private function fromLichess(string $account, \DateTimeImmutable $since, ?\DateTimeImmutable $until, int $limit): GameBatch
    {
        $games = iterator_to_array($this->lichess->games($account, $since, $limit, $until), false);
        $oldest = \count($games) >= $limit ? intdiv((int) (end($games)['createdAt'] ?? 0), 1000) : 0;

        return new GameBatch($games, $oldest > 0 ? (new \DateTimeImmutable())->setTimestamp($oldest) : null);
    }

    /**
     * The last games in correspondence, whenever they began: Lichess files a game under the day it was created, and
     * one begun weeks ago, finished yesterday, is not among those « since » the last import.
     *
     * @return list<array<string, mixed>>
     */
    private function correspondence(string $account): array
    {
        return iterator_to_array($this->lichess->games($account, self::horizon(), 50, perfType: 'correspondence'), false);
    }

    /** Chess.com files the games by month, the one they ended in. */
    private function fromChessCom(string $account, \DateTimeImmutable $since, ?\DateTimeImmutable $until, int $limit): GameBatch
    {
        $games = [];
        foreach (array_reverse($this->chesscom->archives($account)) as $url) {
            if (!preg_match('#/(\d{4})/(\d{2})$#', $url, $m)) {
                continue;
            }
            // A day of margin on both sides: their months are not cut at our midnight.
            $month = new \DateTimeImmutable("$m[1]-$m[2]-01");
            if (null !== $until && $month->modify('-1 day') > $until) {
                continue;
            }
            if ($month->modify('+1 month +1 day') < $since) {
                break;
            }
            foreach (array_reverse($this->chesscom->archive($url)) as $json) {
                $end = (int) ($json['end_time'] ?? 0);
                if ($end < $since->getTimestamp() || (null !== $until && $end > $until->getTimestamp())) {
                    continue;
                }
                $games[] = $json;
                if (\count($games) >= $limit) {
                    return new GameBatch($games, (new \DateTimeImmutable())->setTimestamp($end));
                }
            }
        }

        return new GameBatch($games);
    }

    /**
     * Keeps those not here yet, and all that changed with them.
     *
     * @param list<array<string, mixed>> $jsons
     */
    private function keep(User $player, GameSource $source, string $account, array $jsons): int
    {
        $games = [];
        foreach ($jsons as $json) {
            $game = GameSource::Lichess === $source ? $this->lichessMapper->map($player, $json, $account) : $this->chesscomMapper->map($player, $json, $account);
            if (null !== $game) {
                $games[$game->getExternalId()] ??= $game;
            }
        }
        $here = array_flip($this->games->knownIds($player, $source, array_map(static fn (Game $game): string => $game->getExternalId(), array_values($games))));
        $new = array_diff_key($games, $here);
        array_walk($new, fn (Game $game) => $this->em->persist($game));
        $this->em->flush();
        if ([] !== $new && GameSource::Lichess === $source) {
            $this->ratings->forget($account);
        }

        return \count($new);
    }
}
