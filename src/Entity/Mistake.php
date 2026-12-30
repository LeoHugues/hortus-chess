<?php

namespace App\Entity;

use App\Repository\MistakeRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * A position from one of the player's games where they went wrong (a mistake or a blunder found by the
 * review): "Mes erreurs" serves it back until the better move is found three times, days apart. Found again at
 * once, it proves nothing: a find only counts once the position has rested.
 */
#[ORM\Entity(repositoryClass: MistakeRepository::class)]
#[ORM\UniqueConstraint(name: 'mistake_ply', columns: ['game_id', 'ply'])]
class Mistake
{
    /** Found this many times in a row, each after its rest, a mistake is considered learnt and leaves the list. */
    public const MASTERED_AFTER = 3;

    /** After each find, the days before the position comes back. */
    private const RESTS = [1 => 2, 2 => 7];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'player_id', nullable: false, onDelete: 'CASCADE')]
    private User $player;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Game $game;

    /** The ply (half-move, from 1) of the move played. */
    #[ORM\Column]
    private int $ply;

    /** The position before the move. */
    #[ORM\Column(length: 100)]
    private string $fen;

    #[ORM\Column(length: 10)]
    private string $played;

    /** The engine's move, in UCI. */
    #[ORM\Column(length: 5)]
    private string $best;

    /** "mistake" or "blunder". */
    #[ORM\Column(length: 10)]
    private string $severity;

    /** Winning chances lost, in percentage points. */
    #[ORM\Column]
    private float $loss;

    #[ORM\Column]
    private int $streak = 0;

    #[ORM\Column]
    private int $tries = 0;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $lastTriedAt = null;

    /** The position rests until then; null when it can be served now. */
    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $dueAt = null;

    /** The idea that was missed, one of Lichess's themes (App\Puzzle\PuzzleThemes), when it has a name. */
    #[ORM\Column(length: 30, nullable: true)]
    private ?string $motif = null;

    /**
     * What the mistake has to teach (lessonOf, assets/chess/domain/coach/Lessons.ts): « threat », a threat not seen;
     * « chance:fork », a fork missed. The habit behind it, where the motif is a theme to train.
     */
    #[ORM\Column(length: 30, nullable: true)]
    private ?string $lesson = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct(User $player, Game $game, int $ply, string $fen, string $played, string $best, string $severity, float $loss)
    {
        $this->player = $player;
        $this->game = $game;
        $this->ply = $ply;
        $this->fen = $fen;
        $this->played = $played;
        $this->best = $best;
        $this->severity = 'blunder' === $severity ? 'blunder' : 'mistake';
        $this->loss = $loss;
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

    public function getGame(): Game
    {
        return $this->game;
    }

    public function getPly(): int
    {
        return $this->ply;
    }

    public function getFen(): string
    {
        return $this->fen;
    }

    public function getPlayed(): string
    {
        return $this->played;
    }

    public function getBest(): string
    {
        return $this->best;
    }

    public function getSeverity(): string
    {
        return $this->severity;
    }

    public function getLoss(): float
    {
        return $this->loss;
    }

    public function getStreak(): int
    {
        return $this->streak;
    }

    public function getTries(): int
    {
        return $this->tries;
    }

    public function getLastTriedAt(): ?\DateTimeImmutable
    {
        return $this->lastTriedAt;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getDueAt(): ?\DateTimeImmutable
    {
        return $this->dueAt;
    }

    public function isDue(?\DateTimeImmutable $now = null): bool
    {
        return !$this->isMastered() && (null === $this->dueAt || $this->dueAt <= ($now ?? new \DateTimeImmutable()));
    }

    public function getMotif(): ?string
    {
        return $this->motif;
    }

    public function setMotif(?string $motif): static
    {
        $this->motif = $motif;

        return $this;
    }

    public function getLesson(): ?string
    {
        return $this->lesson;
    }

    public function setLesson(?string $lesson): static
    {
        $this->lesson = $lesson;

        return $this;
    }

    /** The game reviewed again: the engine may have changed its mind on the move; what the player learnt stays. */
    public function reviewAgain(string $best, string $severity, float $loss): static
    {
        $this->best = $best;
        $this->severity = 'blunder' === $severity ? 'blunder' : 'mistake';
        $this->loss = $loss;

        return $this;
    }

    /** The days before it comes back, null when nothing holds it. */
    public function daysOfRest(): ?int
    {
        return self::RESTS[$this->streak] ?? null;
    }

    /** @return bool whether the find counted (the position had rested) */
    public function record(bool $found, ?\DateTimeImmutable $now = null): bool
    {
        $now ??= new \DateTimeImmutable();
        $due = $this->isDue($now);
        ++$this->tries;
        $this->lastTriedAt = $now;
        if (!$found) {
            $this->streak = 0;
            $this->dueAt = null;

            return false;
        }
        if (!$due) {
            return false;
        }
        ++$this->streak;
        $rest = self::RESTS[$this->streak] ?? null;
        $this->dueAt = null === $rest ? null : $now->setTime(0, 0)->modify("+$rest days");

        return true;
    }

    public function isMastered(): bool
    {
        return $this->streak >= self::MASTERED_AFTER;
    }

    /** "12. Fxe5" or "12… Fxe5": the move number as in a score sheet. */
    public function getMoveLabel(): string
    {
        $number = intdiv($this->ply + 1, 2);

        return $number.(1 === $this->ply % 2 ? '. ' : '… ').$this->played;
    }
}
