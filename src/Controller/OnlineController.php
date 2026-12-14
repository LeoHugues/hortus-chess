<?php

namespace App\Controller;

use App\Entity\User;
use App\Lichess\LichessApi;
use App\Lichess\LichessException;
use App\Play\OnlineGameRecorder;
use App\Play\PlannedMoves;
use App\Repository\PlannedMoveRepository;
use App\Play\TimeControl;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * Playing real people, through the player's own Lichess account (Board API). The pages talk to
 * Lichess from the browser with the player's token; the server only sends challenges and keeps
 * the games once they are over.
 */
#[Route('/jouer/en-ligne')]
final class OnlineController extends AbstractController
{
    use JsonApi;

    #[Route('', name: 'online_seek', methods: ['GET'])]
    public function seek(#[CurrentUser] User $user): Response
    {
        if (!$user->canPlayOnline()) {
            return $this->redirectToRoute('accounts_index', ['besoin' => 'lichess']);
        }

        return $this->render('online/seek.html.twig', [
            'include_lichess_token' => true,
            'seeks' => TimeControl::seeks(),
            'correspondence' => TimeControl::correspondence(),
        ]);
    }

    /**
     * A seek for a correspondence game: Lichess keeps it in its lobby until someone joins, the player
     * need not wait on the page. The game then shows among their games.
     */
    #[Route('/differe', name: 'online_seek_correspondence', methods: ['POST'])]
    public function seekCorrespondence(#[CurrentUser] User $user, Request $request, LichessApi $lichess): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('challenge', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $tc = TimeControl::fromOnline($request->request->getString('cadence'));
        if (null === $tc || !$tc->isCorrespondence()) {
            $this->addFlash('error', 'Choisis le nombre de jours par coup.');

            return $this->redirectToRoute('online_seek');
        }
        try {
            $lichess->seekCorrespondence($user, (int) $tc->days, $request->request->getBoolean('rated'));
        } catch (LichessException $e) {
            $this->addFlash('error', $e->getMessage());

            return $this->redirectToRoute('online_seek');
        }
        $this->addFlash('success', \sprintf('Ta recherche en différé (%s par coup) attend un adversaire sur Lichess : la partie apparaîtra ici dès qu’il l’acceptera.', $tc->label()));

        return $this->redirectToRoute('online_games');
    }

    /** The games under way on Lichess, correspondence ones included: those where it is the player's turn first. */
    #[Route('/parties', name: 'online_games', methods: ['GET'])]
    public function games(#[CurrentUser] User $user, LichessApi $lichess): Response
    {
        if (!$user->canPlayOnline()) {
            return $this->redirectToRoute('accounts_index', ['besoin' => 'lichess']);
        }

        return $this->render('online/games.html.twig', [
            'playing' => $lichess->playing($user, 50),
            'challenges' => $lichess->challenges($user),
        ]);
    }

    #[Route('/partie/{id}', name: 'online_game', requirements: ['id' => '[A-Za-z0-9]{8,12}'], methods: ['GET'])]
    public function game(#[CurrentUser] User $user, string $id): Response
    {
        if (!$user->canPlayOnline()) {
            return $this->redirectToRoute('accounts_index', ['besoin' => 'lichess']);
        }

        return $this->render('online/game.html.twig', ['game_id' => substr($id, 0, 8), 'include_lichess_token' => true]);
    }

    /** The moves the player planned in the game (correspondence), as the page shows them. */
    #[Route('/partie/{id}/prevus', name: 'online_planned', requirements: ['id' => '[A-Za-z0-9]{8}'], methods: ['GET'])]
    public function planned(#[CurrentUser] User $user, string $id, PlannedMoveRepository $planned): JsonResponse
    {
        return new JsonResponse(['moves' => array_map(static fn ($move) => $move->toArray(), $planned->forGame($user, $id))]);
    }

    /**
     * The player's plan for the game, replaced: conditional moves (a position each) and the move « whatever he
     * plays » (none). The watch plays them when the player's turn comes (src/Play/PlannedMoves.php).
     */
    #[Route('/partie/{id}/prevus', name: 'online_plan', requirements: ['id' => '[A-Za-z0-9]{8}'], methods: ['POST'])]
    public function plan(#[CurrentUser] User $user, string $id, Request $request, PlannedMoves $plannedMoves, PlannedMoveRepository $planned): JsonResponse
    {
        $data = $this->readJson($request);
        if (!$user->canPlayOnline()) {
            return $this->jsonError('Relie d’abord ton compte Lichess.', 403);
        }
        $moves = [];
        foreach (\array_slice(\is_array($data['moves'] ?? null) ? $data['moves'] : [], 0, 60) as $move) {
            $ply = \is_array($move) ? ($move['ply'] ?? null) : null;
            $position = $move['position'] ?? null;
            $uci = (string) ($move['uci'] ?? '');
            if (!\is_int($ply) || $ply < 1 || $ply > 1000 || !preg_match('/^[a-h][1-8][a-h][1-8][qrbn]?$/', $uci)
                || (null !== $position && (!\is_string($position) || !preg_match('#^[1-8pnbrqkPNBRQK/]{15,90}$#', $position)))) {
                return $this->jsonError('Coup prévu illisible.');
            }
            $moves[] = ['ply' => $ply, 'position' => $position, 'uci' => $uci, 'label' => mb_substr(trim((string) ($move['label'] ?? $uci)), 0, 60)];
        }
        $plannedMoves->replace($user, $id, $moves);

        return new JsonResponse(['moves' => array_map(static fn ($move) => $move->toArray(), $planned->forGame($user, $id))]);
    }

    #[Route('/partie/{id}/fin', name: 'online_finished', requirements: ['id' => '[A-Za-z0-9]{8}'], methods: ['POST'])]
    public function finished(#[CurrentUser] User $user, string $id, Request $request, OnlineGameRecorder $recorder): JsonResponse
    {
        $this->readJson($request);
        $saved = $recorder->record($user, $id);

        return new JsonResponse([
            'reviewUrl' => $saved['game'] ? $this->generateUrl('games_show', ['id' => $saved['game']->getId(), 'revoir' => 1]) : null,
            'reward' => $saved['reward']->toArray(),
        ]);
    }

    /** Challenging someone on Lichess: a friend, or any player by their Lichess name. */
    #[Route('/defi', name: 'online_challenge', methods: ['POST'])]
    public function challenge(#[CurrentUser] User $user, Request $request, LichessApi $lichess): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('challenge', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $username = trim($request->request->getString('other')) ?: trim($request->request->getString('username'));
        $tc = TimeControl::fromOnline($request->request->getString('cadence')) ?? new TimeControl(10, 0);
        $color = \in_array($request->request->getString('couleur'), ['white', 'black'], true) ? $request->request->getString('couleur') : 'random';
        if (!preg_match('/^[A-Za-z0-9_-]{2,30}$/', $username)) {
            $this->addFlash('error', 'Ce nom Lichess n’est pas valide.');

            return $this->redirectToRoute('play_index');
        }
        try {
            $challenge = $lichess->challenge($user, $username, $tc->minutes, $tc->increment, $request->request->getBoolean('rated'), $color, $tc->days);
        } catch (LichessException $e) {
            $this->addFlash('error', $e->getMessage());

            return $this->redirectToRoute('play_index');
        }

        if ($tc->isCorrespondence()) {
            // A correspondence challenge waits as long as it takes: no need to stay on a waiting page.
            $this->addFlash('success', \sprintf('Défi en différé envoyé à %s : la partie apparaîtra ici dès qu’il l’acceptera.', $username));

            return $this->redirectToRoute('online_games');
        }

        return $this->redirectToRoute('online_challenge_wait', ['id' => $challenge['id'] ?? $challenge['challenge']['id'] ?? '', 'adversaire' => $username]);
    }

    #[Route('/defi/{id}', name: 'online_challenge_wait', requirements: ['id' => '[A-Za-z0-9]{8}'], methods: ['GET'])]
    public function challengeWait(string $id, Request $request): Response
    {
        return $this->render('online/challenge.html.twig', [
            'challenge_id' => $id,
            'opponent' => $request->query->getString('adversaire'),
            'include_lichess_token' => true,
        ]);
    }

    /** A game against Lichess's own Stockfish (levels 1 to 8): it starts at once. */
    #[Route('/ordinateur', name: 'online_ai', methods: ['POST'])]
    public function ai(#[CurrentUser] User $user, Request $request, LichessApi $lichess): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('challenge', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $level = max(1, min(8, $request->request->getInt('level', 3)));
        $tc = TimeControl::fromOnline($request->request->getString('cadence')) ?? new TimeControl(10, 0);
        $color = \in_array($request->request->getString('couleur'), ['white', 'black'], true) ? $request->request->getString('couleur') : 'random';
        try {
            $game = $lichess->challengeAi($user, $level, $tc->minutes, $tc->increment, $color, $tc->days);
        } catch (LichessException $e) {
            $this->addFlash('error', $e->getMessage());

            return $this->redirectToRoute('play_index');
        }

        return $this->redirectToRoute('online_game', ['id' => $game['id'] ?? '']);
    }

    #[Route('/defi/{id}/{answer}', name: 'online_challenge_answer', requirements: ['id' => '[A-Za-z0-9]{8}', 'answer' => 'accepter|refuser|annuler'], methods: ['POST'])]
    public function answer(#[CurrentUser] User $user, string $id, string $answer, Request $request, LichessApi $lichess): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('challenge', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        try {
            match ($answer) {
                'accepter' => $lichess->acceptChallenge($user, $id),
                'refuser' => $lichess->declineChallenge($user, $id),
                default => $lichess->cancelChallenge($user, $id),
            };
        } catch (LichessException $e) {
            $this->addFlash('error', $e->getMessage());

            return $this->redirectToRoute('app_home');
        }
        if ('accepter' === $answer) {
            return $this->redirectToRoute('online_game', ['id' => $id]);
        }

        // Back to the list of games when the answer came from it.
        return 'parties' === $request->request->getString('retour') ? $this->redirectToRoute('online_games') : $this->redirectToRoute('app_home');
    }
}
