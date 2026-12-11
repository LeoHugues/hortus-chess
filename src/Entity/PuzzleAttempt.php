<?php

namespace App\Entity;

use App\Enum\PuzzleMode;
use App\Repository\PuzzleAttemptRepository;
use Doctrine\ORM\Mapping as ORM;

/** A puzzle tried by a player: solved or not, and what it did to their rating. */
#[ORM\Entity(repositoryClass: PuzzleAttemptRepository::class)]
#[ORM\Index(name: 'attempt_player_date', columns: ['player_id', 'created_at'])]
class PuzzleAttempt
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'player_id', nullable: false, onDelete: 'CASCADE')]
    private User $player;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Puzzle $puzzle;

    #[ORM\Column(enumType: PuzzleMode::class)]
    private PuzzleMode $mode;

    #[ORM\Column]
    private bool $solved;

    /** Solved, but with a hint or after a mistake taken back: not counted as a clean win. */
    #[ORM\Column]
    private bool $helped;

    #[ORM\Column(nullable: true)]
    private ?int $ratingBefore;

    #[ORM\Column(nullable: true)]
    private ?int $ratingAfter;

    #[ORM\Column]
    private int $seconds;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct(User $player, Puzzle $puzzle, PuzzleMode $mode, bool $solved, bool $helped, int $seconds, ?int $ratingBefore = null, ?int $ratingAfter = null)
    {
        $this->player = $player;
        $this->puzzle = $puzzle;
        $this->mode = $mode;
        $this->solved = $solved;
        $this->helped = $helped;
        $this->seconds = max(0, $seconds);
        $this->ratingBefore = $ratingBefore;
        $this->ratingAfter = $ratingAfter;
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

    public function getPuzzle(): Puzzle
    {
        return $this->puzzle;
    }

    public function getMode(): PuzzleMode
    {
        return $this->mode;
    }

    public function isSolved(): bool
    {
        return $this->solved;
    }

    public function isHelped(): bool
    {
        return $this->helped;
    }

    public function isClean(): bool
    {
        return $this->solved && !$this->helped;
    }

    public function getRatingBefore(): ?int
    {
        return $this->ratingBefore;
    }

    public function getRatingAfter(): ?int
    {
        return $this->ratingAfter;
    }

    public function getRatingDiff(): ?int
    {
        return null === $this->ratingBefore || null === $this->ratingAfter ? null : $this->ratingAfter - $this->ratingBefore;
    }

    public function getSeconds(): int
    {
        return $this->seconds;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
