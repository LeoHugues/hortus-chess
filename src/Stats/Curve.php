<?php

namespace App\Stats;

/**
 * A rating over time, ready to be drawn (templates/_ui/chart.html.twig): one point a day at most, placed in a box
 * of 100 by 100 (from the top left corner), over a scale of round numbers.
 */
final readonly class Curve
{
    /** The scale never shows less than this: a few points won are not a cliff. */
    private const MIN_SPAN = 40;

    /**
     * @param list<array{x: float, y: float, date: \DateTimeImmutable, rating: int}> $points
     * @param list<array{y: float, rating: int}>                                     $ticks  from the top down
     */
    private function __construct(
        public array $points,
        public array $ticks,
        public \DateTimeImmutable $from,
        public int $first,
        public int $last,
        public int $lowest,
        public int $highest,
    ) {
    }

    /**
     * @param list<array{date: \DateTimeImmutable, rating: int}> $points oldest first. The last one before [$from] tells
     *                                                                   where the curve comes from.
     * @param \DateTimeImmutable|null                            $from   the first point's date when not given
     *
     * @return self|null null when no rating is known
     */
    public static function of(array $points, ?\DateTimeImmutable $from, \DateTimeImmutable $to): ?self
    {
        if ([] === $points) {
            return null;
        }
        $from ??= $points[0]['date'];
        $days = [];
        $before = null;
        foreach ($points as $point) {
            if ($point['date'] < $from) {
                $before = $point['rating'];
            } else {
                // Today's, said for the end of the day, is the one of now.
                $days[$point['date']->format('Y-m-d')] = ['date' => min($point['date'], $to), 'rating' => $point['rating']];
            }
        }
        $kept = array_values($days);
        if (null !== $before) {
            array_unshift($kept, ['date' => $from, 'rating' => $before]);
        }
        if ([] === $kept) {
            return null;
        }
        // Nothing moved since: the line goes on to today.
        $last = $kept[\count($kept) - 1];
        if ($last['date'] < $to) {
            $kept[] = ['date' => $to, 'rating' => $last['rating']];
        }

        $ratings = array_column($kept, 'rating');
        $scale = self::scale(min($ratings), max($ratings));
        $top = $scale[0];
        $height = $top - $scale[\count($scale) - 1];
        $span = max(1, $to->getTimestamp() - $from->getTimestamp());
        $y = static fn (int $rating): float => round(($top - $rating) / $height * 100, 2);

        return new self(
            array_map(static fn (array $p): array => ['x' => round(($p['date']->getTimestamp() - $from->getTimestamp()) / $span * 100, 2), 'y' => $y($p['rating']), 'date' => $p['date'], 'rating' => $p['rating']], $kept),
            array_map(static fn (int $rating): array => ['y' => $y($rating), 'rating' => $rating], $scale),
            $from,
            $ratings[0],
            $ratings[\count($ratings) - 1],
            min($ratings),
            max($ratings),
        );
    }

    /** What the rating won or lost over the span. */
    public function change(): int
    {
        return $this->last - $this->first;
    }

    /** @return list<int> round numbers around the ratings, the highest first: two or three steps */
    private static function scale(int $lowest, int $highest): array
    {
        $middle = ($lowest + $highest) / 2;
        $half = max($highest - $lowest, self::MIN_SPAN) / 2;
        foreach ([20, 25, 50, 100, 200, 250, 500, 1000] as $step) {
            $bottom = (int) floor(($middle - $half) / $step) * $step;
            $top = (int) ceil(($middle + $half) / $step) * $step;
            if ($top - $bottom <= 3 * $step) {
                break;
            }
        }

        return range($top, $bottom, -$step);
    }
}
