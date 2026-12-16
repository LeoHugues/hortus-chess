<?php

namespace App\Tests\Unit\Player;

use App\Entity\User;
use App\Player\Presence;
use PHPUnit\Framework\TestCase;

final class PresenceTest extends TestCase
{
    public function testAPlayerSeenInTheLastFiveMinutesIsHere(): void
    {
        $now = new \DateTimeImmutable('2026-12-16 18:00:00');
        $player = new User();
        self::assertFalse(Presence::inApp($player, $now));
        $player->setSeenAt($now->modify('-4 minutes'));
        self::assertTrue(Presence::inApp($player, $now));
        $player->setSeenAt($now->modify('-6 minutes'));
        self::assertFalse(Presence::inApp($player, $now));
    }
}
