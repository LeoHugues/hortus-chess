<?php

namespace App\Controller;

use App\Entity\User;
use App\Lichess\LichessApi;
use App\Repository\FriendshipRepository;
use App\Repository\SentNotificationRepository;
use App\Repository\UserRepository;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * The « Notifications » page: what waits for an answer (the challenges received and sent, as Lichess has
 * them now; the friend requests), then what the player was told lately (src/Notification/Notifier.php).
 * Opening it reads them all.
 */
final class InboxController extends AbstractController
{
    #[Route('/notifications', name: 'notifications_index', methods: ['GET'])]
    public function index(
        #[CurrentUser] User $user,
        SentNotificationRepository $sent,
        FriendshipRepository $friendships,
        LichessApi $lichess,
        UserRepository $users,
    ): Response {
        $challenges = $lichess->challenges($user);
        // The players of Hortus among those who challenge or are challenged: their avatar, their name here.
        $names = [];
        foreach ($challenges['in'] as $challenge) {
            $names[] = (string) ($challenge['challenger']['id'] ?? '');
        }
        foreach ($challenges['out'] as $challenge) {
            $names[] = (string) ($challenge['destUser']['id'] ?? '');
        }
        $inbox = $sent->inbox($user);
        // Shown as new this time, read from now on (the badges of the page already say so).
        $unread = array_values(array_map(static fn ($notice) => $notice->getId(), array_filter($inbox, static fn ($notice) => !$notice->isRead())));
        $sent->markAllRead($user);

        return $this->render('notifications/index.html.twig', [
            'challenges' => $challenges,
            'players' => $users->byLichessNames($names),
            'requests' => $friendships->incoming($user),
            'inbox' => $inbox,
            'unread' => $unread,
        ]);
    }
}
