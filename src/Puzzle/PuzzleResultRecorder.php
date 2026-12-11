<?php

namespace App\Puzzle;

use App\Entity\Puzzle;
use App\Entity\PuzzleAttempt;
use App\Entity\RushRun;
use App\Entity\User;
use App\Enum\PuzzleMode;
use App\Progress\PathPlan;
use App\Progress\Reward;
use App\Progress\Rewarder;
use App\Rating\Glicko2;
use App\Rating\Rating;
use App\Repository\PuzzleAttemptRepository;
use App\Repository\PuzzleRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * What a puzzle tried changes: the rating (the first try of a rated puzzle only, as on Lichess; a hint
 * counts as a miss), the path, the XP and badges. Answers what the page shows after the puzzle.
 */
final readonly class PuzzleResultRecorder
{
    public function __construct(
        private EntityManagerInterface $em,
        private PuzzleAttemptRepository $attempts,
        private PuzzleRepository $puzzles,
        private Rewarder $rewarder,
        private Glicko2 $glicko,
    ) {
    }

    /** @return array<string, mixed> */
    public function record(User $player, Puzzle $puzzle, PuzzleMode $mode, bool $solved, bool $helped, int $seconds): array
    {
        $clean = $solved && !$helped;
        $before = null;
        $after = null;
        if ($mode->isRated() && !$this->attempts->hasTried($player, $puzzle)) {
            $before = (int) round($player->getPuzzleRating());
            $rated = $this->glicko->rate(
                new Rating($player->getPuzzleRating(), $player->getPuzzleDeviation(), $player->getPuzzleVolatility()),
                new Rating($puzzle->getRating(), max(60, $puzzle->getRatingDeviation())),
                $clean ? 1.0 : 0.0,
            );
            $player->setPuzzleRating($rated->rating, $rated->deviation, $rated->volatility);
            $after = (int) round($rated->rating);
        }
        $alreadySolvedDaily = PuzzleMode::Daily === $mode && $this->attempts->solvedDaily($player, $puzzle);

        $this->em->persist(new PuzzleAttempt($player, $puzzle, $mode, $solved, $helped, $seconds, $before, $after));
        $puzzle->countPlay();

        $reward = $this->rewarder->grant($player, $clean ? 'puzzle_clean' : ($solved ? 'puzzle_helped' : 'puzzle_failed'));
        if (PuzzleMode::Daily === $mode && $solved && !$alreadySolvedDaily) {
            $reward->merge($this->rewarder->grant($player, 'daily_puzzle'));
        }

        $path = null;
        if (PuzzleMode::Path === $mode) {
            $path = $this->advancePath($player, $clean, $reward);
        }
        $this->em->flush();

        return [
            'solved' => $solved,
            'clean' => $clean,
            'rating' => (int) round($player->getPuzzleRating()),
            'ratingDiff' => null === $before ? null : $after - $before,
            'provisional' => $player->isPuzzleRatingProvisional(),
            'path' => $path,
            'reward' => $reward->toArray(),
        ];
    }

    /**
     * The end of a rush: every puzzle seen is noted (unrated), the run kept, two XP per point.
     *
     * @param list<array{id: string, solved: bool}> $results
     *
     * @return array<string, mixed>
     */
    public function recordRush(User $player, int $minutes, array $results): array
    {
        $score = 0;
        $highest = 0;
        foreach ($results as $result) {
            $puzzle = $this->puzzles->find((string) ($result['id'] ?? ''));
            if (null === $puzzle) {
                continue;
            }
            $solved = (bool) ($result['solved'] ?? false);
            $this->em->persist(new PuzzleAttempt($player, $puzzle, PuzzleMode::Rush, $solved, false, 0));
            if ($solved) {
                ++$score;
                $highest = max($highest, $puzzle->getRating());
            }
        }
        $this->em->persist(new RushRun($player, $minutes, $score, $highest));
        $record = $player->recordRush($score);
        $reward = $score > 0 ? $this->rewarder->grant($player, 'rush_point', $score) : new Reward();
        $this->em->flush();

        return ['score' => $score, 'highest' => $highest, 'record' => $record, 'best' => $player->getBestRush(), 'reward' => $reward->toArray()];
    }

    /** @return array{level: int, progress: int, levelUp: bool, milestone: array{piece: string, name: string}|null} */
    private function advancePath(User $player, bool $clean, Reward $reward): array
    {
        $level = $player->getPathLevel();
        $progress = $player->getPathProgress() + ($clean ? 1 : 0);
        $levelUp = $progress >= PathPlan::PUZZLES_PER_LEVEL;
        $milestone = $levelUp && PathPlan::isMilestone($level) ? PathPlan::milestone($level) : null;
        if ($levelUp) {
            $player->setPath($level + 1, 0);
            $reward->merge($this->rewarder->grant($player, 'path_level'));
        } else {
            $player->setPath($level, $progress);
        }

        return ['level' => $player->getPathLevel(), 'progress' => $player->getPathProgress(), 'levelUp' => $levelUp, 'milestone' => $milestone];
    }
}
