<?php

namespace App\Review;

use App\Entity\Game;
use App\Entity\User;
use App\Repository\GameRepository;
use App\Repository\MistakeRepository;
use App\Settings\Habits;

/**
 * What the review of a game has to know of its reader, for Michel to choose his moments and his words
 * (assets/chess/domain/coach/Journey.ts): their level, and the mistakes that come back from game to game.
 */
final readonly class ReviewReader
{
    public function __construct(private GameRepository $games, private MistakeRepository $mistakes)
    {
    }

    /** @return array{level: string|null, rating: int|null, habits: array<string, int>} */
    public function of(User $reader, Game $game): array
    {
        // Nobody reads the habits of a friend.
        return $this->levelOf($reader, $game) + ['habits' => $game->getPlayer() === $reader ? $this->mistakes->lessonsBefore($game) : []];
    }

    /**
     * The level the coach speaks at: of a game, the same wherever it is told again (« Mes erreurs »).
     *
     * @return array{level: string|null, rating: int|null}
     */
    public function levelOf(User $reader, ?Game $game = null): array
    {
        return [
            // What they said of themselves; else the page goes by the rating.
            'level' => CoachLevel::tryFrom(Habits::get($reader, Habits::COACH_LEVEL) ?? '')?->value,
            'rating' => $game?->getPlayerRating() ?? $this->ratingOf($game?->getPlayer() ?? $reader),
        ];
    }

    /** Against a bot nobody has a rating: the player's own, at the site they follow, or else at the puzzles, which run higher. */
    private function ratingOf(User $player): ?int
    {
        $platform = Habits::platform($player, $player);
        $ratings = null === $platform ? [] : $this->games->latestRatings($player, $platform);
        $puzzles = $player->getLichessPuzzleRating();

        return $ratings['rapid'] ?? $ratings['blitz'] ?? (null === $puzzles ? null : $puzzles - 200);
    }
}
