<?php

namespace App\Tests\Unit\Puzzle;

use App\Puzzle\Difficulty;
use PHPUnit\Framework\TestCase;

final class DifficultyTest extends TestCase
{
    public function testTheLevelAimedAtFollowsThePlayersRating(): void
    {
        $around = static fn (int $rating): array => array_map(static fn (Difficulty $d): string => str_replace("\u{202F}", ' ', $d->around($rating)), Difficulty::cases());

        self::assertSame(['autour de 940', 'autour de 1 240', 'autour de 1 540', 'autour de 1 840', 'autour de 2 140'], $around(1543));
        // Lichess rates nothing under 400.
        self::assertSame('autour de 400', $around(700)[0]);
    }

    public function testWithoutARatingItComparesToThePlayer(): void
    {
        self::assertSame('sous ton niveau', Difficulty::Easier->around(null));
        self::assertSame('à ton niveau', Difficulty::Normal->around(null));
        self::assertSame('au-dessus de ton niveau', Difficulty::Hardest->around(null));
    }
}
