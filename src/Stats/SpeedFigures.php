<?php

namespace App\Stats;

use App\Enum\Speed;

/** A cadence of a player on a site: their rating there now, and their results over the span. */
final class SpeedFigures
{
    /** @var array{win: int, draw: int, loss: int} over the span shown */
    public array $record = ['win' => 0, 'draw' => 0, 'loss' => 0];

    /** Over the whole year: which cadence is theirs. */
    public int $yearGames = 0;

    /** @var list<array{date: \DateTimeImmutable, rating: int}> oldest first */
    public array $ratings = [];

    public function __construct(public readonly Speed $speed)
    {
    }

    public function rating(): ?int
    {
        return [] === $this->ratings ? null : $this->ratings[\count($this->ratings) - 1]['rating'];
    }

    public function total(): int
    {
        return array_sum($this->record);
    }
}
