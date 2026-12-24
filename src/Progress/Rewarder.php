<?php

namespace App\Progress;

use App\Entity\User;
use App\Entity\XpEntry;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Grants XP for an action: notes it for the week's league, lights the day's streak, tells when a level
 * is reached and which badges were earned. The caller flushes.
 */
final readonly class Rewarder
{
    /** XP of each action. */
    public const XP = [
        'puzzle_clean' => 12,
        'puzzle_helped' => 4,
        'puzzle_failed' => 1,
        'puzzle_streak' => 10,
        'daily_puzzle' => 20,
        'session_done' => 20,
        'rush_point' => 2,
        'game_win' => 30,
        'game_draw' => 15,
        'game_loss' => 10,
        'review' => 15,
        'review_feat' => 5,
        'mistake_fixed' => 6,
        'lesson_step' => 4,
        'lesson_done' => 40,
        'opening_learnt' => 25,
        'endgame_done' => 30,
    ];

    public function __construct(
        private EntityManagerInterface $em,
        private StreakKeeper $streaks,
        private BadgeAwarder $badges,
    ) {
    }

    public function grant(User $player, string $reason, int $times = 1): Reward
    {
        $amount = (self::XP[$reason] ?? throw new \InvalidArgumentException(\sprintf('No XP for "%s".', $reason))) * $times;
        $before = Level::fromXp($player->getXp())->number;
        if ($amount > 0) {
            $player->addXp($amount);
            $this->em->persist(new XpEntry($player, $amount, $reason));
        }
        $level = Level::fromXp($player->getXp());
        $grew = $this->streaks->touch($player);

        $reward = new Reward($amount, $level->number > $before ? $level->number : null, $grew ? $player->getStreak() : null);
        $reward->badges = $this->badges->check($player);
        $reward->level = $level;

        return $reward;
    }
}
