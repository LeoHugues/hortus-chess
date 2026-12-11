<?php

namespace App\Rating;

/**
 * The Glicko-2 rating system (Mark Glickman, http://www.glicko.net/glicko/glicko2.pdf), one game at a
 * time as Lichess rates its puzzles: the player against the puzzle, whose own rating does not move.
 */
final class Glicko2
{
    private const SCALE = 173.7178;
    private const CONVERGENCE = 0.000001;

    public function __construct(
        private readonly float $tau = 0.75,
        private readonly float $minDeviation = 45.0,
        private readonly float $maxDeviation = 500.0,
        private readonly float $maxVolatility = 0.1,
    ) {
    }

    /**
     * @param float $score 1 for a win (puzzle solved), 0 for a loss
     */
    public function rate(Rating $player, Rating $opponent, float $score): Rating
    {
        return $this->rateMany($player, [[$opponent, $score]]);
    }

    /**
     * A whole rating period: every game against its opponent and score.
     *
     * @param list<array{0: Rating, 1: float}> $games
     */
    public function rateMany(Rating $player, array $games): Rating
    {
        $mu = ($player->rating - 1500) / self::SCALE;
        $phi = $player->deviation / self::SCALE;
        $sigma = $player->volatility;

        $vInverse = 0.0;
        $sum = 0.0;
        foreach ($games as [$opponent, $score]) {
            $muJ = ($opponent->rating - 1500) / self::SCALE;
            $g = $this->g($opponent->deviation / self::SCALE);
            $expected = 1 / (1 + exp(-$g * ($mu - $muJ)));
            $vInverse += $g ** 2 * $expected * (1 - $expected);
            $sum += $g * ($score - $expected);
        }
        $v = 1 / $vInverse;
        $delta = $v * $sum;

        $sigmaPrime = $this->volatility($delta, $phi, $v, $sigma);
        $phiStar = sqrt($phi ** 2 + $sigmaPrime ** 2);
        $phiPrime = 1 / sqrt(1 / $phiStar ** 2 + 1 / $v);
        $muPrime = $mu + $phiPrime ** 2 * $sum;

        return new Rating(
            rating: max(400.0, min(4000.0, $muPrime * self::SCALE + 1500)),
            deviation: max($this->minDeviation, min($this->maxDeviation, $phiPrime * self::SCALE)),
            volatility: min($this->maxVolatility, $sigmaPrime),
        );
    }

    /** The expected score of the player against the opponent, between 0 and 1. */
    public function expectedScore(Rating $player, Rating $opponent): float
    {
        $g = $this->g($opponent->deviation / self::SCALE);

        return 1 / (1 + exp(-$g * (($player->rating - $opponent->rating) / self::SCALE)));
    }

    private function g(float $phi): float
    {
        return 1 / sqrt(1 + 3 * $phi ** 2 / M_PI ** 2);
    }

    /** Step 5 of the paper: the new volatility, by the Illinois algorithm. */
    private function volatility(float $delta, float $phi, float $v, float $sigma): float
    {
        $a = log($sigma ** 2);
        $f = fn (float $x): float => exp($x) * ($delta ** 2 - $phi ** 2 - $v - exp($x)) / (2 * ($phi ** 2 + $v + exp($x)) ** 2) - ($x - $a) / $this->tau ** 2;

        if ($delta ** 2 > $phi ** 2 + $v) {
            $lower = log($delta ** 2 - $phi ** 2 - $v);
        } else {
            $k = 1;
            while ($f($a - $k * $this->tau) < 0) {
                ++$k;
            }
            $lower = $a - $k * $this->tau;
        }
        [$A, $B] = [$a, $lower];
        $fA = $f($A);
        $fB = $f($B);
        $guard = 0;
        while (abs($B - $A) > self::CONVERGENCE && $guard++ < 100) {
            $C = $A + ($A - $B) * $fA / ($fB - $fA);
            $fC = $f($C);
            if ($fC * $fB <= 0) {
                [$A, $fA] = [$B, $fB];
            } else {
                $fA /= 2;
            }
            [$B, $fB] = [$C, $fC];
        }

        return exp($A / 2);
    }
}
