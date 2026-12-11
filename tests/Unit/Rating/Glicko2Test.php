<?php

namespace App\Tests\Unit\Rating;

use App\Rating\Glicko2;
use App\Rating\Rating;
use PHPUnit\Framework\TestCase;

final class Glicko2Test extends TestCase
{
    /** The worked example of Glickman's paper (section "Example calculation"), with τ = 0.5. */
    public function testItReproducesThePapersExample(): void
    {
        $glicko = new Glicko2(tau: 0.5, minDeviation: 0, maxDeviation: 1000, maxVolatility: 1);
        $rated = $glicko->rateMany(new Rating(1500, 200, 0.06), [
            [new Rating(1400, 30), 1.0],
            [new Rating(1550, 100), 0.0],
            [new Rating(1700, 300), 0.0],
        ]);

        self::assertEqualsWithDelta(1464.06, $rated->rating, 0.05);
        self::assertEqualsWithDelta(151.52, $rated->deviation, 0.05);
        self::assertEqualsWithDelta(0.05999, $rated->volatility, 0.00001);
    }

    public function testSolvingAHarderPuzzleGainsMoreThanAnEasierOne(): void
    {
        $glicko = new Glicko2();
        $player = new Rating(1500, 80, 0.06);

        $hard = $glicko->rate($player, new Rating(1800, 75), 1.0)->rating - 1500;
        $easy = $glicko->rate($player, new Rating(1200, 75), 1.0)->rating - 1500;

        self::assertGreaterThan($easy, $hard);
        self::assertGreaterThan(0, $easy);
    }

    public function testFailingLosesPointsAndTheDeviationShrinks(): void
    {
        $glicko = new Glicko2();
        $rated = $glicko->rate(new Rating(1500, 300, 0.09), new Rating(1500, 75), 0.0);

        self::assertLessThan(1500, $rated->rating);
        self::assertLessThan(300, $rated->deviation);
    }
}
