<?php

namespace App\Puzzle;

use App\Entity\Puzzle;
use App\Entity\User;
use App\Progress\PathPlan;
use App\Repository\PuzzleRepository;

/** Chooses the next puzzle of each mode. */
final readonly class PuzzleSelector
{
    public function __construct(
        private PuzzleRepository $puzzles,
    ) {
    }

    /**
     * A puzzle of the current path level: around the level's rating, a little higher as the level fills,
     * and a notch higher again on the milestones.
     */
    public function forPath(User $player): ?Puzzle
    {
        $level = $player->getPathLevel();
        $rating = PathPlan::ratingFor($level) + 4 * $player->getPathProgress() + (PathPlan::isMilestone($level) ? 60 : 0);

        return $this->puzzles->findFresh($player, $rating);
    }

    /** Rated training: around the player's puzzle rating, or of a theme. */
    public function forRating(User $player, ?string $theme = null): ?Puzzle
    {
        return $this->puzzles->findFresh($player, (int) round($player->getPuzzleRating()), $theme);
    }
}
