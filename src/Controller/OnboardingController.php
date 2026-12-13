<?php

namespace App\Controller;

use App\Entity\User;
use App\Repository\FriendshipRepository;
use App\Repository\InvitationRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * The welcome of a new player, before their first home: what the app is, the notifications (in the app),
 * their Lichess account (to play online, solve puzzles and be told when it is their turn), and Chess.com.
 * Each step can be left for later; the welcome is done once (User::finishOnboarding).
 */
final class OnboardingController extends AbstractController
{
    #[Route('/bienvenue', name: 'onboarding', methods: ['GET'])]
    public function step(#[CurrentUser] User $user, Request $request, FriendshipRepository $friendships, InvitationRepository $invitations): Response
    {
        $steps = ['bonjour', 'lichess', 'chesscom'];
        if ($request->attributes->getBoolean('_ux_is_native')) {
            array_splice($steps, 1, 0, ['notifications']);
        }
        $step = $request->query->getString('etape', 'bonjour');
        $index = array_search($step, $steps, true);
        if (false === $index) {
            return $this->redirectToRoute('onboarding');
        }

        return $this->render('onboarding/step.html.twig', [
            'step' => $step,
            'steps' => $steps,
            'index' => $index,
            'next' => $steps[$index + 1] ?? null,
            'friends' => 'bonjour' === $step ? $friendships->friendsOf($user) : [],
            'inviter' => $invitations->ofGuest($user)?->getInviter(),
        ]);
    }

    #[Route('/bienvenue/fin', name: 'onboarding_finish', methods: ['POST'])]
    public function finish(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('onboarding', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $user->finishOnboarding();
        $em->flush();

        return $this->redirectToRoute('app_home');
    }
}
