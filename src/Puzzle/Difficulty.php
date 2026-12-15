<?php

namespace App\Puzzle;

/**
 * How hard the next puzzles are, as Lichess chooses them: relative to the player's own puzzle rating
 * (https://lichess.org/api#tag/puzzles/GET/api/puzzle/next).
 */
enum Difficulty: string
{
    /** The lowest rating on Lichess. */
    private const LOWEST = 400;

    case Easiest = 'easiest';
    case Easier = 'easier';
    case Normal = 'normal';
    case Harder = 'harder';
    case Hardest = 'hardest';

    public function label(): string
    {
        return match ($this) {
            self::Easiest => 'Très facile',
            self::Easier => 'Facile',
            self::Normal => 'Normal',
            self::Harder => 'Difficile',
            self::Hardest => 'Très difficile',
        };
    }

    /** What Lichess adds to the player's rating to choose a puzzle. */
    public function offset(): int
    {
        return match ($this) {
            self::Easiest => -600,
            self::Easier => -300,
            self::Normal => 0,
            self::Harder => 300,
            self::Hardest => 600,
        };
    }

    /** « autour de 1 540 »: the rating aimed at, to the nearest ten; how it compares to the player when unknown. */
    public function around(?int $rating): string
    {
        if (null === $rating) {
            return match (true) {
                $this->offset() < 0 => 'sous ton niveau',
                $this->offset() > 0 => 'au-dessus de ton niveau',
                default => 'à ton niveau',
            };
        }

        return 'autour de '.number_format((int) round(max(self::LOWEST, $rating + $this->offset()), -1), 0, ',', "\u{202F}");
    }
}
