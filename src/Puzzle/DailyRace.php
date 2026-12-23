<?php

namespace App\Puzzle;

use App\Entity\RushRace;
use App\Entity\User;
use App\Lichess\LichessException;
use App\Lichess\LichessPuzzles;
use App\Repository\RushRaceRepository;

/**
 * The race of the day: the same puzzles in the same order for all, so that friends can compare their scores. Lichess
 * chooses puzzles around the rating of the player who asks: the first one to open the race that day brings a wide
 * choice of them, and a ladder of even steps is drawn from it.
 */
final readonly class DailyRace
{
    /** How long it lasts, in minutes. */
    public const MINUTES = 3;

    /** The ladder: where it starts, and how much harder each puzzle is than the one before. */
    private const START = 700;
    private const STEP = 35;
    private const LENGTH = 60;

    /** As many of each difficulty, for the steps to be even. */
    private const CHOICE = ['easiest' => 20, 'easier' => 20, 'normal' => 20, 'harder' => 20, 'hardest' => 20];

    public function __construct(
        private RushRaceRepository $races,
        private LichessPuzzles $lichess,
    ) {
    }

    public static function today(): string
    {
        return (new \DateTimeImmutable('today'))->format('Y-m-d');
    }

    /**
     * Today's race, made if nobody opened it yet.
     *
     * @throws LichessException
     */
    public function for(User $player): RushRace
    {
        $day = self::today();
        if (null !== $race = $this->races->find($day)) {
            return $race;
        }
        $puzzles = self::ladder($this->lichess->forRush($player, self::CHOICE));

        return $this->races->keepFirst($day, array_map(static fn (LichessPuzzle $p): array => $p->toArray(), $puzzles));
    }

    /**
     * One puzzle a step, the closest to the rating wanted, the easiest first.
     *
     * @param list<LichessPuzzle> $choice
     *
     * @return list<LichessPuzzle>
     */
    public static function ladder(array $choice): array
    {
        $ladder = [];
        for ($step = 0; $step < self::LENGTH && $choice; ++$step) {
            $wanted = self::START + $step * self::STEP;
            $closest = array_key_first($choice);
            foreach ($choice as $i => $puzzle) {
                if (abs($puzzle->rating - $wanted) < abs($choice[$closest]->rating - $wanted)) {
                    $closest = $i;
                }
            }
            $ladder[] = $choice[$closest];
            unset($choice[$closest]);
        }
        usort($ladder, static fn (LichessPuzzle $a, LichessPuzzle $b): int => $a->rating <=> $b->rating);

        return $ladder;
    }
}
