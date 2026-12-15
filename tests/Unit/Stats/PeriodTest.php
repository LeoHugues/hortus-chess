<?php

namespace App\Tests\Unit\Stats;

use App\Stats\Period;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class PeriodTest extends TestCase
{
    /** @return iterable<string, array{Period, string, int, string, string}> */
    public static function periods(): iterable
    {
        // A Tuesday.
        yield 'a week, day by day' => [Period::Week, '2026-12-09', 7, 'Mercredi 9 décembre', 'Mardi 15 décembre'];
        yield 'a month, day by day' => [Period::Month, '2026-11-16', 30, 'Lundi 16 novembre', 'Mardi 15 décembre'];
        yield 'three months, from Monday to Monday' => [Period::Quarter, '2026-09-21', 13, 'Semaine du 21 septembre', 'Semaine du 14 décembre'];
        yield 'a year, month by month' => [Period::Year, '2026-01-01', 12, 'Janvier 2026', 'Décembre 2026'];
    }

    #[DataProvider('periods')]
    public function testEachSpanIsCutUpToToday(Period $period, string $start, int $count, string $first, string $last): void
    {
        $now = new \DateTimeImmutable('2026-12-15 14:30');
        $buckets = $period->buckets($now);

        self::assertSame($start.' 00:00', $period->start($now)->format('Y-m-d H:i'));
        self::assertCount($count, $buckets);
        self::assertSame([$first, $last], [$buckets[0]->label, $buckets[$count - 1]->label]);
        self::assertTrue($buckets[$count - 1]->from <= $now && $now < $buckets[$count - 1]->to);
        for ($i = 1; $i < $count; ++$i) {
            self::assertEquals($buckets[$i - 1]->to, $buckets[$i]->from, 'No hole between two columns.');
        }
    }

    public function testTheLastDayOfALongMonthCountsTwelveMonths(): void
    {
        self::assertCount(12, Period::Year->buckets(new \DateTimeImmutable('2027-03-31 23:59')));
        self::assertCount(13, Period::Quarter->buckets(new \DateTimeImmutable('2026-12-20 23:59'))); // a Sunday
        self::assertCount(13, Period::Quarter->buckets(new \DateTimeImmutable('2026-12-21 00:00'))); // a Monday
    }
}
