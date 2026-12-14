<?php

namespace App\Entity;

use App\Repository\PushDeviceRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * A phone where the player uses the app, where the notifications go (src/Notification/PushSender.php):
 *
 * - the Android app, known by its Firebase Cloud Messaging token, given on each start
 *   (assets/controllers/notifications_controller.ts);
 * - the web app (iPhone, browsers), known by its Web Push subscription: the push service's address as
 *   the token, and the browser's keys to encrypt for it (assets/controllers/web_push_controller.ts).
 *
 * A phone its push service no longer knows is forgotten.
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

    /** The browser's public key (Web Push only), base64url. */
    #[ORM\Column(length: 100, nullable: true)]
    private ?string $p256dh = null;

    /** The browser's authentication secret (Web Push only), base64url. */
    #[ORM\Column(length: 50, nullable: true)]
    private ?string $auth = null;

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

    /** A web app's subscription rather than the Android app's Firebase token. */
    public function isWeb(): bool
    {
        return null !== $this->p256dh;
    }

    public function getP256dh(): ?string
    {
        return $this->p256dh;
    }

    public function getAuth(): ?string
    {
        return $this->auth;
    }

    /** The keys of a Web Push subscription: the browser may renew them. */
    public function withKeys(string $p256dh, string $auth): static
    {
        $this->p256dh = $p256dh;
        $this->auth = $auth;

        return $this;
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
