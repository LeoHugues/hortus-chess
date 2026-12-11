<?php

namespace App\Entity;

use App\Repository\EarnedBadgeRepository;
use Doctrine\ORM\Mapping as ORM;

/** A badge a player earned (see App\Progress\Badge for the catalogue). */
#[ORM\Entity(repositoryClass: EarnedBadgeRepository::class)]
#[ORM\UniqueConstraint(name: 'badge_once', columns: ['player_id', 'code'])]
class EarnedBadge
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'player_id', nullable: false, onDelete: 'CASCADE')]
    private User $player;

    #[ORM\Column(length: 40)]
    private string $code;

    #[ORM\Column]
    private \DateTimeImmutable $earnedAt;

    public function __construct(User $player, string $code)
    {
        $this->player = $player;
        $this->code = $code;
        $this->earnedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPlayer(): User
    {
        return $this->player;
    }

    public function getCode(): string
    {
        return $this->code;
    }

    public function getEarnedAt(): \DateTimeImmutable
    {
        return $this->earnedAt;
    }
}
