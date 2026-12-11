<?php

namespace App\Progress;

/**
 * The player's level from their XP: each level costs 100 XP more than the previous one
 * (level 2 at 100 XP, 3 at 300, 4 at 600…), and every band of levels has its title.
 */
final readonly class Level
{
    private const TITLES = [
        1 => 'Débutant',
        5 => 'Apprenti',
        10 => 'Tacticien',
        15 => 'Stratège',
        20 => 'Expert',
        30 => 'Maître',
        40 => 'Grand maître',
    ];

    public function __construct(
        public int $number,
        public int $xp,
    ) {
    }

    public static function fromXp(int $xp): self
    {
        $level = 1;
        while (self::threshold($level + 1) <= $xp) {
            ++$level;
        }

        return new self($level, $xp);
    }

    /** The XP needed to reach a level. */
    public static function threshold(int $level): int
    {
        return 50 * $level * ($level - 1);
    }

    public function title(): string
    {
        $title = self::TITLES[1];
        foreach (self::TITLES as $from => $name) {
            if ($this->number >= $from) {
                $title = $name;
            }
        }

        return $title;
    }

    public function xpIntoLevel(): int
    {
        return $this->xp - self::threshold($this->number);
    }

    public function xpForLevel(): int
    {
        return self::threshold($this->number + 1) - self::threshold($this->number);
    }

    /** Between 0 and 1. */
    public function progress(): float
    {
        return $this->xpIntoLevel() / $this->xpForLevel();
    }
}
