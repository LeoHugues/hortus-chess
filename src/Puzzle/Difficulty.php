<?php

namespace App\Puzzle;

/**
 * How hard the next puzzles are, as Lichess chooses them: relative to the player's own puzzle rating
 * (https://lichess.org/api#tag/puzzles/GET/api/puzzle/next).
 */
enum Difficulty: string
{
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
}
