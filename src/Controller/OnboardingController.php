<?php

namespace App\Controller;

use App\Entity\User;
use App\Repository\FriendshipRepository;
use App\Repository\InvitationRepository;
use App\Settings\Habits;
use App\Settings\Settings;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * The welcome of a new player, before their first home: who will be their coach and what the app is, the notifications
 * (in the app), their Lichess account (to play online, solve puzzles and be told when it is their turn), Chess.com, and
 * the table they will play on. Each step can be left for later; the welcome is done once (User::finishOnboarding).
 */
final class OnboardingController extends AbstractController
{
    #[Route('/bienvenue', name: 'onboarding', methods: ['GET'])]
    public function step(#[CurrentUser] User $user, Request $request, FriendshipRepository $friendships, InvitationRepository $invitations): Response
    {
        $steps = $this->steps($request);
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
            'settings' => Settings::of($user),
        ]);
    }

    /** The coach, chosen first: from the next step on, theirs is the only face the player sees. */
    #[Route('/bienvenue/coach', name: 'onboarding_coach', methods: ['POST'])]
    public function coach(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): RedirectResponse
    {
        $this->keep($user, $request, 'coach');
        $em->flush();

        return $this->redirectToRoute('onboarding', ['etape' => $this->steps($request)[1]], Response::HTTP_SEE_OTHER);
    }

    /** The end of the welcome, with the table when one was chosen. */
    #[Route('/bienvenue/fin', name: 'onboarding_finish', methods: ['POST'])]
    public function finish(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): RedirectResponse
    {
        $this->keep($user, $request, 'table');
        // They have just chosen between the two: Véra has not to introduce herself on the home page.
        Habits::metTheCoaches($user);
        $user->finishOnboarding();
        $em->flush();

        return $this->redirectToRoute('app_home', [], Response::HTTP_SEE_OTHER);
    }

    /** @return non-empty-list<string> */
    private function steps(Request $request): array
    {
        return $request->attributes->getBoolean('_ux_is_native')
            ? ['bonjour', 'notifications', 'lichess', 'chesscom', 'table']
            : ['bonjour', 'lichess', 'chesscom', 'table'];
    }

    /** The one choice of a step, as « Thème » sends it (settings[coach], settings[table]); nothing sent, nothing changed. */
    private function keep(User $user, Request $request, string $setting): void
    {
        if (!$this->isCsrfTokenValid('onboarding', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        Settings::change($user, array_intersect_key($request->request->all('settings'), [$setting => true]));
    }
}
