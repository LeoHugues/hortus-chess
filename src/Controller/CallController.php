<?php

namespace App\Controller;

use App\Entity\GameCall;
use App\Entity\User;
use App\Enum\CallState;
use App\Lichess\LichessException;
use App\Play\GameCalls;
use App\Repository\FriendshipRepository;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * The call of a player to their friends (src/Play/GameCalls.php), opened from the « Jouer » page. One address for
 * all: the player waits there, their friends answer there. Nobody else sees it.
 */
#[Route('/jouer/en-ligne/appel/{id}', requirements: ['id' => '\d+'])]
final class CallController extends AbstractController
{
    use JsonApi;

    public function __construct(
        private readonly GameCalls $calls,
        private readonly FriendshipRepository $friendships,
    ) {
    }

    #[Route('', name: 'online_call', methods: ['GET'])]
    public function show(#[CurrentUser] User $user, GameCall $call): Response
    {
        $this->checkSeen($user, $call);
        if (!$user->canPlayOnline()) {
            return $this->redirectToRoute('accounts_index', ['besoin' => 'lichess']);
        }
        $this->calls->seen($call, $user);
        if (CallState::Playing === $call->state() && $call->isPlayedBy($user)) {
            return $this->redirectToRoute('online_game', ['id' => $call->getGameId()]);
        }

        return $this->render('online/call.html.twig', [
            'call' => $call,
            'mine' => $call->getPlayer() === $user,
            'state' => $call->state(),
        ]);
    }

    /** Asked now and then by the page (assets/controllers/call_controller.ts): what became of the call. */
    #[Route('/etat', name: 'online_call_state', methods: ['GET'])]
    public function state(#[CurrentUser] User $user, GameCall $call): JsonResponse
    {
        $this->checkSeen($user, $call);
        if (CallState::Over === $call->state()) {
            // Not left to the next round of the watch: the friends are told of nothing any more.
            $this->calls->sweep();
        }

        return new JsonResponse([
            'state' => $call->state()->value,
            'seconds' => $call->secondsLeft(),
            'taker' => $call->getTakenBy()?->getUsername(),
            'gameUrl' => CallState::Playing === $call->state() && $call->isPlayedBy($user) ? $this->generateUrl('online_game', ['id' => $call->getGameId()]) : null,
        ]);
    }

    /** « J'y vais » : the first friend to say so plays. */
    #[Route('/prendre', name: 'online_call_take', methods: ['POST'])]
    public function take(#[CurrentUser] User $user, GameCall $call, Request $request): RedirectResponse
    {
        $this->checkSeen($user, $call);
        if (!$this->isCsrfTokenValid('challenge', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        if (!$user->canPlayOnline()) {
            return $this->redirectToRoute('accounts_index', ['besoin' => 'lichess']);
        }
        if ($call->getPlayer() === $user) {
            return $this->redirectToRoute('online_call', ['id' => $call->getId()]);
        }
        try {
            $game = $this->calls->take($call, $user);
        } catch (LichessException $e) {
            $this->addFlash('error', $e->getMessage());
            $game = null;
        }

        // Too late, or Lichess would not: the page of the call says where it stands.
        return null !== $game ? $this->redirectToRoute('online_game', ['id' => $game]) : $this->redirectToRoute('online_call', ['id' => $call->getId()]);
    }

    /** The player gives up, or left the page. */
    #[Route('/retirer', name: 'online_call_withdraw', methods: ['POST'])]
    public function withdraw(#[CurrentUser] User $user, GameCall $call, Request $request): JsonResponse
    {
        $this->readJson($request);
        if ($call->getPlayer() !== $user) {
            throw $this->createNotFoundException();
        }
        $this->calls->withdraw($call);

        return new JsonResponse(['ok' => true]);
    }

    private function checkSeen(User $user, GameCall $call): void
    {
        if ($call->getPlayer() !== $user && !$this->friendships->areFriends($call->getPlayer(), $user)) {
            throw $this->createNotFoundException();
        }
    }
}
