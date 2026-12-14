<?php

namespace App\Entity;

use App\Repository\PlannedMoveRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * A move the player planned in a correspondence game on Lichess, played for them by the watch
 * (src/Play/PlannedMoves.php) once it is their turn at that point of the game:
 *
 * - a conditional move: at that ply, if the position is this one (the opponent answered as foreseen);
 * - a move « whatever he plays » (no position): at that ply, whatever the opponent's move, as long as it is legal.
 *
 * Lichess offers conditional premoves on its site only, not to the applications: the app keeps them.
 */
#[ORM\Entity(repositoryClass: PlannedMoveRepository::class)]
#[ORM\Index(name: 'planned_move_game', columns: ['player_id', 'game_id'])]
class PlannedMove
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $player;

    #[ORM\Column(length: 12)]
    private string $gameId;

    /** How many moves (of both sides) are played when this one is: 2 for White's second move, after 1.e4 e5. */
    #[ORM\Column]
    private int $ply;

    /** The position it answers (the placement of the pieces, as in a FEN), or null: whatever the opponent played. */
    #[ORM\Column(length: 100, nullable: true)]
    private ?string $position;

    #[ORM\Column(length: 5)]
    private string $uci;

    /** What the player reads: « si 3…Cf6, 4.Fc4 ». */
    #[ORM\Column(length: 60)]
    private string $label;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct(User $player, string $gameId, int $ply, ?string $position, string $uci, string $label)
    {
        $this->player = $player;
        $this->gameId = $gameId;
        $this->ply = $ply;
        $this->position = $position;
        $this->uci = $uci;
        $this->label = $label;
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getPlayer(): User
    {
        return $this->player;
    }

    public function getGameId(): string
    {
        return $this->gameId;
    }

    public function getPly(): int
    {
        return $this->ply;
    }

    public function getPosition(): ?string
    {
        return $this->position;
    }

    public function getUci(): string
    {
        return $this->uci;
    }

    public function getLabel(): string
    {
        return $this->label;
    }

    /** Whether it is the move to play at this ply, in this position (the placement of a FEN). */
    public function answers(int $ply, string $placement): bool
    {
        return $this->ply === $ply && (null === $this->position || $this->position === $placement);
    }

    /** @return array{ply: int, position: ?string, uci: string, label: string} */
    public function toArray(): array
    {
        return ['ply' => $this->ply, 'position' => $this->position, 'uci' => $this->uci, 'label' => $this->label];
    }
}
