<?php

namespace App\Review;

use App\Entity\Game;
use App\Entity\Mistake;
use App\Progress\Reward;
use App\Progress\Rewarder;
use App\Puzzle\PuzzleThemes;
use App\Repository\MistakeRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Keeps the review of a game computed in the browser (assets/chess/domain/Review.ts): the evaluation
 * of every move, the engine's lines that explain it (assets/chess/domain/coach/Evidence.ts), the
 * accuracies, and the player's mistakes and blunders for "Mes erreurs". The player's fine moves found
 * in the review (assets/chess/domain/coach/Feats.ts) bring a few XP, the first time.
 */
final readonly class ReviewRecorder
{
    public const CLASSES = ['great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder', 'forced'];

    /** The mentions a review can give (FEAT_CODES of Feats.ts). */
    public const FEATS = [
        'fork', 'pin', 'skewer', 'capturingDefender', 'discoveredAttack', 'doubleCheck', 'deflection', 'attraction', 'trappedPiece',
        'xRayAttack', 'intermezzo', 'interference', 'clearance', 'sacrifice', 'promotion', 'underPromotion', 'exchange',
        'smotheredMate', 'backRankMate', 'anastasiaMate', 'arabianMate', 'hookMate', 'bodenMate', 'doubleBishopMate', 'dovetailMate',
    ];

    /** At most this many mentions a game (MAX_FEATS of Feats.ts). */
    public const MAX_FEATS = 5;

    /** What a mistake teaches, as lessonOf (Lessons.ts) names it: « threat », « chance:fork ». */
    private const LESSON = '/^(?:chance:)?[a-zA-Z]{3,20}$/';

    /** The longest line kept (LINE_PLIES of Evidence.ts). */
    private const LINE_PLIES = 10;

    public function __construct(
        private EntityManagerInterface $em,
        private MistakeRepository $mistakes,
        private Rewarder $rewarder,
    ) {
    }

    /**
     * @param list<array<string, mixed>> $plies     one per move: fen (before), san, uci, cp, mate, best, class, loss, evidence
     * @param array{white?: float|null, black?: float|null} $accuracy
     * @param list<mixed> $feats the player's fine moves: their codes
     *
     * @return array{reward: Reward, mistakes: int}
     */
    public function record(Game $game, array $plies, array $accuracy, array $feats = []): array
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
            $evidence = self::evidence($ply['evidence'] ?? null);
            if (null !== $evidence) {
                $clean[\array_key_last($clean)]['evidence'] = $evidence;
            }
            unset($i);
        }
        $color = $game->getColor();
        $other = 'white' === $color ? 'black' : 'white';
        $game->setAnalysis($clean);
        $game->setAccuracies(
            isset($accuracy[$color]) ? (float) $accuracy[$color] : null,
            isset($accuracy[$other]) ? (float) $accuracy[$other] : null,
        );

        // The player's mistakes. Reviewed again, the ones already known keep what the player learnt of them.
        $known = null === $game->getId() ? [] : $this->mistakes->ofGame($game);
        $found = 0;
        foreach (array_values($plies) as $i => $ply) {
            $plyNumber = $i + 1;
            $mine = ('white' === $color) === (1 === $plyNumber % 2);
            $class = $clean[$i]['class'];
            if (!$mine || !\in_array($class, ['mistake', 'miss', 'blunder'], true) || !isset($ply['fen']) || null === $clean[$i]['best']) {
                continue;
            }
            $motif = \is_string($ply['motif'] ?? null) && PuzzleThemes::exists($ply['motif']) ? $ply['motif'] : null;
            $lesson = \is_string($ply['lesson'] ?? null) && preg_match(self::LESSON, $ply['lesson']) ? $ply['lesson'] : null;
            $mistake = $known[$plyNumber] ?? null;
            // A game's moves never change: the same ply is the same mistake.
            if (null !== $mistake) {
                $mistake->reviewAgain($clean[$i]['best'], $class, $clean[$i]['loss'])->setMotif($motif ?? $mistake->getMotif())->setLesson($lesson ?? $mistake->getLesson());
                unset($known[$plyNumber]);
            } else {
                $this->em->persist((new Mistake($game->getPlayer(), $game, $plyNumber, (string) $ply['fen'], $clean[$i]['san'], $clean[$i]['best'], $class, $clean[$i]['loss']))->setMotif($motif)->setLesson($lesson));
            }
            ++$found;
        }
        // No longer mistakes for this review.
        foreach ($known as $mistake) {
            $this->em->remove($mistake);
        }

        $reward = $firstTime ? $this->rewarder->grant($game->getPlayer(), 'review') : new Reward();
        $earned = \count(array_unique(array_filter($feats, static fn (mixed $code): bool => \in_array($code, self::FEATS, true))));
        if ($firstTime && $earned > 0) {
            $reward->merge($this->rewarder->grant($game->getPlayer(), 'review_feat', min($earned, self::MAX_FEATS)));
        }
        $this->em->flush();

        return ['reward' => $reward, 'mistakes' => $found];
    }

    /**
     * The engine's lines of a move, as Evidence.ts makes them: only what has the right shape is kept.
     *
     * @return array<string, mixed>|null
     */
    private static function evidence(mixed $raw): ?array
    {
        if (!\is_array($raw)) {
            return null;
        }
        $out = [];
        foreach (['best', 'reply', 'threat', 'second'] as $key) {
            $line = self::line($raw[$key] ?? null);
            if (null !== $line) {
                $out[$key] = $line;
            }
        }
        $recaptures = [];
        foreach (\is_array($raw['recaptures'] ?? null) ? \array_slice($raw['recaptures'], 0, 4) : [] as $recapture) {
            $line = \is_array($recapture) ? self::line($recapture['line'] ?? null) : null;
            if (null !== $line && \in_array($recapture['of'] ?? null, ['played', 'reply', 'threat', 'best'], true)) {
                $recaptures[] = ['of' => $recapture['of'], 'line' => $line];
            }
        }
        if ([] !== $recaptures) {
            $out['recaptures'] = $recaptures;
        }

        return [] === $out ? null : $out;
    }

    /** @return array{moves: list<string>, cp: int|null, mate: int|null}|null */
    private static function line(mixed $raw): ?array
    {
        if (!\is_array($raw) || !\is_array($raw['moves'] ?? null)) {
            return null;
        }
        $moves = [];
        foreach (\array_slice(array_values($raw['moves']), 0, self::LINE_PLIES) as $move) {
            $uci = self::uci($move);
            if (null === $uci) {
                return null;
            }
            $moves[] = $uci;
        }
        if ([] === $moves) {
            return null;
        }

        return [
            'moves' => $moves,
            'cp' => \is_int($raw['cp'] ?? null) ? $raw['cp'] : null,
            'mate' => \is_int($raw['mate'] ?? null) ? $raw['mate'] : null,
        ];
    }

    private static function uci(mixed $move): ?string
    {
        return \is_string($move) && preg_match('/^[a-h][1-8][a-h][1-8][qrbn]?$/', $move) ? $move : null;
    }
}
