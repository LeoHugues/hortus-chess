<?php

namespace App\Entity;

use App\Repository\PushDeviceRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * A phone where the player uses the app, known by its Firebase Cloud Messaging token: the notifications
 * go there (src/Notification/PushSender.php). The app gives the token on each start
 * (assets/controllers/push_controller.ts); a token that Firebase no longer knows is forgotten.
 */
#[ORM\Entity(repositoryClass: PushDeviceRepository::class)]
#[ORM\UniqueConstraint(name: 'push_device_token', columns: ['token'])]
class PushDevice
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $player;

    #[ORM\Column(length: 512)]
    private string $token;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column]
    private \DateTimeImmutable $seenAt;

    public function __construct(User $player, string $token)
    {
        $this->player = $player;
        $this->token = $token;
        $this->createdAt = new \DateTimeImmutable();
        $this->seenAt = $this->createdAt;
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPlayer(): User
    {
        return $this->player;
    }

    public function getToken(): string
    {
        return $this->token;
    }

    public function getSeenAt(): \DateTimeImmutable
    {
        return $this->seenAt;
    }

    /** The phone gave its token again, maybe signed in as someone else. */
    public function seen(User $player): static
    {
        $this->player = $player;
        $this->seenAt = new \DateTimeImmutable();

        return $this;
    }
}
