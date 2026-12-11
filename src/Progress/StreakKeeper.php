<?php

namespace App\Progress;

use App\Entity\User;
use Psr\Clock\ClockInterface;

/**
 * The streak: the days in a row the player did something (a puzzle, a game, a lesson…).
 * A day missed starts it over; the best one is kept.
 */
final readonly class StreakKeeper
{
    public function __construct(
        private ClockInterface $clock,
    ) {
    }

    /** @return bool whether the streak grew today (the first activity of the day) */
    public function touch(User $player): bool
    {
        $today = $this->today();
        $last = $player->getLastActiveOn();
        if (null !== $last && $last->format('Y-m-d') === $today->format('Y-m-d')) {
            return false;
        }
        $continues = null !== $last && $last->format('Y-m-d') === $today->modify('-1 day')->format('Y-m-d');
        $player->setStreak($continues ? $player->getStreak() + 1 : 1, $today);

        return true;
    }

    /** The streak as it stands today: still alive if the player was active today or yesterday. */
    public function current(User $player): int
    {
        $last = $player->getLastActiveOn();
        if (null === $last) {
            return 0;
        }
        $yesterday = $this->today()->modify('-1 day')->format('Y-m-d');

        return $last->format('Y-m-d') >= $yesterday ? $player->getStreak() : 0;
    }

    /** Active today: the flame is lit. Otherwise it waits for today's first activity. */
    public function isLitToday(User $player): bool
    {
        return $player->getLastActiveOn()?->format('Y-m-d') === $this->today()->format('Y-m-d');
    }

    private function today(): \DateTimeImmutable
    {
        return $this->clock->now()->setTime(0, 0);
    }
}
