<?php

namespace App\Entity;

use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;
use App\Repository\GameRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * A finished game of the player's: against one of the app's bots, or imported from Lichess or
 * Chess.com. Its review (the engine's evaluation of every move) is computed in the browser and kept here.
 */
#[ORM\Entity(repositoryClass: GameRepository::class)]
#[ORM\UniqueConstraint(name: 'game_external', columns: ['player_id', 'source', 'external_id'])]
#[ORM\Index(name: 'game_player_date', columns: ['player_id', 'played_at'])]
class Game
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'player_id', nullable: false, onDelete: 'CASCADE')]
    private User $player;

    #[ORM\Column(enumType: GameSource::class)]
    private GameSource $source;

    /** The game's id on its platform (or a random one for a bot game), so that an import never doubles it. */
    #[ORM\Column(length: 64)]
    private string $externalId;

    #[ORM\Column(length: 5)]
    private string $color;

    #[ORM\Column(length: 60)]
    private string $opponent;

    #[ORM\Column(nullable: true)]
    private ?int $opponentRating;

    #[ORM\Column(nullable: true)]
    private ?int $playerRating;

    #[ORM\Column(enumType: GameResult::class)]
    private GameResult $result;

    /** How it ended: "mate", "resign", "outoftime", "stalemate", "draw", "repetition"… */
    #[ORM\Column(length: 30)]
    private string $termination;

    #[ORM\Column(enumType: Speed::class)]
    private Speed $speed;

    /** "600+5", "1/259200" (Chess.com daily) or "-" (no clock). */
    #[ORM\Column(length: 20)]
    private string $timeControl;

    #[ORM\Column]
    private bool $rated;

    #[ORM\Column(type: 'text')]
    private string $pgn;

    #[ORM\Column(length: 100)]
    private string $finalFen;

    #[ORM\Column(length: 3, nullable: true)]
    private ?string $eco = null;

    #[ORM\Column(length: 120, nullable: true)]
    private ?string $openingName = null;

    #[ORM\Column]
    private int $plies;

    #[ORM\Column]
    private \DateTimeImmutable $playedAt;

    #[ORM\Column(nullable: true)]
    private ?string $url = null;

    /** The bot's level for a game against one of the app's bots. */
    #[ORM\Column(length: 30, nullable: true)]
    private ?string $bot = null;

    #[ORM\Column(nullable: true)]
    private ?float $accuracy = null;

    #[ORM\Column(nullable: true)]
    private ?float $opponentAccuracy = null;

    /**
     * The review, ply by ply: [{cp, mate, best, class}], see assets/chess/domain/Review.ts.
     *
     * @var list<array<string, mixed>>|null
     */
    #[ORM\Column(nullable: true)]
    private ?array $analysis = null;

    /** When it brought its XP: a game finished here does once, even if an import had already brought it. */
    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $rewardedAt = null;

    public function __construct(User $player, GameSource $source, string $externalId, string $color, string $opponent, GameResult $result, string $termination, Speed $speed, string $timeControl, bool $rated, string $pgn, string $finalFen, int $plies, \DateTimeImmutable $playedAt)
    {
        $this->player = $player;
        $this->source = $source;
        $this->externalId = $externalId;
        $this->color = 'black' === $color ? 'black' : 'white';
        $this->opponent = mb_substr($opponent, 0, 60);
        $this->result = $result;
        $this->termination = mb_substr($termination, 0, 30);
        $this->speed = $speed;
        $this->timeControl = mb_substr($timeControl, 0, 20);
        $this->rated = $rated;
        $this->pgn = $pgn;
        $this->finalFen = $finalFen;
        $this->plies = $plies;
        $this->playedAt = $playedAt;
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPlayer(): User
    {
        return $this->player;
    }

    public function getSource(): GameSource
    {
        return $this->source;
    }

    public function getExternalId(): string
    {
        return $this->externalId;
    }

    public function getColor(): string
    {
        return $this->color;
    }

    public function getOpponent(): string
    {
        return $this->opponent;
    }

    public function getOpponentRating(): ?int
    {
        return $this->opponentRating;
    }

    public function getPlayerRating(): ?int
    {
        return $this->playerRating;
    }

    public function setRatings(?int $player, ?int $opponent): static
    {
        $this->playerRating = $player;
        $this->opponentRating = $opponent;

        return $this;
    }

    public function getResult(): GameResult
    {
        return $this->result;
    }

    public function getTermination(): string
    {
        return $this->termination;
    }

    public function getSpeed(): Speed
    {
        return $this->speed;
    }

    public function getTimeControl(): string
    {
        return $this->timeControl;
    }

    public function isRated(): bool
    {
        return $this->rated;
    }

    public function getPgn(): string
    {
        return $this->pgn;
    }

    public function getFinalFen(): string
    {
        return $this->finalFen;
    }

    public function getEco(): ?string
    {
        return $this->eco;
    }

    public function getOpeningName(): ?string
    {
        return $this->openingName;
    }

    public function setOpening(?string $eco, ?string $name): static
    {
        $this->eco = $eco ? mb_substr($eco, 0, 3) : null;
        $this->openingName = $name ? mb_substr($name, 0, 120) : null;

        return $this;
    }

    public function getPlies(): int
    {
        return $this->plies;
    }

    public function getPlayedAt(): \DateTimeImmutable
    {
        return $this->playedAt;
    }

    public function getUrl(): ?string
    {
        return $this->url;
    }

    public function setUrl(?string $url): static
    {
        $this->url = $url;

        return $this;
    }

    public function getBot(): ?string
    {
        return $this->bot;
    }

    public function setBot(?string $bot): static
    {
        $this->bot = $bot;

        return $this;
    }

    public function getAccuracy(): ?float
    {
        return $this->accuracy;
    }

    public function getOpponentAccuracy(): ?float
    {
        return $this->opponentAccuracy;
    }

    public function setAccuracies(?float $player, ?float $opponent): static
    {
        $this->accuracy = null === $player ? null : round($player, 1);
        $this->opponentAccuracy = null === $opponent ? null : round($opponent, 1);

        return $this;
    }

    /** @return list<array<string, mixed>>|null */
    public function getAnalysis(): ?array
    {
        return $this->analysis;
    }

    /** @param list<array<string, mixed>>|null $analysis */
    public function setAnalysis(?array $analysis): static
    {
        $this->analysis = $analysis;

        return $this;
    }

    public function isRewarded(): bool
    {
        return null !== $this->rewardedAt;
    }

    public function markRewarded(): static
    {
        $this->rewardedAt ??= new \DateTimeImmutable();

        return $this;
    }

    public function isReviewed(): bool
    {
        return null !== $this->analysis;
    }
}
