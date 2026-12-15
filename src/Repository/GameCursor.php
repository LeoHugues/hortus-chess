<?php

namespace App\Repository;

use App\Entity\Game;

/**
 * A place in the list of a player's games, the latest first: just after this one. Unlike a page number, it does not
 * move when games come in at the top.
 */
final readonly class GameCursor implements \Stringable
{
    private function __construct(
        public \DateTimeImmutable $playedAt,
        public int $id,
    ) {
    }

    public static function after(Game $game): self
    {
        return new self($game->getPlayedAt(), (int) $game->getId());
    }

    public static function read(string $cursor): ?self
    {
        return preg_match('/^(\d{1,11})-(\d{1,18})$/', $cursor, $m)
            ? new self((new \DateTimeImmutable())->setTimestamp((int) $m[1]), (int) $m[2])
            : null;
    }

    public function __toString(): string
    {
        return $this->playedAt->getTimestamp().'-'.$this->id;
    }
}
