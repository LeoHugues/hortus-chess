<?php

namespace App\Entity;

use App\Repository\RushRaceRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * The race of the day: the same puzzles in the same order for everyone, so that the scores compare
 * (App\Puzzle\DailyRace). Made by the first player who opens it that day.
 */
#[ORM\Entity(repositoryClass: RushRaceRepository::class)]
class RushRace
{
    /** The day, « 2026-12-24 ». */
    #[ORM\Id]
    #[ORM\Column(length: 10)]
    private string $day;

    /** @var list<array<string, mixed>> the puzzles, the easiest first (App\Puzzle\LichessPuzzle::toArray) */
    #[ORM\Column]
    private array $puzzles;

    /** @param list<array<string, mixed>> $puzzles */
    public function __construct(string $day, array $puzzles)
    {
        $this->day = $day;
        $this->puzzles = $puzzles;
    }

    public function getDay(): string
    {
        return $this->day;
    }

    /** @return list<array<string, mixed>> */
    public function getPuzzles(): array
    {
        return $this->puzzles;
    }
}
