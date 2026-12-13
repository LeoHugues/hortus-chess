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

    /** Lichess lets an app seek rapid and classical games only, and challenge without bullet. */
    public function testWhatLichessLetsAnAppPlay(): void
    {
        foreach (TimeControl::seeks() as $tc) {
            self::assertContains($tc->speed(), [Speed::Rapid, Speed::Classical], $tc->key());
        }
        foreach (TimeControl::online() as $tc) {
            self::assertContains($tc->speed(), [Speed::Blitz, Speed::Rapid, Speed::Classical], $tc->key());
        }
        self::assertSame(TimeControl::CORRESPONDENCE_DAYS, array_map(fn (TimeControl $tc) => $tc->days, TimeControl::correspondence()));
    }
}
