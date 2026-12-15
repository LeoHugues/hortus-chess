<?php

namespace App\Tests\Unit\Stats;

use App\Stats\Curve;
use PHPUnit\Framework\TestCase;

final class CurveTest extends TestCase
{
    private \DateTimeImmutable $from;
    private \DateTimeImmutable $to;

    protected function setUp(): void
    {
        $this->from = new \DateTimeImmutable('2026-12-01 00:00');
        $this->to = new \DateTimeImmutable('2026-12-11 00:00');
    }

    public function testItStartsFromTheRatingHeldBeforeAndGoesOnToToday(): void
    {
        $curve = Curve::of([self::point('2026-10-01', 1400), self::point('2026-11-20', 1480), self::point('2026-12-06 00:00', 1520)], $this->from, $this->to);

        self::assertNotNull($curve);
        self::assertSame([[0.0, 1480], [50.0, 1520], [100.0, 1520]], array_map(static fn (array $p): array => [$p['x'], $p['rating']], $curve->points));
        self::assertSame(40, $curve->change());
        self::assertSame([1480, 1520], [$curve->lowest, $curve->highest]);
    }

    public function testOnlyTheLastRatingOfADayIsKept(): void
    {
        $curve = Curve::of([self::point('2026-12-02 10:00', 1500), self::point('2026-12-02 11:00', 1490), self::point('2026-12-02 12:00', 1512)], $this->from, $this->to);

        self::assertSame([1512, 1512], array_column($curve->points ?? [], 'rating'));
    }

    public function testTheRatingOfTodayIsTheOneOfNow(): void
    {
        $curve = Curve::of([self::point('2026-12-02', 1500), self::point('2026-12-11 23:59', 1530)], $this->from, $this->to);

        self::assertSame(1530, $curve?->last);
        self::assertSame(100.0, $curve->points[\count($curve->points) - 1]['x']);
    }

    public function testTheScaleIsMadeOfRoundNumbersAroundTheRatings(): void
    {
        foreach ([[1500, 1500], [1497, 1533], [980, 1420], [600, 2700]] as [$low, $high]) {
            $curve = Curve::of([self::point('2026-12-02', $low), self::point('2026-12-05', $high)], $this->from, $this->to);
            self::assertNotNull($curve);
            $ticks = array_column($curve->ticks, 'rating');
            self::assertGreaterThanOrEqual($high, $ticks[0]);
            self::assertLessThanOrEqual($low, $ticks[\count($ticks) - 1]);
            self::assertContains(\count($ticks), [3, 4]);
            foreach ($curve->points as $point) {
                self::assertTrue($point['y'] >= 0 && $point['y'] <= 100);
            }
        }
    }

    public function testNoRatingNoCurve(): void
    {
        self::assertNull(Curve::of([], $this->from, $this->to));
    }

    /** @return array{date: \DateTimeImmutable, rating: int} */
    private static function point(string $date, int $rating): array
    {
        return ['date' => new \DateTimeImmutable($date), 'rating' => $rating];
    }
}
