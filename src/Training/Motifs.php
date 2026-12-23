<?php

namespace App\Training;

use App\Entity\User;
use App\Lichess\LichessException;
use App\Lichess\LichessPuzzles;
use App\Puzzle\PuzzleThemes;
use App\Repository\MistakeRepository;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;

/**
 * What the player should work on: the motifs worth training, from the weakest to the strongest. Two sources say it:
 * the puzzles on Lichess over the last month, and the ideas missed in the player's own games.
 */
final readonly class Motifs
{
    /** The motifs worth a training of their own, the most common first: also the order when nothing is known yet. */
    public const TRAINED = [
        'fork', 'pin', 'hangingPiece', 'mateIn1', 'mateIn2', 'skewer', 'discoveredAttack', 'backRankMate', 'trappedPiece',
        'deflection', 'capturingDefender', 'attraction', 'sacrifice', 'defensiveMove', 'intermezzo', 'smotheredMate',
    ];

    /** Several puzzles of a motif, in the words of the session's card: « 4 fourchettes ». */
    private const SEVERAL = [
        'fork' => 'fourchettes', 'pin' => 'clouages', 'hangingPiece' => 'pièces en prise', 'mateIn1' => 'mats en 1',
        'mateIn2' => 'mats en 2', 'skewer' => 'enfilades', 'discoveredAttack' => 'attaques à la découverte',
        'backRankMate' => 'mats du couloir', 'trappedPiece' => 'pièces piégées', 'deflection' => 'déviations',
        'capturingDefender' => 'éliminations du défenseur', 'attraction' => 'attractions', 'sacrifice' => 'sacrifices',
        'defensiveMove' => 'coups défensifs', 'intermezzo' => 'coups intermédiaires', 'smotheredMate' => 'mats étouffés',
    ];
    /** Below this many puzzles of a motif, its result says nothing. */
    private const ENOUGH = 3;
    /** An idea missed this often in one's own games comes before all the others. */
    private const RECURRING = 3;
    /** The strength is shown on so many steps. */
    public const STEPS = 5;

    public function __construct(
        private LichessPuzzles $lichess,
        private MistakeRepository $mistakes,
        private CacheInterface $cache,
    ) {
    }

    public static function counted(string $theme, int $count): string
    {
        return $count.' '.(1 === $count || !isset(self::SEVERAL[$theme]) ? mb_strtolower(PuzzleThemes::name($theme)) : self::SEVERAL[$theme]);
    }

    /**
     * The motifs, the weakest first; the ones never played come last, in their usual order.
     *
     * @return list<array{theme: string, name: string, strength: int|null, solved: int, total: int, missed: int}>
     *                                                                                                            strength: 1 to STEPS, null when unknown; missed: in one's own games
     */
    public function of(User $player): array
    {
        try {
            $stats = $player->canSolvePuzzles() ? $this->stats($player) : [];
        } catch (LichessException) {
            $stats = [];
        }

        return self::rank($stats, $this->mistakes->motifs($player));
    }

    /**
     * Asked for by several parts of the page at once: kept a few minutes.
     *
     * @return array<string, array{nb: int, firstWins: int, performance: int}>
     *
     * @throws LichessException
     */
    private function stats(User $player): array
    {
        return $this->cache->get('training.motifs.'.$player->getId(), function (ItemInterface $item) use ($player): array {
            $item->expiresAfter(300);

            return $this->lichess->themes($player);
        });
    }

    /**
     * @param array<string, array{nb: int, firstWins: int, performance: int}> $stats
     * @param array<string, int>                                              $missed
     *
     * @return list<array{theme: string, name: string, strength: int|null, solved: int, total: int, missed: int}>
     */
    public static function rank(array $stats, array $missed): array
    {
        $motifs = [];
        foreach (self::TRAINED as $order => $theme) {
            $total = $stats[$theme]['nb'] ?? 0;
            $solved = $stats[$theme]['firstWins'] ?? 0;
            $known = $total >= self::ENOUGH;
            $motifs[] = [
                'theme' => $theme,
                'name' => PuzzleThemes::name($theme),
                'strength' => $known ? max(1, min(self::STEPS, (int) ceil(self::STEPS * $solved / $total))) : null,
                'solved' => $solved,
                'total' => $total,
                'missed' => $missed[$theme] ?? 0,
                // What recurs in the games first, then the weakest results, then the unknown.
                'rank' => [($missed[$theme] ?? 0) >= self::RECURRING ? 0 : 1, $known ? 0 : 1, $known ? $solved / $total : 0, -($missed[$theme] ?? 0), $order],
            ];
        }
        usort($motifs, static fn (array $a, array $b): int => $a['rank'] <=> $b['rank']);

        return array_map(static function (array $motif): array {
            unset($motif['rank']);

            return $motif;
        }, $motifs);
    }
}
