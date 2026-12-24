<?php

namespace App\Entity;

use App\Repository\PositionChallengeRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * « Trouveras-tu mieux que moi ? »: a position a player went wrong in, sent to a friend. The position is copied: the
 * challenge outlives the mistake (a game deleted or reviewed again).
 */
#[ORM\Entity(repositoryClass: PositionChallengeRepository::class)]
#[ORM\UniqueConstraint(name: 'position_challenge_once', columns: ['sender_id', 'receiver_id', 'fen'])]
class PositionChallenge
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $sender;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $receiver;

    #[ORM\Column(length: 100)]
    private string $fen;

    /** What the sender had played, « 12. Fxe5 ». */
    #[ORM\Column(length: 20)]
    private string $played;

    /** The engine's move, in UCI. */
    #[ORM\Column(length: 5)]
    private string $best;

    #[ORM\Column(length: 30, nullable: true)]
    private ?string $motif;

    /** Null until the friend has tried. */
    #[ORM\Column(nullable: true)]
    private ?bool $found = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $answeredAt = null;

    public function __construct(Mistake $mistake, User $receiver)
    {
        $this->sender = $mistake->getPlayer();
        $this->receiver = $receiver;
        $this->fen = $mistake->getFen();
        $this->played = $mistake->getMoveLabel();
        $this->best = $mistake->getBest();
        $this->motif = $mistake->getMotif();
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getSender(): User
    {
        return $this->sender;
    }

    public function getReceiver(): User
    {
        return $this->receiver;
    }

    public function getFen(): string
    {
        return $this->fen;
    }

    /** The side to move: the one the friend takes. */
    public function getColor(): string
    {
        return 'b' === (explode(' ', $this->fen)[1] ?? 'w') ? 'black' : 'white';
    }

    public function getPlayed(): string
    {
        return $this->played;
    }

    public function getBest(): string
    {
        return $this->best;
    }

    public function getMotif(): ?string
    {
        return $this->motif;
    }

    public function isFound(): ?bool
    {
        return $this->found;
    }

    public function isAnswered(): bool
    {
        return null !== $this->answeredAt;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getAnsweredAt(): ?\DateTimeImmutable
    {
        return $this->answeredAt;
    }

    /** @return bool whether it is the first answer: the only one that counts */
    public function answer(bool $found): bool
    {
        if ($this->isAnswered()) {
            return false;
        }
        $this->found = $found;
        $this->answeredAt = new \DateTimeImmutable();

        return true;
    }
}
