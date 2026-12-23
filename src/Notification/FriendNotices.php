<?php

namespace App\Notification;

use App\Entity\Friendship;
use App\Entity\PositionChallenge;

/** What the friends are told: a request received, a request accepted, a position to try, what a friend made of it. */
final class FriendNotices
{
    /** The kind of a request's notice: counted apart, while the request waits (src/Twig/NotificationExtension.php). */
    public const REQUEST = 'friend-request';

    public static function requestKey(Friendship $friendship): string
    {
        return 'friend:'.$friendship->getRequester()->getId().':'.$friendship->getAddressee()->getId();
    }

    public static function request(Friendship $friendship): Notice
    {
        return new Notice(
            title: 'Demande d’ami',
            body: \sprintf('%s veut être ton ami.', $friendship->getRequester()->getUsername()),
            path: '/notifications',
            channel: self::REQUEST,
            tag: 'friend-'.$friendship->getRequester()->getId(),
        );
    }

    public static function acceptedKey(Friendship $friendship): string
    {
        return 'friend-accepted:'.$friendship->getRequester()->getId().':'.$friendship->getAddressee()->getId();
    }

    public static function accepted(Friendship $friendship): Notice
    {
        $friend = $friendship->getAddressee()->getUsername();

        return new Notice(
            title: 'Nouvel ami',
            body: \sprintf('%s a accepté ta demande : vous êtes amis.', $friend),
            path: '/joueur/'.rawurlencode($friend),
            channel: 'friend',
            tag: 'friend-'.$friendship->getAddressee()->getId(),
        );
    }

    public static function positionKey(PositionChallenge $challenge): string
    {
        return 'position:'.$challenge->getId();
    }

    public static function position(PositionChallenge $challenge): Notice
    {
        return new Notice(
            title: 'Trouveras-tu mieux ?',
            body: \sprintf('Un défi de %s : trouve le coup qui lui a échappé.', $challenge->getSender()->getUsername()),
            path: '/positions/'.$challenge->getId(),
            channel: 'friend',
            tag: 'friend-position-'.$challenge->getId(),
        );
    }

    public static function positionAnswerKey(PositionChallenge $challenge): string
    {
        return 'position-answer:'.$challenge->getId();
    }

    public static function positionAnswer(PositionChallenge $challenge): Notice
    {
        $friend = $challenge->getReceiver()->getUsername();

        return new Notice(
            title: 'Ta position',
            body: \sprintf($challenge->isFound() ? '%s a trouvé le bon coup.' : '%s ne l’a pas trouvé non plus.', $friend),
            path: '/problemes',
            channel: 'friend',
            tag: 'friend-position-'.$challenge->getId(),
        );
    }
}
