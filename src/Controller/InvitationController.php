<?php

namespace App\Controller;

use App\Entity\Invitation;
use App\Entity\User;
use App\Form\GuestType;
use App\Invitation\Invitations;
use App\Repository\InvitationRepository;
use App\Sso\PocketId;
use App\Sso\PocketIdAccount;
use App\Sso\PocketIdException;
use App\Sso\SsoClient;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\Form\FormError;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * Inviting friends (a player's links, Invitations) and joining with a link: the friend picks a pseudo and
 * a face, the app makes their account at Pocket ID and here, then they add their passkey there: only then
 * have they joined, and are shown how to install the app and sign in. Until then the link takes them back
 * to that step, whatever the browser (see Invitations).
 */
final class InvitationController extends AbstractController
{
    /** The invitation this browser is joining with: its next steps (passkey, app) are shown to it only. */
    private const GUEST_KEY = 'invitation_guest';

    public function __construct(
        private readonly InvitationRepository $invitations,
        private readonly Invitations $rules,
        private readonly PocketId $pocketId,
    ) {
    }

    #[Route('/amis/inviter', name: 'invitations_index', methods: ['GET'])]
    public function index(#[CurrentUser] User $user): Response
    {
        return $this->render('invitation/index.html.twig', [
            'invitations' => $this->invitations->of($user),
            'left' => $this->rules->left($user),
            'quota' => Invitation::QUOTA,
            'days' => Invitation::DAYS,
        ]);
    }

    #[Route('/amis/inviter', name: 'invitations_create', methods: ['POST'])]
    public function create(#[CurrentUser] User $user, Request $request): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('invitations', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        if (0 === $this->rules->left($user)) {
            $this->addFlash('error', \sprintf('Tu as déjà %d liens en attente : attends qu’ils servent, ou annules-en un.', Invitation::QUOTA));

            return $this->redirectToRoute('invitations_index');
        }
        $invitation = $this->rules->create($user, $request->request->getString('note'));
        $this->addFlash('success', 'Lien créé : partage-le à ton ami.');

        return $this->redirect($this->generateUrl('invitations_index').'#invitation-'.$invitation->getId());
    }

    #[Route('/amis/inviter/{id}/annuler', name: 'invitations_revoke', requirements: ['id' => '\d+'], methods: ['POST'])]
    public function revoke(#[CurrentUser] User $user, Invitation $invitation, Request $request, EntityManagerInterface $em): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('invitations', $request->request->getString('_token')) || $invitation->getInviter() !== $user) {
            throw $this->createAccessDeniedException();
        }
        if ($invitation->isOpen()) {
            $invitation->revoke();
            $em->flush();
            // Their sign-up without a passkey goes with it (at the latest with Invitations::sweep).
            if ($invitation->isPending()) {
                $this->rules->abandon($invitation);
            }
            $invitation->isUsed()
                ? $this->addFlash('success', \sprintf('%s a déjà sa clé d’accès : c’est un joueur, le lien a servi.', $invitation->getGuest()?->getUsername()))
                : $this->addFlash('success', 'Lien annulé : il ne marche plus.');
        }

        return $this->redirectToRoute('invitations_index');
    }

    /** The page of a link, open to all: the friend's welcome, then their next steps. */
    #[Route('/invitation/{code}', name: 'invitation_show', methods: ['GET', 'POST'])]
    public function show(string $code, Request $request, SsoClient $sso): Response
    {
        $invitation = $this->invitations->byCode($code);
        if (!$invitation) {
            return $this->render('invitation/show.html.twig', ['state' => 'unknown', 'invitation' => null], new Response(status: 404));
        }
        $session = $request->getSession();
        if ($invitation->isPending() && !$this->getUser()) {
            $account = $this->rules->settle($invitation);
            if (PocketIdAccount::Missing === $account) {
                // Deleted at Pocket ID meanwhile: back to the form.
                $this->rules->abandon($invitation);
            } elseif ($invitation->isPending() && $invitation->isOpen()) {
                // Not finished: it goes on in this browser, be it another one (the link opened in a
                // messaging app, where no passkey can be made, then in the phone's browser).
                $session->set(self::GUEST_KEY, $invitation->getId());

                return $request->isMethod('POST')
                    ? $this->redirectToRoute('invitation_show', ['code' => $code], Response::HTTP_SEE_OTHER)
                    : $this->render('invitation/show.html.twig', [
                        'state' => 'joined',
                        'invitation' => $invitation,
                        'guest' => $invitation->getGuest(),
                        'passkey' => null === $account ? null : false,
                    ]);
            }
        }
        if ($invitation->isUsed() && $session->get(self::GUEST_KEY) === $invitation->getId() && $invitation->getGuest()) {
            return $this->render('invitation/show.html.twig', [
                'state' => 'joined',
                'invitation' => $invitation,
                'guest' => $invitation->getGuest(),
                'passkey' => true,
            ]);
        }
        if (!$invitation->isOpen()) {
            return $this->render('invitation/show.html.twig', [
                'state' => $invitation->isUsed() ? 'used' : 'closed',
                'invitation' => $invitation,
            ], new Response(status: 410));
        }
        if ($this->getUser()) {
            return $this->render('invitation/show.html.twig', ['state' => 'signed_in', 'invitation' => $invitation]);
        }

        $guest = (new User())
            ->setAvatarColor(User::AVATAR_COLORS[array_rand(User::AVATAR_COLORS)])
            ->setAvatarPiece(User::AVATAR_PIECES[array_rand(User::AVATAR_PIECES)]);
        $form = $this->createForm(GuestType::class, $guest);
        if ($request->isMethod('POST') && \is_string($email = $request->request->all('guest')['email'] ?? null)) {
            $this->rules->freeAddress($email);
        }
        $form->handleRequest($request);
        if ($form->isSubmitted() && $this->rules->isAdmin($guest)) {
            $form->get('username')->addError(new FormError('Ce pseudo est déjà pris.'));
        }
        if ($form->isSubmitted() && $form->isValid()) {
            try {
                $this->rules->start($invitation, $guest);
                $session->set(self::GUEST_KEY, $invitation->getId());

                return $this->redirectToRoute('invitation_show', ['code' => $code], Response::HTTP_SEE_OTHER);
            } catch (PocketIdException $e) {
                if ('email' === $e->property) {
                    $form->get('email')->addError(new FormError(\sprintf('Cette adresse a déjà un compte %s : prends-en une autre, ou préviens %s.', $sso->name(), $invitation->getInviter()->getUsername())));
                } else {
                    $form->addError(new FormError($e->getMessage()));
                }
            }
        }

        return $this->render('invitation/show.html.twig', [
            'state' => 'open',
            'invitation' => $invitation,
            'form' => $form,
            'ready' => $this->pocketId->isEnabled(),
        ], new Response(status: $form->isSubmitted() ? 422 : 200));
    }

    /** For the browser that joined: a one-time link to its account at Pocket ID, to add its passkey. */
    #[Route('/invitation/{code}/cle', name: 'invitation_passkey', methods: ['GET'])]
    public function passkey(string $code, Request $request): RedirectResponse
    {
        $invitation = $this->joining($code, $request);
        // A link into the account, only as long as no one can sign in with it: never once it has its passkey.
        if (PocketIdAccount::NoPasskey !== $this->rules->settle($invitation)) {
            if (!$invitation->isUsed()) {
                $this->addFlash('error', 'Pocket ID ne répond pas, réessaie dans un instant.');
            }

            return $this->redirectToRoute('invitation_show', ['code' => $code]);
        }
        try {
            return $this->redirect($this->pocketId->loginLink((string) $invitation->getGuest()?->getSsoSubject()));
        } catch (PocketIdException $e) {
            $this->addFlash('error', $e->getMessage());

            return $this->redirectToRoute('invitation_show', ['code' => $code]);
        }
    }

    /**
     * For the browser that joined, while Pocket ID's page is open: whether the passkey is there yet (null
     * when Pocket ID does not answer), in which case they have joined. Pocket ID cannot send the friend back by itself, so the invitation's
     * page asks, and closes Pocket ID's window once it is (see passkey_controller).
     */
    #[Route('/invitation/{code}/cle/etat', name: 'invitation_passkey_status', methods: ['GET'])]
    public function passkeyStatus(string $code, Request $request): JsonResponse
    {
        $account = $this->rules->settle($this->joining($code, $request));

        return new JsonResponse(['passkey' => null === $account ? null : PocketIdAccount::Ready === $account]);
    }

    /** The friend starts over (a wrong address, a passkey that will not come): back to the form. */
    #[Route('/invitation/{code}/recommencer', name: 'invitation_restart', methods: ['POST'])]
    public function restart(string $code, Request $request): RedirectResponse
    {
        $invitation = $this->joining($code, $request);
        if (!$this->isCsrfTokenValid('invitation_restart', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        if ($invitation->isPending() && !$this->rules->abandon($invitation) && !$invitation->isUsed()) {
            $this->addFlash('error', 'Pocket ID ne répond pas, réessaie dans un instant.');
        }

        return $this->redirectToRoute('invitation_show', ['code' => $code], Response::HTTP_SEE_OTHER);
    }

    /** The invitation this browser is joining with, by its code: no one else's steps are shown to it. */
    private function joining(string $code, Request $request): Invitation
    {
        $invitation = $this->invitations->byCode($code);
        if (!$invitation?->getGuest() || $request->getSession()->get(self::GUEST_KEY) !== $invitation->getId()) {
            throw $this->createNotFoundException();
        }

        return $invitation;
    }
}
