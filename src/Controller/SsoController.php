<?php

namespace App\Controller;

use App\Entity\User;
use App\Progress\PathPlan;
use App\Repository\UserRepository;
use App\Sso\AppHandoff;
use App\Sso\SsoClient;
use App\Sso\SsoException;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
use Symfony\Component\Security\Http\Authenticator\Passport\Badge\RememberMeBadge;

/**
 * Signing in with the shared account of the server (see SsoClient): a first visit creates the player,
 * the next ones find them by the account's subject. A player who already has a password here links the
 * shared account from "Comptes liés", so that no one takes over an account by its e-mail address.
 *
 * In the Android app, the provider's page is opened in the phone's browser, which can use passkeys,
 * and the sign-in comes back to the app with a ticket (see AppHandoff).
 */
final class SsoController extends AbstractController
{
    /** In the browser's session: the state of the app's sign-in that this one is done for. */
    private const APP_STATE = 'sso_app_state';

    public function __construct(private readonly SsoClient $sso, private readonly AppHandoff $handoff)
    {
    }

    #[Route('/connexion/sso', name: 'sso_login', methods: ['GET'])]
    public function login(Request $request): RedirectResponse
    {
        if (!$this->sso->isEnabled()) {
            throw $this->createNotFoundException();
        }
        if ($this->getUser()) {
            return $this->redirectToRoute('app_home');
        }
        $request->getSession()->remove(self::APP_STATE);

        return $this->redirect($this->sso->authorizationUrl($request->getSession(), $this->callbackUrl()));
    }

