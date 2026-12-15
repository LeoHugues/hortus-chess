<?php

namespace App\Entity;

use App\Enum\CallState;
use App\Enum\Speed;
use App\Play\TimeControl;
use App\Repository\GameCallRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * « 3 + 2, qui vient ? » : a player calls their friends to a game with a clock, and the first who takes it plays.
 * Lichess does not let an app look for a stranger in blitz; between players of Hortus, the game is a Lichess
 * challenge, sent and accepted at once (src/Play/GameCalls.php). A call lasts a few minutes.
 */
#[ORM\Entity(repositoryClass: GameCallRepository::class)]
#[ORM\Index(name: 'game_call_open', columns: ['expires_at'])]
class GameCall
{
    /** Long enough for a friend to see the notification, short enough for the player to wait. */
    public const LASTS = '+5 minutes';
    private const BEGINS_WITHIN = '-45 seconds';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $player;

    #[ORM\Column]
    private int $minutes;

    #[ORM\Column]
    private int $increment;

    #[ORM\Column]
    private bool $rated;

    /** The pieces the player wants: white, black or random. */
    #[ORM\Column(length: 6)]
    private string $color;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column]
    private \DateTimeImmutable $expiresAt;

    /** Over: withdrawn, taken, or expired and tidied up. */
    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $closedAt = null;

    /** The friend who plays it. */
    #[ORM\ManyToOne]
    #[ORM\JoinColumn(onDelete: 'SET NULL')]
    private ?User $takenBy = null;

    /** The game on Lichess, once it has begun. */
    #[ORM\Column(length: 12, nullable: true)]
    private ?string $gameId = null;

    public function __construct(User $player, TimeControl $clock, bool $rated, string $color)
    {
        $this->player = $player;
        $this->minutes = $clock->minutes;
        $this->increment = $clock->increment;
        $this->rated = $rated;
        $this->color = $color;
        $this->createdAt = new \DateTimeImmutable();
        $this->expiresAt = $this->createdAt->modify(self::LASTS);
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPlayer(): User
    {
        return $this->player;
    }

    public function getClock(): TimeControl
    {
        return new TimeControl($this->minutes, $this->increment);
    }

    public function getSpeed(): Speed
    {
        return $this->getClock()->speed();
    }

    public function isRated(): bool
    {
        return $this->rated;
    }

    public function getColor(): string
    {
        return $this->color;
    }

    /** The pieces left to the one who takes it. */
    public function colorLeft(): string
    {
        return match ($this->color) {
            'white' => 'black',
            'black' => 'white',
            default => 'random',
        };
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function state(): CallState
    {
        return match (true) {
            null !== $this->gameId => CallState::Playing,
            null === $this->closedAt => $this->secondsLeft() > 0 ? CallState::Open : CallState::Over,
            // Lichess answers within a few seconds: past that, the game will not come.
            null !== $this->takenBy && $this->closedAt > new \DateTimeImmutable(self::BEGINS_WITHIN) => CallState::Starting,
            default => CallState::Over,
        };
    }

    /** The two players of the game it began. */
    public function isPlayedBy(User $player): bool
    {
        return $player === $this->player || $player === $this->takenBy;
    }

    public function secondsLeft(): int
    {
        return max(0, $this->expiresAt->getTimestamp() - time());
    }

    public function getTakenBy(): ?User
    {
        return $this->takenBy;
    }

    public function getGameId(): ?string
    {
        return $this->gameId;
    }

    public function begin(string $gameId): void
    {
        $this->gameId = $gameId;
    }
}
