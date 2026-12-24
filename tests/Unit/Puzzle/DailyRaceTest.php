<?php

namespace App\Tests\Unit\Puzzle;

use App\Puzzle\DailyRace;
use App\Puzzle\LichessPuzzle;
use PHPUnit\Framework\TestCase;

final class DailyRaceTest extends TestCase
{
    public function testTheRaceClimbsFromTheEasiest(): void
    {
        $choice = [];
        foreach (range(2600, 600, -20) as $i => $rating) {
            $choice[] = new LichessPuzzle(\sprintf('p%04d', $i), $rating, 0, ['e2e4'], [], '', 1);
        }
        $ratings = array_map(static fn (LichessPuzzle $p): int => $p->rating, DailyRace::ladder($choice));
        self::assertCount(60, $ratings);
        $sorted = $ratings;
        sort($sorted);
        self::assertSame($sorted, $ratings);
        self::assertLessThanOrEqual(720, $ratings[0]);
        self::assertGreaterThan(2000, $ratings[45], 'It gets hard for good.');
        self::assertCount(60, array_unique($ratings), 'No puzzle twice.');
    }

    public function testFewPuzzlesMakeAShortRace(): void
    {
        self::assertCount(1, DailyRace::ladder([new LichessPuzzle('jmoKJ', 1816, 0, ['h1d1'], [], '', 1)]));
        self::assertSame([], DailyRace::ladder([]));
    }
}
