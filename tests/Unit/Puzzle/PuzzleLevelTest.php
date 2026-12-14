<?php

namespace App\Tests\Unit\Puzzle;

use App\ChessCom\ChessComPuzzles;
use App\Entity\User;
use App\Progress\Badge;
use App\Puzzle\PuzzleLevel;
use PHPUnit\Framework\TestCase;

final class PuzzleLevelTest extends TestCase
{
    public function testTheMilestonesFromThePawnToTheKing(): void
    {
        $none = PuzzleLevel::of(null);
        self::assertNull($none->reached);
        self::assertSame(Badge::Path5, $none->next);
        self::assertSame('Vers le palier du Pion', $none->title());

        $beginner = PuzzleLevel::of(1000);
        self::assertSame(0.5, $beginner->progress()); // from 800 to 1200
        self::assertSame(200, $beginner->toGo());

        $level = PuzzleLevel::of(1512);
        self::assertSame(Badge::Path10, $level->reached);
        self::assertSame('Palier du Cavalier', $level->title());
        self::assertSame('le Fou', $level->nextName());
        self::assertSame(88, $level->toGo());
        self::assertEqualsWithDelta(0.56, $level->progress(), 0.001);

        $top = PuzzleLevel::of(2400);
        self::assertSame(Badge::Path30, $top->reached);
        self::assertNull($top->next);
        self::assertSame(1.0, $top->progress());
        self::assertNull($top->toGo());
    }

    public function testTheStreakGoesOnOnlyWithoutHelp(): void
    {
        $player = new User();
        self::assertFalse($player->notePuzzle(false));
        self::assertTrue($player->notePuzzle(true));
        self::assertTrue($player->notePuzzle(true));
        self::assertSame(2, $player->getPuzzleStreak());
        self::assertFalse($player->notePuzzle(false));
        self::assertSame(0, $player->getPuzzleStreak());
        self::assertFalse($player->notePuzzle(true)); // 1: not a record
        self::assertSame(2, $player->getBestPuzzleStreak());
    }

    public function testChessComStatisticsAreRead(): void
    {
        self::assertSame(['rating' => 1873, 'rush' => 23], ChessComPuzzles::read(['tactics' => ['highest' => ['rating' => 1873]], 'puzzle_rush' => ['best' => ['score' => 23]]]));
        self::assertSame(['rating' => null, 'rush' => 12], ChessComPuzzles::read(['puzzle_rush' => ['best' => ['score' => 12]]]));
        self::assertNull(ChessComPuzzles::read(['chess_blitz' => []]));
    }
}
