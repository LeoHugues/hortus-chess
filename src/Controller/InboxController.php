<?php

namespace App\Controller;

use App\Entity\User;
use App\Lichess\LichessApi;
use App\Player\People;
use App\Repository\FriendshipRepository;
use App\Repository\SentNotificationRepository;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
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
    use Frames;

    /** The challenges, as Lichess has them now (templates/notifications/_challenges.html.twig). */
    private const CHALLENGES = 'defis';

    #[Route('/notifications', name: 'notifications_index', methods: ['GET'])]
    public function index(
        #[CurrentUser] User $user,
        Request $request,
        SentNotificationRepository $sent,
        FriendshipRepository $friendships,
        LichessApi $lichess,
        People $people,
    ): Response {
        if ($this->asksFrame($request, self::CHALLENGES)) {
            $challenges = $lichess->challengesIfKnown($user);
            $people->knowSides([...array_column($challenges['in'] ?? [], 'challenger'), ...array_column($challenges['out'] ?? [], 'destUser')]);

            return $this->render('notifications/_challenges.html.twig', ['challenges' => $challenges]);
        }
        $inbox = $sent->inbox($user);
        // Shown as new this time, read from now on (the badges of the page already say so).
        $unread = array_values(array_map(static fn ($notice) => $notice->getId(), array_filter($inbox, static fn ($notice) => !$notice->isRead())));
        $sent->markAllRead($user);

        return $this->render('notifications/index.html.twig', [
            'requests' => $friendships->incoming($user),
            'inbox' => $inbox,
            'unread' => $unread,
        ]);
    }
}
