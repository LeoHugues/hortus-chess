<?php

namespace App\Twig;

use App\Entity\User;
use App\Notification\FriendNotices;
use App\Repository\FriendshipRepository;
use App\Repository\SentNotificationRepository;
use Symfony\Bundle\SecurityBundle\Security;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

/**
 * unread_notifications(): what is new for the signed-in player (the bell, the home tab's dot): the notices not
 * seen yet, and the friend requests as long as they wait for an answer (their notice is not counted twice).
 */
final class NotificationExtension extends AbstractExtension
{
    /** @var array<int, int> per player, once per request */
    private array $counts = [];

    public function __construct(
        private readonly Security $security,
        private readonly SentNotificationRepository $sent,
        private readonly FriendshipRepository $friendships,
    ) {
    }

    public function getFunctions(): array
    {
        return [new TwigFunction('unread_notifications', $this->unread(...))];
    }

    public function unread(): int
    {
        $user = $this->security->getUser();
        if (!$user instanceof User || null === $user->getId()) {
            return 0;
        }

        return $this->counts[$user->getId()] ??= $this->sent->countUnread($user, except: FriendNotices::REQUEST) + \count($this->friendships->incoming($user));
    }
}
