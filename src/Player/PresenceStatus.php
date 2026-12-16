<?php

namespace App\Player;

/** Where a player is now (Presence): online or not, the Lichess game they play, when they last opened a page. */
final readonly class PresenceStatus
{
    public function __construct(
        public bool $online,
        public ?string $playing = null,
        public ?\DateTimeImmutable $seenAt = null,
    ) {
    }
}
