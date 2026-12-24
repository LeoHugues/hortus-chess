<?php

namespace App\Entity;

use App\Repository\RushRunRepository;
use Doctrine\ORM\Mapping as ORM;

/** One run of the puzzle rush: as many puzzles as possible in the time, three mistakes and it ends. */
#[ORM\Entity(repositoryClass: RushRunRepository::class)]
#[ORM\UniqueConstraint(name: 'rush_run_race', columns: ['player_id', 'race_day'])]
class RushRun
{
    public const DURATIONS = [3 => '3 minutes', 5 => '5 minutes'];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'player_id', nullable: false, onDelete: 'CASCADE')]
    private User $player;

    #[ORM\Column]
    private int $minutes;

    #[ORM\Column]
    private int $score;

    #[ORM\Column]
    private int $highestRating;

    /** The race of the day it was (App\Entity\RushRace), « 2026-12-24 »; null for a race of one's own. */
    #[ORM\Column(length: 10, nullable: true)]
    private ?string $raceDay;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct(User $player, int $minutes, int $score, int $highestRating, ?string $raceDay = null)
    {
        $this->raceDay = $raceDay;
        $this->player = $player;
        $this->minutes = $minutes;
        $this->score = max(0, $score);
        $this->highestRating = $highestRating;
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPlayer(): User
    {
        return $this->player;
    }

    public function getMinutes(): int
    {
        return $this->minutes;
    }

    public function getScore(): int
    {
        return $this->score;
    }

    public function getHighestRating(): int
    {
        return $this->highestRating;
    }

    public function getRaceDay(): ?string
    {
        return $this->raceDay;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
