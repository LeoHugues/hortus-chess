<?php

namespace App\Controller;

use App\Entity\User;
use App\Lichess\LichessApi;
use App\Lichess\LichessException;
use App\Notification\ChallengeNotifier;
use App\Notification\Notifier;
use App\Play\OnlineGameRecorder;
use App\Play\PlannedMoves;
use App\Player\People;
use App\Repository\PlannedMoveRepository;
use App\Repository\UserRepository;
use App\Play\TimeControl;
use App\Settings\Habits;
use Doctrine\ORM\EntityManagerInterface;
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

    /** Where the pieces stand: the first field of a FEN. */
    private const POSITION = '#^[1-8pnbrqkPNBRQK/]{15,90}$#';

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
    public function games(#[CurrentUser] User $user, LichessApi $lichess, People $people): Response
    {
        if (!$user->canPlayOnline()) {
            return $this->redirectToRoute('accounts_index', ['besoin' => 'lichess']);
        }

        $playing = $lichess->playing($user, 50);
        $challenges = $lichess->challenges($user);
        $people->knowSides([...array_column($playing, 'opponent'), ...array_column($challenges['in'], 'challenger'), ...array_column($challenges['out'], 'destUser')]);

        return $this->render('online/games.html.twig', ['playing' => $playing, 'challenges' => $challenges]);
    }

    #[Route('/partie/{id}', name: 'online_game', requirements: ['id' => '[A-Za-z0-9]{8,12}'], methods: ['GET'])]
    public function game(#[CurrentUser] User $user, string $id): Response
    {
        if (!$user->canPlayOnline()) {
            return $this->redirectToRoute('accounts_index', ['besoin' => 'lichess']);
        }

        return $this->render('online/game.html.twig', ['game_id' => substr($id, 0, 8), 'include_lichess_token' => true]);
    }

    /**
     * The game's page is on the player's screen (assets/controllers/online_game_controller.ts): its notices are
     * read. With « position », the one shown: the move that led there needs no notice.
     */
    #[Route('/partie/{id}/vue', name: 'online_seen', requirements: ['id' => '[A-Za-z0-9]{8}'], methods: ['POST'])]
    public function seen(#[CurrentUser] User $user, string $id, Request $request, Notifier $notifier): JsonResponse
    {
        $position = $this->readJson($request)['position'] ?? null;
        if (null !== $position && (!\is_string($position) || !preg_match(self::POSITION, $position))) {
            return $this->jsonError('Position illisible.');
        }
        $notifier->gameSeen($user, $id, $position);

        return new JsonResponse(['ok' => true]);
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
                || (null !== $position && (!\is_string($position) || !preg_match(self::POSITION, $position)))) {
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

    /**
     * Challenging someone on Lichess: a friend, or any player by their Lichess name.
     *
     * A game with a clock is sent by the waiting page itself, from the browser, with a stream Lichess keeps
     * open: a challenge sent from here would expire after 20 seconds, before a friend even saw it. A
     * correspondence one waits as long as it takes: sent from here, and the player need not wait.
     */
    #[Route('/defi', name: 'online_challenge', methods: ['POST'])]
    public function challenge(#[CurrentUser] User $user, Request $request, LichessApi $lichess, ChallengeNotifier $notifier, People $people, EntityManagerInterface $em): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('challenge', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $username = trim($request->request->getString('other')) ?: trim($request->request->getString('username'));
        $tc = TimeControl::fromOnline($request->request->getString('cadence')) ?? new TimeControl(10, 0);
        $color = \in_array($request->request->getString('couleur'), ['white', 'black'], true) ? $request->request->getString('couleur') : 'random';
        $rated = $request->request->getBoolean('rated');
        if (!preg_match('/^[A-Za-z0-9_-]{2,30}$/', $username)) {
            $this->addFlash('error', 'Ce nom Lichess n’est pas valide.');

            return $this->redirectToRoute('play_index', ['_fragment' => 'en-ligne']);
        }
        if (0 === strcasecmp($username, (string) $user->getLichessUsername())) {
            $this->addFlash('error', 'Tu ne peux pas te défier toi-même.');

            return $this->redirectToRoute('play_index', ['_fragment' => 'en-ligne']);
        }

        Habits::keep($user, Habits::CLOCK_ONLINE, $tc->key());
        $em->flush();

        if (!$tc->isCorrespondence()) {
            return $this->redirectToRoute('online_challenge_wait', array_filter([
                'adversaire' => $username,
                'cadence' => $tc->key(),
                'couleur' => $color,
                'classee' => $rated ? 1 : null,
            ]));
        }

        try {
            $challenge = $lichess->challenge($user, $username, $tc->minutes, $tc->increment, $rated, $color, $tc->days);
        } catch (LichessException $e) {
            $this->addFlash('error', $e->getMessage());

            return $this->redirectToRoute('play_index', ['_fragment' => 'en-ligne']);
        }
        $id = (string) ($challenge['id'] ?? '');
        $told = '' !== $id && $notifier->sent($user, $id);
        $this->addFlash('success', \sprintf('Défi en différé envoyé à %s%s : la partie apparaîtra ici dès qu’il l’acceptera.', $people->person($username)->name, $told ? ', qui vient d’être prévenu' : ''));

        return $this->redirectToRoute('online_games');
    }

    /**
     * The waiting page of a challenge with a clock: it sends the challenge to Lichess and keeps it alive while
     * it stays open (assets/controllers/challenge_wait_controller.ts), then opens the game once accepted.
     */
    #[Route('/defi', name: 'online_challenge_wait', methods: ['GET'])]
    public function challengeWait(#[CurrentUser] User $user, Request $request, UserRepository $users): Response
    {
        $username = $request->query->getString('adversaire');
        $tc = TimeControl::fromOnline($request->query->getString('cadence'));
        if (!$user->canPlayOnline()) {
            return $this->redirectToRoute('accounts_index', ['besoin' => 'lichess']);
        }
        if (!preg_match('/^[A-Za-z0-9_-]{2,30}$/', $username) || null === $tc || $tc->isCorrespondence()) {
            return $this->redirectToRoute('play_index', ['_fragment' => 'en-ligne']);
        }
        $color = $request->query->getString('couleur');

        return $this->render('online/challenge.html.twig', [
            'opponent' => $username,
            'friend' => $users->findOneByLichessUsername($username),
            'time_control' => $tc,
            'color' => \in_array($color, ['white', 'black'], true) ? $color : 'random',
            'rated' => $request->query->getBoolean('classee'),
            'include_lichess_token' => true,
        ]);
    }

    /** The waiting page's challenge is on Lichess: the one challenged, when on Hortus, is told at once. */
    #[Route('/defi/{id}/envoye', name: 'online_challenge_sent', requirements: ['id' => '[A-Za-z0-9]{8}'], methods: ['POST'])]
    public function challengeSent(#[CurrentUser] User $user, string $id, Request $request, ChallengeNotifier $notifier): JsonResponse
    {
        $this->readJson($request);

        return new JsonResponse(['told' => $notifier->sent($user, $id)]);
    }

    /** A game against Lichess's own Stockfish (levels 1 to 8): it starts at once. */
    #[Route('/ordinateur', name: 'online_ai', methods: ['POST'])]
    public function ai(#[CurrentUser] User $user, Request $request, LichessApi $lichess, EntityManagerInterface $em): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('challenge', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $level = max(1, min(8, $request->request->getInt('level', 3)));
        $tc = TimeControl::fromOnline($request->request->getString('cadence')) ?? new TimeControl(10, 0);
        $color = \in_array($request->request->getString('couleur'), ['white', 'black'], true) ? $request->request->getString('couleur') : 'random';
        Habits::keep($user, Habits::CLOCK_AI, $tc->key());
        $em->flush();
        try {
            $game = $lichess->challengeAi($user, $level, $tc->minutes, $tc->increment, $color, $tc->days);
        } catch (LichessException $e) {
            $this->addFlash('error', $e->getMessage());

            return $this->redirectToRoute('play_index');
        }

        return $this->redirectToRoute('online_game', ['id' => $game['id'] ?? '']);
    }

    #[Route('/defi/{id}/{answer}', name: 'online_challenge_answer', requirements: ['id' => '[A-Za-z0-9]{8}', 'answer' => 'accepter|refuser|annuler'], methods: ['POST'])]
    public function answer(#[CurrentUser] User $user, string $id, string $answer, Request $request, LichessApi $lichess, ChallengeNotifier $notifier): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('challenge', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $back = match ($request->request->getString('retour')) {
            'parties' => $this->redirectToRoute('online_games'),
            'notifications' => $this->redirectToRoute('notifications_index'),
            default => $this->redirectToRoute('app_home'),
        };
        // The challenge as Lichess has it, read before the answer: whom to tell.
        $challenge = null;
        if ('annuler' !== $answer) {
            foreach ($lichess->challenges($user)['in'] as $received) {
                if (($received['id'] ?? null) === $id) {
                    $challenge = $received;
                }
            }
            if (null === $challenge) {
                $this->addFlash('error', 'Ce défi n’est plus valable : il a été annulé, ou il a expiré.');

                return $back;
            }
        }
        try {
            match ($answer) {
                'accepter' => $lichess->acceptChallenge($user, $id),
                'refuser' => $lichess->declineChallenge($user, $id),
                default => $lichess->cancelChallenge($user, $id),
            };
        } catch (LichessException $e) {
            $this->addFlash('error', $e->getMessage());

            return $back;
        }
        if (null !== $challenge) {
            $notifier->answered($user, $challenge, 'accepter' === $answer);
        }
        if ('accepter' === $answer) {
            return $this->redirectToRoute('online_game', ['id' => $id]);
        }
        if ('annuler' === $answer) {
            $this->addFlash('success', 'Défi annulé.');
        }

        return $back;
    }
}
