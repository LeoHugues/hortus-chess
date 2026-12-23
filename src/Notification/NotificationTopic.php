<?php

namespace App\Notification;

use App\Entity\User;
use App\Settings\Settings;

/**
 * What a notification is about, as the player chooses what reaches their phones (the « Notifications » section of
 * the settings): each topic has its switch, under the one for them all. Told by the notice's tag (one per game,
 * challenge, call or friend). A test notification has no topic: asked for, it always goes.
 *
 * Switched off, a topic no longer reaches the phones; its notices are still kept in the inbox (the « Notifications »
 * page of the app).
 */
enum NotificationTopic: string
{
    case Turn = 'notifyTurn';
    case Challenges = 'notifyChallenges';
    case Calls = 'notifyCalls';
    case Friends = 'notifyFriends';

    public static function of(Notice $notice): ?self
    {
        return match (true) {
            str_starts_with($notice->tag, 'game-') => self::Turn,
            str_starts_with($notice->tag, 'challenge-') => self::Challenges,
            str_starts_with($notice->tag, 'call-') => self::Calls,
            str_starts_with($notice->tag, 'friend-') => self::Friends,
            default => null,
        };
    }

    /** Whether the player lets this notice reach their phones. */
    public static function wanted(User $player, Notice $notice): bool
    {
        $topic = self::of($notice);
        if (null === $topic) {
            return true;
        }
        $settings = Settings::of($player);

        return $settings['notifications'] && $settings[$topic->value];
    }

    public function label(): string
    {
        return match ($this) {
            self::Turn => 'À toi de jouer',
            self::Challenges => 'Défis',
            self::Calls => 'Amis qui cherchent une partie',
            self::Friends => 'Amis',
        };
    }

    public function text(): string
    {
        return match ($this) {
            self::Turn => 'Ton adversaire a joué, un coup prévu est parti',
            self::Challenges => 'Un défi reçu, accepté ou refusé',
            self::Calls => 'Un ami lance un appel à jouer',
            self::Friends => 'Une demande d’ami, une position à trouver',
        };
    }
}
