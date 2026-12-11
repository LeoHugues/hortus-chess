<?php

namespace App\Entity;

use App\Repository\XpEntryRepository;
use Doctrine\ORM\Mapping as ORM;

/** XP earned, line by line: the week's league among friends is the sum of these. */
#[ORM\Entity(repositoryClass: XpEntryRepository::class)]
#[ORM\Index(name: 'xp_player_date', columns: ['player_id', 'created_at'])]
class XpEntry
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'player_id', nullable: false, onDelete: 'CASCADE')]
    private User $player;

    #[ORM\Column]
    private int $amount;

    #[ORM\Column(length: 40)]
    private string $reason;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct(User $player, int $amount, string $reason)
    {
        $this->player = $player;
        $this->amount = $amount;
        $this->reason = $reason;
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getPlayer(): User
    {
        return $this->player;
    }

    public function getAmount(): int
    {
        return $this->amount;
    }

    public function getReason(): string
    {
        return $this->reason;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
