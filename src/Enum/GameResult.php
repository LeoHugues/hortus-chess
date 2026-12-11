<?php

namespace App\Enum;

/** A game's outcome from the point of view of the app's player. */
enum GameResult: string
{
    case Win = 'win';
    case Loss = 'loss';
    case Draw = 'draw';
    case Ongoing = 'ongoing';

    /** From the PGN result ("1-0", "0-1", "1/2-1/2", "*") and the colour the player had. */
    public static function fromPgn(string $result, string $color): self
    {
        return match ($result) {
            '1-0' => 'white' === $color ? self::Win : self::Loss,
            '0-1' => 'black' === $color ? self::Win : self::Loss,
            '1/2-1/2' => self::Draw,
            default => self::Ongoing,
        };
    }

    public function label(): string
    {
        return match ($this) {
            self::Win => 'Victoire',
            self::Loss => 'Défaite',
            self::Draw => 'Nulle',
            self::Ongoing => 'En cours',
        };
    }
}
