<?php

namespace App\Entity;

use App\Repository\DailyResultRepository;
use Doctrine\ORM\Mapping as ORM;

/** How a player did on the puzzle of the day, the same for everyone: their first try, shown to their friends. */
#[ORM\Entity(repositoryClass: DailyResultRepository::class)]
#[ORM\UniqueConstraint(name: 'daily_result_player_puzzle', columns: ['player_id', 'puzzle'])]
#[ORM\Index(name: 'daily_result_puzzle', columns: ['puzzle'])]
class DailyResult
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'player_id', nullable: false, onDelete: 'CASCADE')]
    private User $player;

    /** Lichess's id of the puzzle: the day changes with it (it is not midnight here when Lichess changes it). */
    #[ORM\Column(length: 8)]
    private string $puzzle;

    /** Found alone, at the first try. */
    #[ORM\Column]
    private bool $clean;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct(User $player, string $puzzle, bool $clean)
    {
        $this->player = $player;
        $this->puzzle = $puzzle;
        $this->clean = $clean;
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

    public function getPuzzle(): string
    {
        return $this->puzzle;
    }

    public function isClean(): bool
    {
        return $this->clean;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
