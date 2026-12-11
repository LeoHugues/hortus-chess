<?php

namespace App\Entity;

use App\Repository\LessonProgressRepository;
use Doctrine\ORM\Mapping as ORM;

/** How far a player went in a lesson or an opening of the "Apprendre" tab. */
#[ORM\Entity(repositoryClass: LessonProgressRepository::class)]
#[ORM\UniqueConstraint(name: 'lesson_once', columns: ['player_id', 'slug'])]
class LessonProgress
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'player_id', nullable: false, onDelete: 'CASCADE')]
    private User $player;

    /** "lesson:le-clouage" or "opening:italienne". */
    #[ORM\Column(length: 80)]
    private string $slug;

    #[ORM\Column]
    private int $step = 0;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $completedAt = null;

    #[ORM\Column]
    private \DateTimeImmutable $updatedAt;

    public function __construct(User $player, string $slug)
    {
        $this->player = $player;
        $this->slug = $slug;
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getPlayer(): User
    {
        return $this->player;
    }

    public function getSlug(): string
    {
        return $this->slug;
    }

    public function getStep(): int
    {
        return $this->step;
    }

    public function reach(int $step): void
    {
        $this->step = max($this->step, $step);
        $this->updatedAt = new \DateTimeImmutable();
    }

    /** @return bool whether it was completed just now */
    public function complete(): bool
    {
        $this->updatedAt = new \DateTimeImmutable();
        if (null !== $this->completedAt) {
            return false;
        }
        $this->completedAt = new \DateTimeImmutable();

        return true;
    }

    public function isCompleted(): bool
    {
        return null !== $this->completedAt;
    }

    public function getCompletedAt(): ?\DateTimeImmutable
    {
        return $this->completedAt;
    }

    public function getUpdatedAt(): \DateTimeImmutable
    {
        return $this->updatedAt;
    }
}
