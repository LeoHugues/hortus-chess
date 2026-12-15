<?php

namespace App\Stats;

/** A column of the results: a day, a week or a month, and what was won, drawn and lost in it. */
final class Bucket
{
    /** @var array{win: int, draw: int, loss: int} */
    public array $record = ['win' => 0, 'draw' => 0, 'loss' => 0];

    public function __construct(
        public readonly \DateTimeImmutable $from,
        public readonly \DateTimeImmutable $to,
        public readonly string $label, // « Semaine du 8 décembre »
        public readonly string $tick,  // « 8 déc »
    ) {
    }

    public function total(): int
    {
        return array_sum($this->record);
    }
}
