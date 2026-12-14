<?php

namespace App\Puzzle;

/**
 * A puzzle as Lichess gives it (https://lichess.org/api#tag/puzzles): the game it comes from, in SAN up
 * to the opponent's move that sets it, and the solution in UCI from there. The board in the browser
 * replays the game to find the position (assets/chess/domain/LichessPuzzle.ts).
 */
final readonly class LichessPuzzle
{
    /**
     * @param list<string> $solution the player's moves and the opponent's answers, in UCI
     * @param list<string> $themes   Lichess's tags (see PuzzleThemes)
     */
    public function __construct(
        public string $id,
        public int $rating,
        public int $plays,
        public array $solution,
        public array $themes,
        public string $pgn,
        public int $initialPly,
        public ?string $gameId = null,
    ) {
    }

    /** @param array<string, mixed> $data a "PuzzleAndGame" of the API: {game: {…}, puzzle: {…}} */
    public static function fromApi(array $data): ?self
    {
        $puzzle = $data['puzzle'] ?? null;
        $game = $data['game'] ?? null;
        if (!\is_array($puzzle) || !\is_array($game) || !isset($puzzle['id'], $puzzle['solution'], $puzzle['initialPly'], $game['pgn'])) {
            return null;
        }

        return new self(
            (string) $puzzle['id'],
            (int) ($puzzle['rating'] ?? 1500),
            (int) ($puzzle['plays'] ?? 0),
            array_values(array_map('strval', (array) $puzzle['solution'])),
            array_values(array_map('strval', (array) ($puzzle['themes'] ?? []))),
            (string) $game['pgn'],
            (int) $puzzle['initialPly'],
            isset($game['id']) ? (string) $game['id'] : null,
        );
    }

    /**
     * The side the player takes: the one to move once the game is replayed up to the opponent's move
     * (the ply at index initialPly), that is after initialPly + 1 plies.
     */
    public function playerColor(): string
    {
        return 1 === $this->initialPly % 2 ? 'white' : 'black';
    }

    /** How many moves the player has to find. */
    public function moves(): int
    {
        return intdiv(\count($this->solution) + 1, 2);
    }

    /** @return array{id: string, pgn: string, initialPly: int, solution: list<string>, rating: int, themes: list<string>} what the board in the browser needs (the themes for Michel, once it is over) */
    public function toArray(): array
    {
        return ['id' => $this->id, 'pgn' => $this->pgn, 'initialPly' => $this->initialPly, 'solution' => $this->solution, 'rating' => $this->rating, 'themes' => $this->themes];
    }
}
