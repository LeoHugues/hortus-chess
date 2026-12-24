<?php

namespace App\Play;

/**
 * A bot to play against: a character with a strength, played by Stockfish in the browser.
 * The engine settings are sent to the page as they are (see assets/chess/domain/BotPlayer.ts).
 */
final readonly class Bot
{
    public function __construct(
        public string $id,
        public string $name,
        public int $elo,
        public string $bio,
        public string $piece,
        public string $tone,
        /** Stockfish's "Skill Level", 0 to 20. */
        public int $skill,
        /** The search depth; null when the time decides. */
        public ?int $depth,
        /** The thinking time per move, in milliseconds. */
        public int $movetime,
        /** Stockfish's own strength limit ("UCI_Elo", 1320 and up); null to rely on skill and depth. */
        public ?int $uciElo = null,
        /** The chance, from 0 to 1, of a slip instead: how beginners play. */
        public float $randomness = 0.0,
        /** The same in an endgame, when it differs: who is fragile there, or at home. */
        public ?float $endgameRandomness = null,
        /**
         * What it likes, among moves about as good: « knights », « attack », « tactics » (it never leaves a piece
         * standing there), « trades » (towards an endgame); null for the engine's own choice.
         */
        public ?string $taste = null,
        /** @var list<string> The openings it knows: lines in SAN, played as long as the game follows them. */
        public array $repertoire = [],
    ) {
    }

    /** @return array<string, mixed> */
    public function engineSettings(): array
    {
        return [
            'skill' => $this->skill,
            'depth' => $this->depth,
            'movetime' => $this->movetime,
            'uciElo' => $this->uciElo,
            'randomness' => $this->randomness,
            'endgameRandomness' => $this->endgameRandomness ?? $this->randomness,
            'taste' => $this->taste,
            'repertoire' => $this->repertoire,
        ];
    }
}
