<?php

namespace App\Player;

use App\Entity\User;

/**
 * Someone named in a page: a player of Hortus ([$user]: their pseudo here, their avatar, their profile), or
 * someone met elsewhere (their name there, and their page on that site when they have one). Drawn by
 * templates/_ui/player.html.twig, found by People.
 */
final readonly class Person
{
    /**
     * @param string|null $url their page: here for someone met on Lichess (what Lichess tells of them, LichessPlayerController),
     *                         on Chess.com for someone met there; null for a player of Hortus, a bot, someone without an account
     */
    public function __construct(
        public string $name,
        public ?User $user = null,
        public ?string $url = null,
    ) {
    }

    public static function of(User $user): self
    {
        return new self($user->getUsername(), $user);
    }

    /** Their page is on another site: opened beside the app. */
    public function isOutside(): bool
    {
        return null !== $this->url && str_starts_with($this->url, 'http');
    }
}
