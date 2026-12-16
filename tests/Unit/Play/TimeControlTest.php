<?php

namespace App\Tests\Unit\Play;

use App\Enum\Speed;
use App\Play\TimeControl;
use PHPUnit\Framework\TestCase;

final class TimeControlTest extends TestCase
{
    public function testAClockAndItsSpeed(): void
    {
        $tc = TimeControl::fromOnline('10+5');
        self::assertSame('10+5', $tc->key());
        self::assertSame(Speed::Rapid, $tc->speed());
        self::assertFalse($tc->isCorrespondence());
    }

    public function testDaysPerMoveAreACorrespondenceGame(): void
    {
        $tc = TimeControl::fromOnline('3j');
        self::assertSame(3, $tc->days);
        self::assertSame('3j', $tc->key());
        self::assertSame('3 jours', $tc->label());
        self::assertSame(Speed::Correspondence, $tc->speed());
        self::assertSame('1 jour', TimeControl::fromOnline('1j')->label());
    }

    public function testOnlyTheDaysLichessAllows(): void
    {
        self::assertNull(TimeControl::fromOnline('4j'));
        self::assertNull(TimeControl::fromOnline('30j'));
    }

    public function testTheBotsNeverGetACorrespondenceGame(): void
    {
        self::assertNull(TimeControl::fromString('3j'));
    }

    public function testTheClocksOfAGameOnLichess(): void
    {
        foreach (TimeControl::online() as $tc) {
            self::assertContains($tc->speed(), [Speed::Bullet, Speed::Blitz, Speed::Rapid, Speed::Classical], $tc->key());
        }
        self::assertSame(TimeControl::CORRESPONDENCE_DAYS, array_map(fn (TimeControl $tc) => $tc->days, TimeControl::correspondence()));
    }

    public function testTheCadenceOfAGameImported(): void
    {
        self::assertSame('3+2', TimeControl::fromRecorded('180+2')?->key());
        self::assertSame('10+0', TimeControl::fromRecorded('600')?->key(), 'Chess.com writes no increment');
        self::assertSame('3j', TimeControl::fromRecorded('1/259200')?->key());
        self::assertNull(TimeControl::fromRecorded('30+0'), 'half a minute is not offered');
        self::assertNull(TimeControl::fromRecorded('420+0'), 'nor 7 minutes');
        self::assertNull(TimeControl::fromRecorded('-'));
    }
}