    #[Route('/comptes/sso', name: 'sso_link', methods: ['POST'])]
    public function link(Request $request): RedirectResponse
    {
        if (!$this->sso->isEnabled()) {
            throw $this->createNotFoundException();
        }
        if (!$this->isCsrfTokenValid('accounts', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $request->getSession()->remove(self::APP_STATE);

        return $this->redirect($this->sso->authorizationUrl($request->getSession(), $this->callbackUrl(), link: true));
    }

    /**
     * In the app: the sign-in starts in the app's session (its state), then the page sends the phone's
     * browser to sso_app_start with that state. The app catches that address before anything else: the
     * provider's own addresses do not carry the state (Pocket ID sends /authorize on to /interaction).
     * Signed in, it is to link the account ("Comptes liés"); signed out, to sign in.
     */
    #[Route('/connexion/sso/appli/preparer', name: 'sso_app_prepare', methods: ['GET'])]
    public function appPrepare(Request $request): Response
    {
        if (!$this->sso->isEnabled()) {
            throw $this->createNotFoundException();
        }
        $signedIn = null !== $this->getUser();
        if (!$request->attributes->getBoolean('_ux_is_native')) {
            return $this->redirectToRoute($signedIn ? 'accounts_index' : 'sso_login');
        }
        $this->sso->authorizationUrl($request->getSession(), $this->callbackUrl(), link: $signedIn);

        return $this->render('security/sso_app_prepare.html.twig', [
            'start_url' => $this->generateUrl('sso_app_start', ['state' => $this->sso->pendingState($request->getSession())]),
            'sso_name' => $this->sso->name(),
            'back_url' => $this->generateUrl($signedIn ? 'accounts_index' : 'app_login'),
        ]);
    }

    /** In the phone's browser, for the app: a sign-in of its own, done for the app's one (its state). */
    #[Route('/connexion/sso/appli', name: 'sso_app_start', methods: ['GET'])]
    public function appStart(Request $request): RedirectResponse
    {
        $state = $request->query->getString('state');
        if (!$this->sso->isEnabled() || !AppHandoff::isToken($state)) {
            throw $this->createNotFoundException();
        }
        $request->getSession()->set(self::APP_STATE, $state);

        return $this->redirect($this->sso->authorizationUrl($request->getSession(), $this->callbackUrl()));
    }

    /** In the app, with the ticket from the browser: the sign-in is finished by the session that started it. */
    #[Route('/connexion/sso/appli/retour', name: 'sso_app_finish', methods: ['GET'])]
    public function appFinish(Request $request, UserRepository $users, EntityManagerInterface $em, Security $security): RedirectResponse
    {
        if (!$this->sso->isEnabled()) {
            throw $this->createNotFoundException();
        }
        $back = $this->getUser() ? 'accounts_index' : 'app_login';
        $handed = $this->handoff->take($request->query->getString('ticket'));
        $link = $handed ? $this->sso->claim($request->getSession(), $handed['state']) : null;
        if (null === $link) {
            $this->addFlash('error', 'La connexion a expiré, recommence.');

            return $this->redirectToRoute($back);
        }

        return $this->complete($handed['account'] + ['link' => $link], $users, $em, $security);
    }

    #[Route('/connexion/sso/retour', name: 'sso_callback', methods: ['GET'])]
    public function callback(Request $request, UserRepository $users, EntityManagerInterface $em, Security $security): Response
    {
        if (!$this->sso->isEnabled()) {
            throw $this->createNotFoundException();
        }
        $appState = $request->getSession()->remove(self::APP_STATE);
        if (\is_string($appState)) {
            return $this->handToTheApp($request, $appState);
        }
        $back = $this->getUser() ? 'accounts_index' : 'app_login';
        if ($request->query->has('error')) {
            $this->addFlash('error', 'Connexion annulée.');

            return $this->redirectToRoute($back);
        }
        try {
            $account = $this->sso->finish($request->getSession(), $request->query->getString('code'), $request->query->getString('state'), $this->callbackUrl());
        } catch (SsoException $e) {
            $this->addFlash('error', $e->getMessage());

            return $this->redirectToRoute($back);
        } catch (\Throwable) {
            $this->addFlash('error', \sprintf('%s ne répond pas, réessaie dans un instant.', $this->sso->name()));

            return $this->redirectToRoute($back);
        }

        return $this->complete($account, $users, $em, $security);
    }

    /** Back in the browser from a sign-in done for the app: the account goes to the app with a ticket. */
    private function handToTheApp(Request $request, string $appState): Response
    {
        $error = null;
        $ticket = null;
        if ($request->query->has('error')) {
            $error = 'Connexion annulée.';
        } else {
            try {
                $account = $this->sso->finish($request->getSession(), $request->query->getString('code'), $request->query->getString('state'), $this->callbackUrl());
                unset($account['link']);
                $ticket = $this->handoff->issue($account, $appState);
            } catch (SsoException $e) {
                $error = $e->getMessage();
            } catch (\Throwable) {
                $error = \sprintf('%s ne répond pas, réessaie dans un instant.', $this->sso->name());
            }
        }

        return $this->render('security/sso_app_return.html.twig', [
            'error' => $error,
            'return_url' => AppHandoff::returnUrl($ticket),
            'sso_name' => $this->sso->name(),
        ]);
    }

    /**
     * The account the provider vouched for: linked to the player signed in, or signed in with (a new
     * player the first time).
     *
     * @param array{subject: string, email: ?string, username: ?string, name: ?string, link: bool} $account
     */
    private function complete(array $account, UserRepository $users, EntityManagerInterface $em, Security $security): RedirectResponse
    {
        $current = $this->getUser();
        $owner = $users->findOneBy(['ssoSubject' => $account['subject']]);

        if ($account['link']) {
            if (!$current instanceof User) {
                return $this->redirectToRoute('app_login');
            }
            if ($owner && $owner !== $current) {
                $this->addFlash('error', \sprintf('Ce compte %s est déjà relié à un autre joueur.', $this->sso->name()));
            } else {
                $current->linkSso($account['subject']);
                $em->flush();
                $this->addFlash('success', \sprintf('Compte %s relié : tu peux maintenant te connecter avec lui.', $this->sso->name()));
            }

            return $this->redirectToRoute('accounts_index');
        }

        $user = $owner;
        if (!$user) {
            if ($account['email'] && $users->findOneBy(['email' => $account['email']])) {
                $this->addFlash('error', \sprintf(
                    'Un compte Hortus Chess utilise déjà l’adresse %s : connecte-toi avec ton mot de passe, puis relie ton compte %s depuis « Comptes liés ».',
                    $account['email'],
                    $this->sso->name(),
                ));

                return $this->redirectToRoute('app_login');
            }
            $user = $this->newPlayer($account, $users);
            $em->persist($user);
            $em->flush();
            $this->addFlash('success', \sprintf('Bienvenue, %s !', $user->getUsername()));
        }
        // Remembered like a sign-in with the password (remember_me in security.yaml): the session alone
        // would not outlive the app being closed, nor the server's clean-up of idle sessions.
        $security->login($user, 'form_login', 'main', [(new RememberMeBadge())->enable()]);

        return $this->redirectToRoute('app_home');
    }

    /** @param array{subject: string, email: ?string, username: ?string, name: ?string} $account */
    private function newPlayer(array $account, UserRepository $users): User
    {
        $start = PathPlan::STARTS['debutant'];
        $user = (new User())
            ->linkSso($account['subject'])
            // No password of its own: the form never accepts an empty one, so only the provider signs it in.
            ->setPassword('')
            ->setEmail($account['email'] ?? substr(hash('sha256', $account['subject']), 0, 32).'@sso.invalid')
            ->setUsername($this->freeUsername($account['username'] ?? $account['name'] ?? strstr((string) $account['email'], '@', true) ?: 'joueur', $users))
            ->setAvatarColor(User::AVATAR_COLORS[array_rand(User::AVATAR_COLORS)])
            ->setAvatarPiece(User::AVATAR_PIECES[array_rand(User::AVATAR_PIECES)]);
        $user->setPath($start['level'], 0);
        $user->setPuzzleRating($start['rating'], 350, 0.09);

        return $user;
    }

    /** The name from the provider, made to fit the rules of a pseudo here, with a number if it is taken. */
    private function freeUsername(string $wanted, UserRepository $users): string
    {
        $base = mb_substr((string) preg_replace('/[^\p{L}0-9_.-]+/u', '', str_replace(' ', '_', $wanted)), 0, 20);
        if (mb_strlen($base) < 3) {
            $base = 'joueur';
        }
        for ($n = 1, $name = $base; $users->findOneBy(['username' => $name]); ++$n) {
            $name = $base.($n + 1);
        }

        return $name;
    }

    private function callbackUrl(): string
    {
        return $this->generateUrl('sso_callback', [], UrlGeneratorInterface::ABSOLUTE_URL);
    }
}
