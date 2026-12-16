<?php

namespace App\Stats;

use App\Enum\GameSource;
use App\Enum\Speed;

/** The figures of a player on one site, over a span, for one cadence or all of them (PlayerStatsReader). */
final readonly class PlayerStats
{
    /**
     * @param list<SpeedFigures>                     $speeds  the cadences played this year, in their order
     * @param SpeedFigures|null                      $speed   the one shown; null: all of them
     * @param array{win: int, draw: int, loss: int}  $record
     * @param list<Bucket>                           $buckets
     * @param \DateTimeImmutable|null                $countedFrom when the games are only known since a later day than the span
     * @param bool                                   $coming   what is missing is on its way (the import in the background)
     */
    public function __construct(
        public GameSource $source,
        public Period $period,
        public array $speeds,
        public ?SpeedFigures $speed,
        public array $record,
        public array $buckets,
        public ?Curve $curve,
        public ?\DateTimeImmutable $countedFrom,
        public bool $coming,
    ) {
    }

    public function total(): int
    {
        return array_sum($this->record);
    }

    /** The tallest column. */
    public function tallest(): int
    {
        return max([1, ...array_map(static fn (Bucket $bucket): int => $bucket->total(), $this->buckets)]);
    }

    public function shows(Speed $speed): bool
    {
        return $this->speed?->speed === $speed;
    }
}
