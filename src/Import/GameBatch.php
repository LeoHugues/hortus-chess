<?php

namespace App\Import;

/** The games a site gave for a span of time, the newest first. */
final readonly class GameBatch
{
    /**
     * @param list<array<string, mixed>> $games as the site describes them
     * @param \DateTimeImmutable|null    $cutAt when there were more than asked for: the date of the oldest one given,
     *                                          what is before being still unknown
     */
    public function __construct(
        public array $games,
        public ?\DateTimeImmutable $cutAt = null,
    ) {
    }
}
