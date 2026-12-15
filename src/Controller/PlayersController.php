<?php

namespace App\Controller;

use App\Entity\User;
use App\Invitation\Invitations;
use App\Lichess\LichessOAuth;
use App\Repository\GameRepository;
use App\Repository\InvitationRepository;
use App\Repository\UserRepository;
use App\Security\PlayerRemover;
use App\Sso\PocketId;
use App\Sso\PocketIdAccount;
use App\Sso\PocketIdException;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * For the admins (ADMIN_USERNAMES) only: every player, whether their account at Pocket ID still lets them
 * sign in, and deleting the ones left behind. To anyone else, these pages do not exist.
 */
#[Route('/admin/joueurs')]
final class PlayersController extends AbstractController
{
    public function __construct(
        private readonly Invitations $rules,
        private readonly InvitationRepository $invitations,
        private readonly PocketId $pocketId,
    ) {
    }

    #[Route('', name: 'players_index', methods: ['GET'])]
    public function index(#[CurrentUser] User $user, UserRepository $users): Response
    {
        $this->adminOnly($user);
        $entries = [];
        $answers = true;
        foreach ($users->findBy([], ['createdAt' => 'DESC']) as $player) {
            $status = $this->status($player, $answers);
            // Pocket ID does not answer: not worth waiting for it once per player.
            $answers = $answers && 'unknown' !== $status;
            $entries[] = ['player' => $player, 'status' => $status, 'invitation' => $this->invitations->ofGuest($player)];
        }
        // Those who cannot sign in first: what one comes here for.
        usort($entries, static fn (array $a, array $b) => \in_array($b['status'], ['missing', 'no_passkey'], true) <=> \in_array($a['status'], ['missing', 'no_passkey'], true));

        return $this->render('players/index.html.twig', ['entries' => $entries, 'answers' => $answers]);
    }

    #[Route('/{id}', name: 'players_show', requirements: ['id' => '\d+'], methods: ['GET'])]
    public function show(#[CurrentUser] User $user, User $player, GameRepository $games): Response
    {
        $this->adminOnly($user);

        return $this->render('players/show.html.twig', [
            'player' => $player,
            'status' => $this->status($player),
            'invitation' => $this->invitations->ofGuest($player),
            'games' => $games->countFor($player),
            'admin' => $this->rules->isAdmin($player),
        ]);
    }

    #[Route('/{id}/supprimer', name: 'players_delete', requirements: ['id' => '\d+'], methods: ['POST'])]
    public function delete(#[CurrentUser] User $user, User $player, Request $request, PlayerRemover $remover, LichessOAuth $lichess): RedirectResponse
    {
        $this->adminOnly($user);
        if (!$this->isCsrfTokenValid('players', $request->request->getString('_token')) || $this->rules->isAdmin($player)) {
            throw $this->createAccessDeniedException();
        }
        $name = $player->getUsername();
        if ($request->request->getBoolean('account') && $player->getSsoSubject()) {
            try {
                $this->pocketId->deleteUser($player->getSsoSubject());
            } catch (PocketIdException $e) {
                $this->addFlash('error', \sprintf('%s n’a pas été supprimé. %s', $name, $e->getMessage()));

                return $this->redirectToRoute('players_show', ['id' => $player->getId()]);
            }
        }
        if ($token = $player->getLichessToken()) {
            $lichess->revoke($token);
        }
        // Their links go with them: so do the friends still joining with one.
        foreach ($this->invitations->pending($player) as $invitation) {
            $this->rules->abandon($invitation);
        }
        $remover->remove($player);
        $this->addFlash('success', \sprintf('%s est supprimé.', $name));

        return $this->redirectToRoute('players_index');
    }

    /** "ready", "no_passkey", "missing" (deleted at Pocket ID), "unlinked" (no account there) or "unknown" (no answer). */
    private function status(User $player, bool $ask = true): string
    {
        if (!$player->getSsoSubject()) {
            return 'unlinked';
        }

        return match ($ask ? $this->pocketId->account($player->getSsoSubject()) : null) {
            PocketIdAccount::Ready => 'ready',
            PocketIdAccount::NoPasskey => 'no_passkey',
            PocketIdAccount::Missing => 'missing',
            null => 'unknown',
        };
    }

    private function adminOnly(User $user): void
    {
        if (!$this->rules->isAdmin($user)) {
            throw $this->createNotFoundException();
        }
    }
}
