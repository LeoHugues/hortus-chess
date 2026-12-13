<?php

namespace App\Puzzle;

use App\Entity\RushRun;
use App\Entity\User;
use App\Enum\PuzzleMode;
use App\Lichess\LichessException;
use App\Lichess\LichessPuzzles;
use App\Progress\Reward;
use App\Progress\Rewarder;
use App\Repository\XpEntryRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * What a puzzle tried changes. On Lichess: the puzzle counts as played, and the rating moves when the
 * mode is rated (a hint or the solution counts as a miss, as a wrong move does there). Here: the XP,
 * the streak and the badges. Answers what the page shows after the puzzle.
 */
final readonly class PuzzleResultRecorder
{
    public function __construct(
        private EntityManagerInterface $em,
        private LichessPuzzles $lichess,
        private XpEntryRepository $xp,
        private Rewarder $rewarder,
    ) {
    }

    /**
     * @return array<string, mixed>
     *
     * @throws LichessException when Lichess did not take the result: nothing is granted then
     */
    public function record(User $player, string $puzzleId, PuzzleMode $mode, string $angle, bool $solved, bool $helped): array
    {
        $clean = $solved && !$helped;
        $lichess = $this->lichess->solve($player, $angle, $puzzleId, $clean, $mode->isRated());
        if (null !== $lichess['rating']) {
            $player->setLichessPuzzleRating($lichess['rating']);
        }

        $firstDailyToday = PuzzleMode::Daily === $mode && $solved && 0 === $this->xp->countFor($player, ['daily_puzzle'], new \DateTimeImmutable('today'));
        $reward = $this->rewarder->grant($player, $clean ? 'puzzle_clean' : ($solved ? 'puzzle_helped' : 'puzzle_failed'));
        if ($firstDailyToday) {
            $reward->merge($this->rewarder->grant($player, 'daily_puzzle'));
        }
        $this->em->flush();

        return [
            'solved' => $solved,
            'clean' => $clean,
            'rating' => $lichess['rating'] ?? $player->getLichessPuzzleRating(),
            'ratingDiff' => $mode->isRated() ? $lichess['ratingDiff'] : null,
            'provisional' => $lichess['provisional'],
            'reward' => $reward->toArray(),
        ];
    }

    /**
     * The end of a rush: the run kept, two XP per point. The rush stays here, as Lichess's own Puzzle
     * Storm takes no results from other apps: its puzzles are not sent back.
     *
     * @param list<array{id: string, solved: bool}> $results
     * @param array<string, int>                     $ratings the rating of each puzzle served for the run
     *
     * @return array<string, mixed>
     */
    public function recordRush(User $player, int $minutes, array $results, array $ratings): array
    {
        $score = 0;
        $highest = 0;
        $seen = [];
        foreach ($results as $result) {
            $id = \is_array($result) ? (string) ($result['id'] ?? '') : '';
            if (!isset($ratings[$id]) || isset($seen[$id])) {
                continue;
            }
            $seen[$id] = true;
            if ($result['solved'] ?? false) {
                ++$score;
                $highest = max($highest, $ratings[$id]);
            }
        }
        $this->em->persist(new RushRun($player, $minutes, $score, $highest));
        $record = $player->recordRush($score);
        $reward = $score > 0 ? $this->rewarder->grant($player, 'rush_point', $score) : new Reward();
        $this->em->flush();

        return ['score' => $score, 'highest' => $highest, 'record' => $record, 'best' => $player->getBestRush(), 'reward' => $reward->toArray()];
    }
}
