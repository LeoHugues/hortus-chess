<?php

namespace App\Controller;

use App\Entity\User;
use App\Lichess\LichessApi;
use App\Lichess\LichessException;
use App\Notification\ChallengeNotifier;
use App\Notification\Notifier;
use App\Play\GameCalls;
use App\Play\OnlineGameRecorder;
use App\Play\OnlineSetup;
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
    use Frames;
    use JsonApi;

    /** The frame of « Mes parties en cours » (templates/online/_games.html.twig). */
    private const GAMES = 'parties-en-cours';

    /** Where the pieces stand: the first field of a FEN. */
    private const POSITION = '#^[1-8pnbrqkPNBRQK/]{15,90}$#';

    private const LICHESS_NAME = '/^[A-Za-z0-9_-]{2,30}$/';

    /** Finding an opponent is the « En ligne » tab of the « Jouer » page: the old address leads there. */
    #[Route('', name: 'online_seek', methods: ['GET'])]
    public function seek(#[CurrentUser] User $user): RedirectResponse
    {
        return $user->canPlayOnline()
            ? $this->redirectToRoute('play_index')
            : $this->redirectToRoute('accounts_index', ['besoin' => 'lichess']);
    }

    /**
     * The form of the « En ligne » tab: against whom, at which cadence, rated or not, with which pieces. Kept for
     * the next time, then on to what it asks for: a search, a challenge, or a call to one's friends.
     */
    #[Route('/lancer', name: 'online_launch', methods: ['POST'])]
    public function launch(#[CurrentUser] User $user, Request $request, LichessApi $lichess, ChallengeNotifier $notifier, GameCalls $calls, People $people, EntityManagerInterface $em): RedirectResponse
    {
        $form = $request->request;
        if (!$this->isCsrfTokenValid('challenge', $form->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        if (!$user->canPlayOnline()) {
            return $this->redirectToRoute('accounts_index', ['besoin' => 'lichess']);
        }
        $against = $form->getString('contre', OnlineSetup::LEVEL);
        $who = trim($form->getString(OnlineSetup::FRIEND === $against ? 'ami' : 'pseudo'));
        if (OnlineSetup::FRIEND === $against && OnlineSetup::ANYONE === $who) {
            $against = OnlineSetup::FRIENDS;
        }
        $tc = TimeControl::fromOnline($form->getString('cadence')) ?? new TimeControl(10, 0);
        $rated = $form->getBoolean('classee');
        $color = \in_array($form->getString('couleur'), ['white', 'black'], true) ? $form->getString('couleur') : 'random';
        if (!OnlineSetup::allows($against, $tc)) {
            return $this->refuse('Lichess ne permet pas cette cadence contre cet adversaire.');
        }
        if (OnlineSetup::FRIENDS === $against && [] === $calls->friends($user)) {
            return $this->refuse('Aucun de tes amis n’a encore relié Lichess.');
        }
        if (\in_array($against, [OnlineSetup::FRIEND, OnlineSetup::NAME], true)) {
            if (!preg_match(self::LICHESS_NAME, $who)) {
                return $this->refuse('Ce nom Lichess n’est pas valide.');
            }
            if (0 === strcasecmp($who, (string) $user->getLichessUsername())) {
                return $this->refuse('Tu ne peux pas te défier toi-même.');
            }
        }
        OnlineSetup::keep($user, $against, $who, $tc, $rated, $color);
        $em->flush();

        if (OnlineSetup::FRIENDS === $against) {
            return $this->redirectToRoute('online_call', ['id' => $calls->open($user, $tc, $rated, $color)->getId()]);
        }
        try {
            if (OnlineSetup::LEVEL === $against) {
                return $this->search($user, $tc, $rated, $lichess);
            }

            return $this->challenge($user, $who, $tc, $rated, $color, $lichess, $notifier, $people);
        } catch (LichessException $e) {
            return $this->refuse($e->getMessage());
        }
    }

    /**
     * Looking for a stranger. With a clock, the waiting page does it from the browser: Lichess drops the search
     * with the connection. In correspondence, Lichess keeps it in its lobby until someone joins: the player need
     * not wait, the game then shows among theirs.
     */
    private function search(User $user, TimeControl $tc, bool $rated, LichessApi $lichess): RedirectResponse
    {
        if (!$tc->isCorrespondence()) {
            return $this->redirectToRoute('online_search', array_filter(['cadence' => $tc->key(), 'classee' => $rated ? 1 : null]));
        }
        $lichess->seekCorrespondence($user, (int) $tc->days, $rated);
        $this->addFlash('success', \sprintf('Ta recherche en différé (%s par coup) attend un adversaire sur Lichess : la partie apparaîtra ici dès qu’il l’acceptera.', $tc->label()));

        return $this->redirectToRoute('online_games');
    }

    /**
     * Challenging someone on Lichess: a friend, or any player by their Lichess name.
     *
     * A game with a clock is sent by the waiting page itself, from the browser, with a stream Lichess keeps
     * open: a challenge sent from here would expire after 20 seconds, before a friend even saw it. A
     * correspondence one waits as long as it takes: sent from here, and the player need not wait.
     */
    private function challenge(User $user, string $username, TimeControl $tc, bool $rated, string $color, LichessApi $lichess, ChallengeNotifier $notifier, People $people): RedirectResponse
    {
        if (!$tc->isCorrespondence()) {
            return $this->redirectToRoute('online_challenge_wait', array_filter([
                'adversaire' => $username,
                'cadence' => $tc->key(),
                'couleur' => $color,
                'classee' => $rated ? 1 : null,
            ]));
        }
        $challenge = $lichess->challenge($user, $username, $tc->minutes, $tc->increment, $rated, $color, $tc->days);
        $id = (string) ($challenge['id'] ?? '');
        $told = '' !== $id && $notifier->sent($user, $id);
        $this->addFlash('success', \sprintf('Défi en différé envoyé à %s%s : la partie apparaîtra ici dès qu’il l’acceptera.', $people->person($username)->name, $told ? ', qui vient d’être prévenu' : ''));

        return $this->redirectToRoute('online_games');
    }

    /** Back to the « Jouer » page, with the reason. */
    private function refuse(string $reason): RedirectResponse
    {
        $this->addFlash('error', $reason);

        return $this->redirectToRoute('play_index');
    }

    /** The waiting page of a search with a clock: it looks for as long as it stays open (assets/controllers/seek_controller.ts). */
    #[Route('/recherche', name: 'online_search', methods: ['GET'])]
    public function searchWait(#[CurrentUser] User $user, Request $request): Response
    {
        if (!$user->canPlayOnline()) {
            return $this->redirectToRoute('accounts_index', ['besoin' => 'lichess']);
        }
        $tc = TimeControl::fromString($request->query->getString('cadence'));
        if (null === $tc || !OnlineSetup::allows(OnlineSetup::LEVEL, $tc)) {
            return $this->redirectToRoute('play_index');
        }

        return $this->render('online/search.html.twig', [
            'time_control' => $tc,
            'rated' => $request->query->getBoolean('classee'),
            'include_lichess_token' => true,
        ]);
    }

    /** The games under way on Lichess, correspondence ones included: those where it is the player's turn first. */
    #[Route('/parties', name: 'online_games', methods: ['GET'])]
    public function games(#[CurrentUser] User $user, Request $request, LichessApi $lichess, People $people): Response
    {
        if (!$user->canPlayOnline()) {
            return $this->redirectToRoute('accounts_index', ['besoin' => 'lichess']);
        }
        if (!$this->asksFrame($request, self::GAMES)) {
            return $this->render('online/games.html.twig');
        }

        $online = $lichess->underWay($user, 50);
        $challenges = $online['challenges'] ?? ['in' => [], 'out' => []];
        $people->knowSides([...array_column($online['playing'] ?? [], 'opponent'), ...array_column($challenges['in'], 'challenger'), ...array_column($challenges['out'], 'destUser')]);

        return $this->render('online/_games.html.twig', ['playing' => $online['playing'], 'since' => $online['since'], 'challenges' => $challenges]);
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
        if (!preg_match(self::LICHESS_NAME, $username) || null === $tc || $tc->isCorrespondence()) {
            return $this->redirectToRoute('play_index');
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
