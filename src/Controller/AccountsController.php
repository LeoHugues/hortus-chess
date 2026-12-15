<?php

namespace App\Controller;

use App\ChessCom\ChessComApi;
use App\Entity\User;
use App\Import\GameImporter;
use App\Lichess\LichessException;
use App\Lichess\LichessOAuth;
use App\Repository\GameRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * The accounts linked: Lichess (OAuth, to play online, solve puzzles and import) and Chess.com (a public
 * name, to import). Nothing is ever sent to these sites but what the player asks for.
 */
final class AccountsController extends AbstractController
{
    private const BACK_KEY = 'lichess_back';

    #[Route('/comptes', name: 'accounts_index', methods: ['GET'])]
    public function index(#[CurrentUser] User $user, GameRepository $games, Request $request): Response
    {
        return $this->render('accounts/index.html.twig', [
            'games' => $games->countFor($user),
            'need' => $request->query->getString('besoin'),
        ]);
    }

    #[Route('/comptes/chesscom', name: 'accounts_chesscom', methods: ['POST'])]
    public function chesscom(#[CurrentUser] User $user, Request $request, ChessComApi $chesscom, EntityManagerInterface $em): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('accounts', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $username = trim($request->request->getString('username'));
        if ('' === $username) {
            $user->setChesscomUsername(null);
            $em->flush();
            $this->addFlash('success', 'Compte Chess.com retiré.');

            return $this->back($request);
        }
        if (!preg_match('/^[A-Za-z0-9_-]{3,25}$/', $username) || null === ($player = $chesscom->player($username))) {
            $this->addFlash('error', \sprintf('Aucun joueur « %s » sur Chess.com.', $username));

            return $this->back($request);
        }
        $user->setChesscomUsername((string) ($player['username'] ?? $username));
        $user->setGamesImportedAt(null);
        $em->flush();
        $this->addFlash('success', 'Compte Chess.com relié. Tes parties arrivent avec la prochaine importation.');

        return $this->back($request);
    }

    #[Route('/lichess/connexion', name: 'accounts_lichess_connect', methods: ['POST'])]
    public function lichessConnect(#[CurrentUser] User $user, Request $request, LichessOAuth $oauth): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('accounts', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }

        // Where to go once linked (the page that asked for it), a path of the app only.
        $back = $request->request->getString('back');
        $request->getSession()->set(self::BACK_KEY, preg_match('#^/(?![/\\\\])#', $back) ? $back : null);

        // The right this page needs, and those given before: linking again must not take them away.
        $extra = array_filter(LichessOAuth::EXTRA_SCOPES, static fn (string $scope): bool => $user->hasLichessScope($scope) || $scope === $request->request->getString('droit'));

        return $this->redirect($oauth->authorizationUrl($request->getSession(), $this->callbackUrl(), array_values($extra)));
    }

    #[Route('/lichess/retour', name: 'accounts_lichess_callback', methods: ['GET'])]
    public function lichessCallback(#[CurrentUser] User $user, Request $request, LichessOAuth $oauth, EntityManagerInterface $em): RedirectResponse
    {
        if ($request->query->has('error')) {
            $this->addFlash('error', 'Connexion à Lichess annulée.');

            return $this->redirectToRoute('accounts_index');
        }
        try {
            $account = $oauth->finish($request->getSession(), $request->query->getString('code'), $request->query->getString('state'), $this->callbackUrl());
        } catch (LichessException $e) {
            $this->addFlash('error', $e->getMessage());

            return $this->redirectToRoute('accounts_index');
        } catch (\Throwable) {
            $this->addFlash('error', 'Lichess ne répond pas, réessaie dans un instant.');

            return $this->redirectToRoute('accounts_index');
        }
        if ($user->getLichessUsername() && 0 !== strcasecmp($user->getLichessUsername(), $account['username'])) {
            $user->setGamesImportedAt(null);
        }
        $user->linkLichess($account['username'], $account['token'], $account['scopes']);
        $em->flush();
        $this->addFlash('success', \sprintf('Compte Lichess « %s » relié.', $account['username']));
        $back = $request->getSession()->remove(self::BACK_KEY);

        return \is_string($back) ? $this->redirect($back) : $this->redirectToRoute('accounts_index');
    }

    #[Route('/lichess/deconnexion', name: 'accounts_lichess_disconnect', methods: ['POST'])]
    public function lichessDisconnect(#[CurrentUser] User $user, Request $request, LichessOAuth $oauth, EntityManagerInterface $em): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('accounts', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        if ($token = $user->getLichessToken()) {
            $oauth->revoke($token);
        }
        // "Oublier" drops the name too (and so the imports); otherwise only online play stops.
        $request->request->getBoolean('forget') ? $user->forgetLichess() : $user->unlinkLichess();
        $em->flush();
        $this->addFlash('success', 'Compte Lichess déconnecté.');

        return $this->redirectToRoute('accounts_index');
    }

    #[Route('/parties/importer', name: 'games_import', methods: ['POST'])]
    public function import(#[CurrentUser] User $user, Request $request, GameImporter $importer): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('import', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        if (!$user->getLichessUsername() && !$user->getChesscomUsername()) {
            $this->addFlash('error', 'Relie d’abord un compte Lichess ou Chess.com.');

            return $this->redirectToRoute('accounts_index');
        }
        $report = $importer->import($user);
        foreach ($report->errors as $error) {
            $this->addFlash('error', $error);
        }
        $this->addFlash('success', match ($report->total()) {
            0 => 'Aucune nouvelle partie.',
            1 => 'Une nouvelle partie importée.',
            default => \sprintf('%d nouvelles parties importées.', $report->total()),
        });

        return $this->redirectToRoute('games_index');
    }

    /** Back to the page that sent the form (a path of the app only), or to the accounts. */
    private function back(Request $request): RedirectResponse
    {
        $back = $request->request->getString('back');

        return preg_match('#^/(?![/\\\\])#', $back) ? $this->redirect($back) : $this->redirectToRoute('accounts_index');
    }

    private function callbackUrl(): string
    {
        return $this->generateUrl('accounts_lichess_callback', [], UrlGeneratorInterface::ABSOLUTE_URL);
    }
}
