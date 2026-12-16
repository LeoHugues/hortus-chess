<?php

namespace App\Controller;

use App\Entity\Friendship;
use App\Entity\User;
use App\Notification\FriendNotices;
use App\Notification\Notifier;
use App\Player\Presence;
use App\Progress\BadgeAwarder;
use App\Repository\FriendshipRepository;
use App\Repository\UserRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** Friends: requests, and the list, those here now first. */
#[Route('/amis')]
final class FriendsController extends AbstractController
{
    public function __construct(
        private readonly FriendshipRepository $friendships,
        private readonly EntityManagerInterface $em,
        private readonly Notifier $notifier,
    ) {
    }

    #[Route('', name: 'friends_index', methods: ['GET'])]
    public function index(#[CurrentUser] User $user, Request $request, UserRepository $users, Presence $presence): Response
    {
        $friends = $this->friendships->friendsOf($user);
        $query = trim($request->query->getString('q'));
        // Those here now first (playing, then online), then the others, the last seen first.
        $statuses = $presence->of($friends);
        usort($friends, static function (User $a, User $b) use ($statuses): int {
            $rank = static fn (User $f): int => null !== $statuses[(int) $f->getId()]->playing ? 0 : ($statuses[(int) $f->getId()]->online ? 1 : 2);

            return [$rank($a), -($a->getSeenAt()?->getTimestamp() ?? 0)] <=> [$rank($b), -($b->getSeenAt()?->getTimestamp() ?? 0)];
        });

        return $this->render('friends/index.html.twig', [
            'friends' => $friends,
            'statuses' => $statuses,
            'incoming' => $this->friendships->incoming($user),
            'outgoing' => $this->friendships->outgoing($user),
            'query' => $query,
            'results' => mb_strlen($query) >= 2 ? $users->search($query, $user) : [],
        ]);
    }

    #[Route('/demander/{username}', name: 'friends_request', methods: ['POST'])]
    public function request(#[CurrentUser] User $user, string $username, Request $request, UserRepository $users, BadgeAwarder $awarder): RedirectResponse
    {
        $this->checkToken($request);
        $other = $users->findOneByUsername($username) ?? throw $this->createNotFoundException();
        $existing = $this->friendships->between($user, $other);
        if ($other === $user) {
            return $this->back($request);
        }
        if (null === $existing) {
            $friendship = new Friendship($user, $other);
            $this->em->persist($friendship);
            $this->em->flush();
            $this->notifier->notify($other, FriendNotices::requestKey($friendship), FriendNotices::request($friendship));
            $this->addFlash('success', \sprintf('Demande envoyée à %s.', $other->getUsername()));
        } elseif (!$existing->isAccepted() && $existing->getAddressee() === $user) {
            // They had asked first: asking back is accepting.
            $existing->accept();
            $this->em->flush();
            $this->notifier->notify($other, FriendNotices::acceptedKey($existing), FriendNotices::accepted($existing));
            $this->addFlash('success', \sprintf('%s et toi êtes maintenant amis.', $other->getUsername()));
        }
        $this->em->flush();
        $awarder->check($user);
        $awarder->check($other);

        return $this->back($request);
    }

    #[Route('/{id}/accepter', name: 'friends_accept', requirements: ['id' => '\d+'], methods: ['POST'])]
    public function accept(#[CurrentUser] User $user, Friendship $friendship, Request $request, BadgeAwarder $awarder): RedirectResponse
    {
        $this->checkToken($request);
        if ($friendship->getAddressee() !== $user) {
            throw $this->createNotFoundException();
        }
        $friendship->accept();
        $this->em->flush();
        $this->notifier->notify($friendship->getRequester(), FriendNotices::acceptedKey($friendship), FriendNotices::accepted($friendship));
        $awarder->check($user);
        $awarder->check($friendship->getRequester());
        $this->addFlash('success', \sprintf('%s et toi êtes maintenant amis.', $friendship->getRequester()->getUsername()));

        return $this->back($request);
    }

    /** Declining a request, cancelling one's own, or removing a friend. */
    #[Route('/{id}/retirer', name: 'friends_remove', requirements: ['id' => '\d+'], methods: ['POST'])]
    public function remove(#[CurrentUser] User $user, Friendship $friendship, Request $request): RedirectResponse
    {
        $this->checkToken($request);
        if ($friendship->getAddressee() !== $user && $friendship->getRequester() !== $user) {
            throw $this->createNotFoundException();
        }
        $this->em->remove($friendship);
        $this->em->flush();

        return $this->back($request);
    }

    private function checkToken(Request $request): void
    {
        if (!$this->isCsrfTokenValid('friends', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
    }

    private function back(Request $request): RedirectResponse
    {
        $back = $request->request->getString('back');

        return str_starts_with($back, '/') && !str_starts_with($back, '//') ? $this->redirect($back) : $this->redirectToRoute('friends_index');
    }
}
