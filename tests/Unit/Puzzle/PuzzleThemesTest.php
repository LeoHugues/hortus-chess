<?php

namespace App\Tests\Unit\Puzzle;

use App\Puzzle\PuzzleThemes;
use PHPUnit\Framework\TestCase;

final class PuzzleThemesTest extends TestCase
{
    public function testTheMatesAndMotifsComeFirstThenThePhase(): void
    {
        $labels = PuzzleThemes::labels(['crushing', 'endgame', 'deflection', 'short', 'mateIn2', 'mate']);

        // « Mat » says nothing more than « Mat en 2 »; the objective and the length are not themes to show.
        self::assertSame(['mateIn2', 'deflection', 'endgame'], array_column($labels, 'tag'));
        self::assertSame(['Mat en 2', 'Déviation', 'Finale'], array_column($labels, 'name'));
        self::assertSame(['motif', 'motif', 'phase'], array_column($labels, 'kind'));
        self::assertNotSame('', $labels[1]['description']);
    }

    public function testThreeAtMostAndTheExactPhaseOnly(): void
    {
        self::assertSame(['rookEndgame'], array_column(PuzzleThemes::labels(['endgame', 'rookEndgame']), 'tag'));
        self::assertCount(3, PuzzleThemes::labels(['fork', 'pin', 'skewer', 'sacrifice', 'middlegame']));
        self::assertSame([], PuzzleThemes::labels(['advantage', 'long', 'unknownTag']));
    }
}
