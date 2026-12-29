<?php

namespace App\Training;

use App\Entity\Mistake;
use App\Entity\PositionChallenge;
use App\Player\People;
use App\Review\ReviewReader;

/**
 * A position to correct, as its screen wants it (assets/controllers/mistake_controller.ts): with what the review kept of
 * the moves around it, for the coach to explain it as he did there (assets/chess/domain/coach/Again.ts).
 */
final readonly class MistakeSheet
{
    public function __construct(
        private People $people,
        private ReviewReader $reader,
    ) {
    }

    /** @return array<string, mixed> */
    public function of(Mistake $mistake, string $resultUrl): array
    {
        $game = $mistake->getGame();

        return $this->reader->levelOf($mistake->getPlayer(), $game) + self::position($mistake) + [
            'resultUrl' => $resultUrl,
            'opponent' => $this->people->opponentOf($game)->name,
            'moveLabel' => $mistake->getMoveLabel(),
            'motif' => $mistake->getMotif(),
            'streak' => $mistake->getStreak(),
        ];
    }

    /**
     * What the coach needs to read it again, whoever he speaks to.
     *
     * @return array<string, mixed>
     */
    public static function position(Mistake $mistake): array
    {
        $game = $mistake->getGame();
        // The opponent's move before the mistake, what it threatened; the mistake; the answer to it.
        $from = max(1, $mistake->getPly() - 1);

        return [
            'id' => $mistake->getId(),
            'fen' => $mistake->getFen(),
            'played' => $mistake->getPlayed(),
            'best' => $mistake->getBest(),
            'pgn' => $game->getPgn(),
            'ply' => $mistake->getPly(),
            'around' => ['from' => $from, 'plies' => \array_slice($game->getAnalysis() ?? [], $from - 1, $mistake->getPly() + 2 - $from)],
        ];
    }

    /** Nobody has said what it teaches, and its review kept the lines to tell it. */
    public static function awaitsLesson(Mistake $mistake): bool
    {
        return null === $mistake->getLesson() && isset($mistake->getGame()->getAnalysis()[$mistake->getPly() - 1]['evidence']['best']);
    }

    /** @return array<string, mixed> a friend's position: what they had played is said, not against whom */
    public function ofFriend(PositionChallenge $challenge, string $resultUrl): array
    {
        return $this->reader->levelOf($challenge->getReceiver()) + [
            'id' => $challenge->getId(),
            'fen' => $challenge->getFen(),
            'played' => $challenge->getPlayed(),
            'best' => $challenge->getBest(),
            'resultUrl' => $resultUrl,
            'opponent' => '',
            'friend' => $challenge->getSender()->getUsername(),
            'moveLabel' => $challenge->getPlayed(),
            'motif' => $challenge->getMotif(),
            'streak' => 0,
            'pgn' => null,
            'ply' => 0,
            'around' => null,
        ];
    }
}
