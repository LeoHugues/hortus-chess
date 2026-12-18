<?php

namespace App\Tests\Unit\Notification;

use App\Entity\User;
use App\Notification\Notice;
use App\Notification\NotificationTopic;
use PHPUnit\Framework\TestCase;

/** What a notice is about, and whether the player lets it reach their phones. */
final class NotificationTopicTest extends TestCase
{
    public function testTheTagTellsTheTopic(): void
    {
        self::assertSame(NotificationTopic::Turn, NotificationTopic::of(self::notice('game-abcdefgh')));
        self::assertSame(NotificationTopic::Challenges, NotificationTopic::of(self::notice('challenge-xyz')));
        self::assertSame(NotificationTopic::Calls, NotificationTopic::of(self::notice('call-12')));
        self::assertSame(NotificationTopic::Friends, NotificationTopic::of(self::notice('friend-3')));
        self::assertNull(NotificationTopic::of(self::notice('test')));
    }

    public function testEverythingByDefaultThenAsThePlayerChose(): void
    {
        $player = new User();
        self::assertTrue(NotificationTopic::wanted($player, self::notice('game-abcdefgh')));

        $player->setSettings(['notifyCalls' => false]);
        self::assertFalse(NotificationTopic::wanted($player, self::notice('call-12')));
        self::assertTrue(NotificationTopic::wanted($player, self::notice('game-abcdefgh')));

        // All off: no topic goes, whatever its own switch says; a test asked for still does.
        $player->setSettings(['notifications' => false]);
        self::assertFalse(NotificationTopic::wanted($player, self::notice('game-abcdefgh')));
        self::assertFalse(NotificationTopic::wanted($player, self::notice('friend-3')));
        self::assertTrue(NotificationTopic::wanted($player, self::notice('test')));
    }

    private static function notice(string $tag): Notice
    {
        return new Notice('Titre', 'Texte', '/', 'turn', $tag);
    }
}
