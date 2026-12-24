<?php

namespace App\Tests\Unit\Training;

use App\Entity\Game;
use App\Entity\Mistake;
use App\Entity\User;
use PHPUnit\Framework\TestCase;

/** A mistake comes back at growing intervals, and leaves once found three times, days apart. */
final class MistakeTest extends TestCase
{
    public function testItIsLearntWhenFoundThreeTimesDaysApart(): void
    {
        $mistake = $this->mistake();
        $monday = new \DateTimeImmutable('2026-12-21 21:30');
        self::assertTrue($mistake->isDue($monday));
        self::assertTrue($mistake->record(true, $monday));
        self::assertSame(2, $mistake->daysOfRest());
        // At once, and the next day, it proves nothing.
        self::assertFalse($mistake->record(true, $monday->modify('+5 minutes')));
        self::assertFalse($mistake->isDue($monday->modify('+1 day')));
        self::assertSame(1, $mistake->getStreak());
        // The day it comes back, from the morning.
        self::assertTrue($mistake->isDue(new \DateTimeImmutable('2026-12-23 08:00')));
        self::assertTrue($mistake->record(true, new \DateTimeImmutable('2026-12-23 08:00')));
        self::assertFalse($mistake->isDue(new \DateTimeImmutable('2026-12-29 23:00')));
        self::assertTrue($mistake->record(true, new \DateTimeImmutable('2026-12-30 08:00')));
        self::assertTrue($mistake->isMastered());
        self::assertFalse($mistake->isDue(new \DateTimeImmutable('2027-06-01')));
    }

    public function testAMissStartsItAgainAtOnce(): void
    {
        $mistake = $this->mistake();
        $now = new \DateTimeImmutable('2026-12-21 21:30');
        $mistake->record(true, $now);
        self::assertFalse($mistake->record(false, $now->modify('+1 hour')));
        self::assertSame(0, $mistake->getStreak());
        self::assertTrue($mistake->isDue($now->modify('+1 hour')));
    }

    public function testAnotherReviewKeepsWhatWasLearnt(): void
    {
        $mistake = $this->mistake();
        $mistake->record(true, new \DateTimeImmutable('2026-12-21'));
        $mistake->reviewAgain('d2d4', 'blunder', 31.0);
        self::assertSame(1, $mistake->getStreak());
        self::assertSame('d2d4', $mistake->getBest());
        self::assertNotNull($mistake->getDueAt());
    }

    private function mistake(): Mistake
    {
        return new Mistake(self::createStub(User::class), self::createStub(Game::class), 12, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'a3', 'e2e4', 'mistake', 12.0);
    }
}
