<?php

namespace App\Puzzle;

use App\Progress\Badge;

/**
 * The player's level in puzzles: the milestones of the badges, from the pawn (1200 on Lichess) to the
 * king (2200), and how far the next one is. One rating, Lichess's, for the badges, the screen and the
 * level: Chess.com's is shown apart (ChessComPuzzles), the two do not measure the same thing.
 */
final readonly class PuzzleLevel
{
    /** Below the first milestone, the bar starts here. */
    private const FLOOR = 800;

    private function __construct(
        public ?int $rating,
        public ?Badge $reached,
        public ?Badge $next,
    ) {
    }

    public static function of(?int $rating): self
    {
        $reached = null;
        $next = null;
        foreach (self::milestones() as $milestone) {
            if (null !== $rating && $rating >= $milestone->puzzleRating()) {
                $reached = $milestone;
            } else {
                $next = $milestone;
                break;
            }
        }

        return new self($rating, $reached, $next);
    }

    /** @return list<Badge> the milestones, the lowest first */
    public static function milestones(): array
    {
        return array_values(array_filter(Badge::cases(), static fn (Badge $b) => null !== $b->puzzleRating()));
    }

    /** « Palier du Cavalier », or « Vers le Palier du Pion » before the first one. */
    public function title(): string
    {
        return $this->reached?->title() ?? 'Vers le '.lcfirst((string) $this->next?->title());
    }

    /** The next milestone's piece: « le Fou », « la Tour »; null at the last one. */
    public function nextName(): ?string
    {
        return null === $this->next ? null : str_replace(['Palier du ', 'Palier de la '], ['le ', 'la '], $this->next->title());
    }

    /** Between 0 and 1: the way from the last milestone (or the floor) to the next one. */
    public function progress(): float
    {
        if (null === $this->next) {
            return 1.0;
        }
        $from = $this->reached?->puzzleRating() ?? self::FLOOR;
        $to = (int) $this->next->puzzleRating();

        return max(0.0, min(1.0, ((float) ($this->rating ?? $from) - $from) / ($to - $from)));
    }

    /** The points still to win for the next milestone. */
    public function toGo(): ?int
    {
        return null === $this->next ? null : max(0, (int) $this->next->puzzleRating() - (int) ($this->rating ?? 0));
    }

    /** @return array<string, mixed> for the puzzle screen */
    public function toArray(): array
    {
        return [
            'title' => $this->title(),
            'piece' => ($this->reached ?? $this->next)?->piece(),
            'next' => $this->next?->title(),
            'nextRating' => $this->next?->puzzleRating(),
            'toGo' => $this->toGo(),
            'progress' => round($this->progress(), 3),
        ];
    }
}
