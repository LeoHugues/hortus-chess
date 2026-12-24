<?php

namespace App\Play;

use App\Enum\Speed;

/**
 * A game under way as the server last heard of it: enough to draw its page at once (templates/online/game.html.twig),
 * before its stream has said anything to the browser. As JSON, what the page's own code starts from
 * (assets/chess/domain/Arrival.ts, « Glance »).
 */
final readonly class GameGlance implements \JsonSerializable
{
    /**
     * @param 'white'|'black'                          $color    the player's
     * @param string                                   $fen      the position to draw: the game's or, when the player has not
     *                                                           seen the opponent's last move, the one before it
     * @param string|null                              $lastMove the move that led there
     * @param array{fen: string, squares: string}|null $news     that last move, for the page to play before the player's eyes:
     *                                                           where it leads, and its two squares
     * @param array<string, mixed>                     $opponent as Lichess describes them (App\Player\People)
     * @param int|null                                 $timeLeft the seconds the player has left for this move
     */
    public function __construct(
        public string $color,
        public string $fen,
        public ?string $lastMove,
        public ?array $news,
        public array $opponent,
        public ?int $rating,
        public Speed $speed,
        public bool $rated,
        public bool $myTurn,
        public ?int $timeLeft,
    ) {
    }

    public function isCorrespondence(): bool
    {
        return Speed::Correspondence === $this->speed;
    }

    /** @return array<string, mixed> */
    public function jsonSerialize(): array
    {
        return ['color' => $this->color, 'correspondence' => $this->isCorrespondence(), 'fen' => $this->fen, 'lastMove' => $this->lastMove, 'news' => $this->news];
    }
}
