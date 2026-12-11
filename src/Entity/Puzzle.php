<?php

namespace App\Entity;

use App\Repository\PuzzleRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * A puzzle, in the format of the Lichess puzzle database (CC0): the position before the opponent's
 * move, then the moves in UCI — the first is the opponent's, the player answers every other one.
 */
#[ORM\Entity(repositoryClass: PuzzleRepository::class)]
#[ORM\Index(name: 'puzzle_rating', columns: ['rating'])]
class Puzzle
{
    #[ORM\Id]
    #[ORM\Column(length: 8)]
    private string $id;

    #[ORM\Column(length: 100)]
    private string $fen;

    /** Space-separated UCI moves, e.g. "e2e4 e7e5 d1h5". */
    #[ORM\Column(type: 'text')]
    private string $moves;

    #[ORM\Column]
    private int $rating;

    #[ORM\Column]
    private int $ratingDeviation;

    #[ORM\Column]
    private int $popularity;

    #[ORM\Column]
    private int $plays;

    /** Space-padded (" fork short middlegame ") so that a theme can be found with a LIKE. */
    #[ORM\Column(length: 255)]
    private string $themes;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $gameUrl;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $openingTags;

    /**
     * @param list<string> $moves
     * @param list<string> $themes
     */
    public function __construct(string $id, string $fen, array $moves, int $rating, int $ratingDeviation = 80, int $popularity = 90, int $plays = 0, array $themes = [], ?string $gameUrl = null, ?string $openingTags = null)
    {
        $this->id = $id;
        $this->fen = $fen;
        $this->moves = implode(' ', $moves);
        $this->rating = $rating;
        $this->ratingDeviation = $ratingDeviation;
        $this->popularity = $popularity;
        $this->plays = $plays;
        $this->themes = ' '.implode(' ', $themes).' ';
        $this->gameUrl = $gameUrl;
        $this->openingTags = $openingTags;
    }

    public function getId(): string
    {
        return $this->id;
    }

    public function getFen(): string
    {
        return $this->fen;
    }

    /** @return list<string> */
    public function getMoves(): array
    {
        return explode(' ', $this->moves);
    }

    public function getRating(): int
    {
        return $this->rating;
    }

    public function getRatingDeviation(): int
    {
        return $this->ratingDeviation;
    }

    public function getPopularity(): int
    {
        return $this->popularity;
    }

    public function getPlays(): int
    {
        return $this->plays;
    }

    public function countPlay(): void
    {
        ++$this->plays;
    }

    /** @return list<string> */
    public function getThemes(): array
    {
        return array_values(array_filter(explode(' ', $this->themes)));
    }

    public function hasTheme(string $theme): bool
    {
        return str_contains($this->themes, ' '.$theme.' ');
    }

    public function getGameUrl(): ?string
    {
        return $this->gameUrl;
    }

    /** @return list<string> */
    public function getOpeningTags(): array
    {
        return $this->openingTags ? explode(' ', $this->openingTags) : [];
    }

    /** "white" or "black": the side the player has, the opposite of the side to move in the FEN. */
    public function getPlayerColor(): string
    {
        return 'w' === explode(' ', $this->fen)[1] ? 'black' : 'white';
    }

    /** How many moves the player must find. */
    public function getLength(): int
    {
        return intdiv(\count($this->getMoves()), 2);
    }
}
