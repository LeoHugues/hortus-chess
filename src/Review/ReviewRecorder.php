<?php

namespace App\Review;

use App\Entity\Game;
use App\Entity\Mistake;
use App\Progress\Reward;
use App\Progress\Rewarder;
use App\Repository\MistakeRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Keeps the review of a game computed in the browser (assets/chess/domain/Review.ts): the evaluation
 * of every move, the accuracies, and the player's mistakes and blunders for "Mes erreurs".
 */
final readonly class ReviewRecorder
{
    public const CLASSES = ['great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder', 'forced'];

    public function __construct(
        private EntityManagerInterface $em,
        private MistakeRepository $mistakes,
        private Rewarder $rewarder,
    ) {
    }

    /**
     * @param list<array<string, mixed>> $plies     one per move: fen (before), san, uci, cp, mate, best, class, loss
     * @param array{white?: float|null, black?: float|null} $accuracy
     *
     * @return array{reward: Reward, mistakes: int}
     */
    public function record(Game $game, array $plies, array $accuracy): array
    {
        $firstTime = !$game->isReviewed();
        $clean = [];
        foreach (array_values($plies) as $i => $ply) {
            $class = \in_array($ply['class'] ?? null, self::CLASSES, true) ? $ply['class'] : 'good';
            $clean[] = [
                'san' => mb_substr((string) ($ply['san'] ?? ''), 0, 10),
                'cp' => isset($ply['cp']) ? (int) $ply['cp'] : null,
                'mate' => isset($ply['mate']) ? (int) $ply['mate'] : null,
                'best' => self::uci($ply['best'] ?? null),
                'bestSan' => isset($ply['bestSan']) ? mb_substr((string) $ply['bestSan'], 0, 10) : null,
                'class' => $class,
                'loss' => round((float) ($ply['loss'] ?? 0), 1),
            ];
            unset($i);
        }
        $color = $game->getColor();
        $other = 'white' === $color ? 'black' : 'white';
        $game->setAnalysis($clean);
        $game->setAccuracies(
            isset($accuracy[$color]) ? (float) $accuracy[$color] : null,
            isset($accuracy[$other]) ? (float) $accuracy[$other] : null,
        );

        // The player's mistakes, again from scratch.
        $this->mistakes->removeForGame($game);
        $found = 0;
        foreach (array_values($plies) as $i => $ply) {
            $plyNumber = $i + 1;
            $mine = ('white' === $color) === (1 === $plyNumber % 2);
            $class = $clean[$i]['class'];
            if (!$mine || !\in_array($class, ['mistake', 'miss', 'blunder'], true) || !isset($ply['fen']) || null === $clean[$i]['best']) {
                continue;
            }
            $this->em->persist(new Mistake($game->getPlayer(), $game, $plyNumber, (string) $ply['fen'], $clean[$i]['san'], $clean[$i]['best'], $class, $clean[$i]['loss']));
            ++$found;
        }

        $reward = $firstTime ? $this->rewarder->grant($game->getPlayer(), 'review') : new Reward();
        $this->em->flush();

        return ['reward' => $reward, 'mistakes' => $found];
    }

    private static function uci(mixed $move): ?string
    {
        return \is_string($move) && preg_match('/^[a-h][1-8][a-h][1-8][qrbn]?$/', $move) ? $move : null;
    }
}
