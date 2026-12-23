<?php

namespace App\Training;

use App\Entity\Mistake;
use App\Entity\PositionChallenge;
use App\Player\People;

/**
 * A position to correct, as its screen wants it (assets/controllers/mistake_controller.ts): with the engine's lines
 * the review kept, when it did, for Michel to explain it without searching again.
 */
final readonly class MistakeSheet
{
    public function __construct(
        private People $people,
    ) {
    }

    /** @return array<string, mixed> */
    public function of(Mistake $mistake, string $resultUrl): array
    {
        $ply = $mistake->getGame()->getAnalysis()[$mistake->getPly() - 1] ?? [];

        return [
            'id' => $mistake->getId(),
            'fen' => $mistake->getFen(),
            'played' => $mistake->getPlayed(),
            'best' => $mistake->getBest(),
            'resultUrl' => $resultUrl,
            'opponent' => $this->people->opponentOf($mistake->getGame())->name,
            'moveLabel' => $mistake->getMoveLabel(),
            'motif' => $mistake->getMotif(),
            // The move before it, that some ideas are only seen with, is read from the game.
            'pgn' => $mistake->getGame()->getPgn(),
            'ply' => $mistake->getPly(),
            'line' => self::moves($ply['evidence']['best'] ?? null, $mistake->getBest()),
            'reply' => self::moves($ply['evidence']['reply'] ?? null),
        ];
    }

    /** @return array<string, mixed> a friend's position: what they had played is said, not against whom */
    public function ofFriend(PositionChallenge $challenge, string $resultUrl): array
    {
        return [
            'id' => $challenge->getId(),
            'fen' => $challenge->getFen(),
            'played' => $challenge->getPlayed(),
            'best' => $challenge->getBest(),
            'resultUrl' => $resultUrl,
            'opponent' => '',
            'friend' => $challenge->getSender()->getUsername(),
            'moveLabel' => $challenge->getPlayed(),
            'motif' => $challenge->getMotif(),
            'pgn' => null,
            'ply' => 0,
            'line' => null,
            'reply' => null,
        ];
    }

    /**
     * @param array<string, mixed>|null $line  a line of the review (App\Review\ReviewRecorder::line)
     * @param string|null               $start the move it must begin with
     *
     * @return list<string>|null
     */
    private static function moves(?array $line, ?string $start = null): ?array
    {
        $moves = $line['moves'] ?? null;

        return \is_array($moves) && $moves && (null === $start || $moves[0] === $start) ? $moves : null;
    }
}
