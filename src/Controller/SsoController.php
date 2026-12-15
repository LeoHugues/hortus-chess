<?php

namespace App\Controller;

use App\Entity\User;
use App\Invitation\Invitations;
use App\Repository\InvitationRepository;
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
 * the next ones find them by the account's subject. A player from before the shared account links it
 * from "Comptes liés", never by the e-mail address, so that no one takes over an account by it. Passwords
 * no longer open anything once it is on (see PasswordSignInGuard).
 *
 * In the Android app, the provider's page is opened in the phone's browser, which can use passkeys,
 * and the sign-in comes back to the app with a ticket (see AppHandoff).
 */
final class SsoController extends AbstractController
{
    /** In the browser's session: the state of the app's sign-in that this one is done for. */
    private const APP_STATE = 'sso_app_state';

    public function __construct(
        private readonly SsoClient $sso,
        private readonly AppHandoff $handoff,
        private readonly Invitations $rules,
        private readonly InvitationRepository $invitations,
    ) {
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
     * The account the provider vouched for: linked to the player signed in, or signed in with (the player
     * made with it from an invitation).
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
            // Only a friend with an invitation joins: their player is made with it (InvitationController),
            // never from an account of the provider that turns up on its own.
            $this->addFlash('error', \sprintf('Ce compte %s n’a pas de joueur ici : pour nous rejoindre, il faut le lien d’invitation d’un ami.', $this->sso->name()));

            return $this->redirectToRoute('app_login');
        }
        // Adding the passkey starts with a one-time link, which leaves the browser signed in at Pocket ID: this
        // sign-in would work once, then never again without a passkey. So the passkey first.
        $invitation = $this->invitations->ofGuest($user);
        if ($invitation?->isPending()) {
            $this->rules->settle($invitation);
            if ($invitation->isPending()) {
                $this->addFlash('error', 'Encore une étape avant de jouer : crée ta clé d’accès, sans elle tu ne pourrais plus te connecter.');

                return $this->redirectToRoute('invitation_show', ['code' => $invitation->getCode()]);
            }
        }
        // Remembered like a sign-in with the password (remember_me in security.yaml): the session alone
        // would not outlive the app being closed, nor the server's clean-up of idle sessions.
        $security->login($user, 'form_login', 'main', [(new RememberMeBadge())->enable()]);

        return $this->redirectToRoute('app_home');
    }

    private function callbackUrl(): string
    {
        return $this->generateUrl('sso_callback', [], UrlGeneratorInterface::ABSOLUTE_URL);
    }
}
