<?php

namespace App\Tests\Unit\Player;

use App\Player\Ratings;
use PHPUnit\Framework\TestCase;

final class RatingsTest extends TestCase
{
    public function testTheRatingsOfEachCadenceAsLichessGivesThem(): void
    {
        $ratings = Ratings::read([
            ['id' => 'margot_l', 'perfs' => [
                'blitz' => ['games' => 120, 'rating' => 1612, 'prov' => false],
                'rapid' => ['games' => 4, 'rating' => 1540, 'prov' => true],
                'bullet' => ['games' => 0, 'rating' => 1500, 'prov' => true],
                'puzzle' => ['games' => 300, 'rating' => 1900],
            ]],
            ['id' => 'theo'],
        ]);

        self::assertSame(['blitz' => '1612', 'rapid' => '1540?'], $ratings['margot_l'], 'none at a cadence never played, nor the puzzles');
        self::assertSame([], $ratings['theo']);
    }
}
