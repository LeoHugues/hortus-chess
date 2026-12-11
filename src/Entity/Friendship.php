<?php

namespace App\Entity;

use App\Enum\FriendshipStatus;
use App\Repository\FriendshipRepository;
use Doctrine\ORM\Mapping as ORM;

/** A friend request from one player to another; once accepted, they are friends both ways. */
#[ORM\Entity(repositoryClass: FriendshipRepository::class)]
#[ORM\UniqueConstraint(name: 'friendship_pair', columns: ['requester_id', 'addressee_id'])]
class Friendship
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $requester;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $addressee;

    #[ORM\Column(enumType: FriendshipStatus::class)]
    private FriendshipStatus $status = FriendshipStatus::Pending;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $acceptedAt = null;

    public function __construct(User $requester, User $addressee)
    {
        if ($requester === $addressee) {
            throw new \InvalidArgumentException('One cannot befriend oneself.');
        }
        $this->requester = $requester;
        $this->addressee = $addressee;
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getRequester(): User
    {
        return $this->requester;
    }

    public function getAddressee(): User
    {
        return $this->addressee;
    }

    public function getStatus(): FriendshipStatus
    {
        return $this->status;
    }

    public function isAccepted(): bool
    {
        return FriendshipStatus::Accepted === $this->status;
    }

    public function accept(): void
    {
        $this->status = FriendshipStatus::Accepted;
        $this->acceptedAt = new \DateTimeImmutable();
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getAcceptedAt(): ?\DateTimeImmutable
    {
        return $this->acceptedAt;
    }

    public function other(User $one): User
    {
        return $one === $this->requester ? $this->addressee : $this->requester;
    }
}
