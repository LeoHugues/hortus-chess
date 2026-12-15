<?php

namespace App\Entity;

use App\Repository\InvitationRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * A link a player gives a friend to join: one use, a week to use it, revocable. The friend's account
 * (here and at the identity provider) is made from it, and it remembers who invited whom.
 *
 * The link is used once the friend has their passkey, not before: from their form to their passkey it is
 * "pending" (a guest, not used yet), and opening it again, in any browser, takes them back to that step.
 */
#[ORM\Entity(repositoryClass: InvitationRepository::class)]
class Invitation
{
    /** How long a link stays valid. */
    public const DAYS = 7;
    /** How many links a player may have waiting at once (the admins have no limit). */
    public const QUOTA = 3;

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 16, unique: true)]
    private string $code;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $inviter;

    /** Who it is for, as the inviter put it ("Julie"): only for them to find their way in their links. */
    #[ORM\Column(length: 40, nullable: true)]
    private ?string $note;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column]
    private \DateTimeImmutable $expiresAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $revokedAt = null;

    /** The player who joined with it, or is joining (pending: no passkey yet). */
    #[ORM\OneToOne]
    #[ORM\JoinColumn(unique: true, nullable: true, onDelete: 'SET NULL')]
    private ?User $guest = null;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $usedAt = null;

    public function __construct(User $inviter, ?string $note = null, ?\DateTimeImmutable $now = null)
    {
        $now ??= new \DateTimeImmutable();
        $this->inviter = $inviter;
        $this->note = null === $note || '' === trim($note) ? null : mb_substr(trim($note), 0, 40);
        $this->code = self::newCode();
        $this->createdAt = $now;
        $this->expiresAt = $now->modify(\sprintf('+%d days', self::DAYS));
    }

    /** 12 letters and digits without the look-alikes (0/O, 1/l/I): easy to read back if need be. */
    private static function newCode(): string
    {
        $alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
        $code = '';
        for ($i = 0; $i < 12; ++$i) {
            $code .= $alphabet[random_int(0, \strlen($alphabet) - 1)];
        }

        return $code;
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getCode(): string
    {
        return $this->code;
    }

    public function getInviter(): User
    {
        return $this->inviter;
    }

    public function getNote(): ?string
    {
        return $this->note;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getExpiresAt(): \DateTimeImmutable
    {
        return $this->expiresAt;
    }

    public function getGuest(): ?User
    {
        return $this->guest;
    }

    public function getUsedAt(): ?\DateTimeImmutable
    {
        return $this->usedAt;
    }

    public function isUsed(): bool
    {
        return null !== $this->usedAt;
    }

    public function isRevoked(): bool
    {
        return null !== $this->revokedAt;
    }

    public function isExpired(?\DateTimeImmutable $now = null): bool
    {
        return ($now ?? new \DateTimeImmutable()) >= $this->expiresAt;
    }

    /** The friend has filled the form in, but has no passkey yet: they cannot sign in, and are not a player yet. */
    public function isPending(): bool
    {
        return null !== $this->guest && !$this->isUsed();
    }

    /** Still waiting for a friend (or for their passkey): neither used, nor revoked, nor out of date. */
    public function isOpen(?\DateTimeImmutable $now = null): bool
    {
        return !$this->isUsed() && !$this->isRevoked() && !$this->isExpired($now);
    }

    public function revoke(): void
    {
        $this->revokedAt ??= new \DateTimeImmutable();
    }

    public function reserveFor(User $guest): void
    {
        if (!$this->isOpen() || $this->guest) {
            throw new \LogicException('This invitation is no longer open.');
        }
        $this->guest = $guest;
    }

    /** The friend starts over: the link is as new. */
    public function release(): void
    {
        if ($this->isUsed()) {
            throw new \LogicException('This invitation has been used.');
        }
        $this->guest = null;
    }
}
