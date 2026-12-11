<?php

namespace App\Progress;

/**
 * The puzzle path ("Problèmes"): levels of ten puzzles, each a little harder than the one before.
 * Every fifth level is a milestone named after a piece, from the pawn to the king.
 */
final class PathPlan
{
    public const PUZZLES_PER_LEVEL = 10;
    public const MILESTONE_EVERY = 5;

    /** The piece of each milestone, in turn (then the king again and again). */
    private const MILESTONES = ['P' => 'Pion', 'N' => 'Cavalier', 'B' => 'Fou', 'R' => 'Tour', 'Q' => 'Dame', 'K' => 'Roi'];

    /** The level one starts at for each level declared at sign-up. */
    public const STARTS = [
        'debutant' => ['label' => 'Je débute', 'detail' => 'Je connais les règles', 'level' => 1, 'rating' => 800],
        'intermediaire' => ['label' => 'Je joue de temps en temps', 'detail' => 'Environ 1 000 à 1 400', 'level' => 8, 'rating' => 1200],
        'confirme' => ['label' => 'Je joue en club', 'detail' => 'Environ 1 400 à 1 800', 'level' => 16, 'rating' => 1600],
        'expert' => ['label' => 'Je suis fort', 'detail' => 'Au-delà de 1 800', 'level' => 24, 'rating' => 2000],
    ];

    /** The puzzle rating aimed at in a level: 450 at level 1, then 50 more per level. */
    public static function ratingFor(int $level): int
    {
        return min(3000, 400 + 50 * $level);
    }

    public static function isMilestone(int $level): bool
    {
        return 0 === $level % self::MILESTONE_EVERY;
    }

    /** @return array{piece: string, name: string} */
    public static function milestone(int $level): array
    {
        $index = min(intdiv($level, self::MILESTONE_EVERY) - 1, \count(self::MILESTONES) - 1);
        $piece = array_keys(self::MILESTONES)[max(0, $index)];

        return ['piece' => $piece, 'name' => self::MILESTONES[$piece]];
    }

    public static function nextMilestone(int $level): int
    {
        return (intdiv($level - 1, self::MILESTONE_EVERY) + 1) * self::MILESTONE_EVERY;
    }

    /**
     * The levels drawn on the path around the current one: two done, the current one, then up to the
     * next milestone (included), from the top of the screen (the furthest) to the bottom.
     *
     * @return list<array{level: int, state: string, milestone: bool}>
     */
    public static function window(int $current): array
    {
        $levels = [];
        $last = max(self::nextMilestone($current), $current + 3);
        for ($level = $last; $level >= max(1, $current - 2); --$level) {
            $levels[] = [
                'level' => $level,
                'state' => $level < $current ? 'done' : ($level === $current ? 'current' : 'locked'),
                'milestone' => self::isMilestone($level),
            ];
        }

        return $levels;
    }
}
