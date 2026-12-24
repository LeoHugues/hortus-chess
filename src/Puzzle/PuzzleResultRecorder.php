<?php

namespace App\Puzzle;

use App\Entity\DailyResult;
use App\Entity\RushRun;
use App\Entity\User;
use App\Enum\PuzzleMode;
use App\Lichess\LichessException;
use App\Lichess\LichessPuzzles;
use App\Progress\Reward;
use App\Progress\Rewarder;
use App\Repository\DailyResultRepository;
use App\Repository\RushRunRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * What a puzzle tried changes. On Lichess: the puzzle counts as played, and the rating moves when the
 * mode is rated (a hint or the solution counts as a miss, as a wrong move does there). Here: the XP,
 * the puzzles solved in a row (a bonus every STREAK_STEP), the level in puzzles and the badges.
 * Answers what the page shows after the puzzle.
 */
final readonly class PuzzleResultRecorder
{
    /** Every so many puzzles in a row, a bonus. */
    public const STREAK_STEP = 5;

    public function __construct(
        private EntityManagerInterface $em,
        private LichessPuzzles $lichess,
        private DailyResultRepository $dailies,
        private Rewarder $rewarder,
        private RushRunRepository $runs,
    ) {
    }

    /**
     * @return array<string, mixed> what the page shows; « reward » still a Reward, that the caller may add to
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

        // The puzzle of the day counts once, whatever one does with it afterwards; one opened by its link, never.
        $firstDaily = PuzzleMode::Daily === $mode && null === $this->dailies->of($player, $puzzleId);
        if ($firstDaily) {
            $this->em->persist(new DailyResult($player, $puzzleId, $clean));
        }
        $counts = PuzzleMode::Daily === $mode ? $firstDaily : PuzzleMode::Open !== $mode;

        $broken = $player->getPuzzleStreak();
        $inARow = $counts && $mode->countsInARow();
        $record = $inARow && $player->notePuzzle($clean);
        $streak = $player->getPuzzleStreak();
        $milestone = $inARow && $streak > 0 && 0 === $streak % self::STREAK_STEP;

        $reward = $counts ? $this->rewarder->grant($player, $clean ? 'puzzle_clean' : ($solved ? 'puzzle_helped' : 'puzzle_failed')) : new Reward();
        if ($firstDaily && $solved) {
            $reward->merge($this->rewarder->grant($player, 'daily_puzzle'));
        }
        if ($milestone) {
            $reward->merge($this->rewarder->grant($player, 'puzzle_streak'));
        }
        $this->em->flush();
        $rating = $lichess['rating'] ?? $player->getLichessPuzzleRating();

        return [
            'solved' => $solved,
            'clean' => $clean,
            'rating' => $rating,
            'ratingDiff' => $mode->isRated() ? $lichess['ratingDiff'] : null,
            'provisional' => $lichess['provisional'],
            'reward' => $reward,
            'streak' => [
                'current' => $streak,
                // Whether this puzzle counted in it.
                'counted' => $inARow,
                'best' => $player->getBestPuzzleStreak(),
                // A record worth telling: not the first puzzles.
                'record' => $record && $streak >= 3,
                'milestone' => $milestone,
                'broken' => $inARow && 0 === $streak ? $broken : 0,
            ],
            'level' => PuzzleLevel::of($rating)->toArray(),
        ];
    }

    /**
     * The end of a rush: the run kept, two XP per point. The race of the day ($day) is run once: done again, it is a
     * race like any other. The rush stays here, as Lichess's own Puzzle Storm
     * takes no results from other apps: its puzzles are not sent back.
     *
     * @param list<array{id: string, solved: bool}> $results
     * @param array<string, int>                     $ratings the rating of each puzzle served for the run
     *
     * @return array<string, mixed>
     */
    public function recordRush(User $player, int $minutes, array $results, array $ratings, ?string $day = null): array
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
        if (null !== $day && null !== $this->runs->ofRace($player, $day)) {
            $day = null;
        }
        $this->em->persist(new RushRun($player, $minutes, $score, $highest, $day));
        $record = $player->recordRush($score);
        $reward = $score > 0 ? $this->rewarder->grant($player, 'rush_point', $score) : new Reward();
        $this->em->flush();

        return ['score' => $score, 'highest' => $highest, 'record' => $record, 'best' => $player->getBestRush(), 'reward' => $reward->toArray()];
    }
}
