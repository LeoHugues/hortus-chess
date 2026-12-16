<?php

namespace App\Stats;

use App\Entity\User;
use App\Enum\GameSource;
use App\Enum\Speed;
use App\Import\GameImporter;
use App\Lichess\RatingHistory;
use App\Repository\GameHistoryRepository;
use App\Repository\GameRepository;

/**
 * Counts a player's games on one site: each has its own ratings and its own players, they are never added up. Only
 * games against people: those against Lichess's Stockfish are with the bots (GameRepository::outcomes).
 *
 * The rating over time is Lichess's own curve; for Chess.com, which gives none, it is made of the rating kept with
 * each rated game, as for Lichess when it does not answer.
 */
final readonly class PlayerStatsReader
{
    /** The choice of every cadence together. */
    public const ALL = 'toutes';

    public function __construct(
        private GameRepository $games,
        private GameHistoryRepository $histories,
        private RatingHistory $lichess,
    ) {
    }

    /** [$choice]: a cadence (Speed), or ALL; anything else, or a cadence not played there, is their usual one. */
    public function read(User $player, GameSource $source, Period $period, string $choice = '', \DateTimeImmutable $now = new \DateTimeImmutable()): PlayerStats
    {
        $start = $period->start($now);
        $year = min($start, Period::Year->start($now));
        $outcomes = $this->games->outcomes($player, $source, $year);
        $speeds = $this->speeds($player, $source, $outcomes, $year);

        $speed = null;
        if (self::ALL !== $choice) {
            $speed = $speeds[$choice] ?? null;
            foreach (null === $speed ? $speeds : [] as $candidate) {
                $speed = null === $speed || $candidate->yearGames > $speed->yearGames ? $candidate : $speed;
            }
        }

        $buckets = $period->buckets($now);
        $record = ['win' => 0, 'draw' => 0, 'loss' => 0];
        $at = 0;
        foreach ($outcomes as $game) {
            $result = $game['result']->value;
            if ($game['playedAt'] < $start || $game['playedAt'] > $now || !isset($record[$result])) {
                continue;
            }
            ++$speeds[$game['speed']->value]->record[$result];
            if (null !== $speed && $speed->speed !== $game['speed']) {
                continue;
            }
            ++$record[$result];
            while (isset($buckets[$at + 1]) && $game['playedAt'] >= $buckets[$at]->to) {
                ++$at;
            }
            ++$buckets[$at]->record[$result];
        }

        $history = GameSource::Bot === $source ? null : $this->histories->of($player, $source);

        return new PlayerStats(
            $source,
            $period,
            array_values($speeds),
            $speed,
            $record,
            $buckets,
            null === $speed ? null : Curve::of($speed->ratings, $start, $now),
            null !== $history && $history->getKnownFrom() > $start ? $history->getKnownFrom() : null,
            GameSource::Bot !== $source && (null === $history || GameImporter::canExtend($history)),
        );
    }

    /**
     * @param list<array{speed: Speed, result: \App\Enum\GameResult, playedAt: \DateTimeImmutable, rating: int|null, rated: bool}> $outcomes
     *
     * @return array<string, SpeedFigures> by cadence, in their order
     */
    private function speeds(User $player, GameSource $source, array $outcomes, \DateTimeImmutable $year): array
    {
        $official = GameSource::Lichess === $source ? $this->lichess->of((string) $player->getLichessUsername()) : [];
        $speeds = [];
        foreach (Speed::cases() as $speed) {
            $figures = new SpeedFigures($speed);
            $figures->ratings = $official[$speed->value] ?? [];
            $speeds[$speed->value] = $figures;
        }
        foreach ($outcomes as $game) {
            $figures = $speeds[$game['speed']->value];
            ++$figures->yearGames;
            if (!isset($official[$figures->speed->value]) && $game['rated'] && null !== $game['rating']) {
                $figures->ratings[] = ['date' => $game['playedAt'], 'rating' => $game['rating']];
            }
        }

        return array_filter($speeds, static fn (SpeedFigures $figures): bool => $figures->yearGames > 0
            || ([] !== $figures->ratings && $figures->ratings[\count($figures->ratings) - 1]['date'] >= $year));
    }
}
