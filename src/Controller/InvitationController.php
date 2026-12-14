<?php

namespace App\Controller;

use App\Entity\Invitation;
use App\Entity\User;
use App\Form\GuestType;
use App\Invitation\Invitations;
use App\Repository\InvitationRepository;
use App\Sso\PocketId;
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
 * a face, the app makes their account at Pocket ID and here, then they add their passkey there and
 * install the app.
 */
final class InvitationController extends AbstractController
{
    /** The invitation this browser joined with: its next steps (passkey, app) are shown to it only. */
    private const GUEST_KEY = 'invitation_guest';

    public function __construct(private readonly InvitationRepository $invitations, private readonly PocketId $pocketId)
    {
    }

    #[Route('/amis/inviter', name: 'invitations_index', methods: ['GET'])]
    public function index(#[CurrentUser] User $user, Invitations $rules): Response
    {
        return $this->render('invitation/index.html.twig', [
            'invitations' => $this->invitations->of($user),
            'left' => $rules->left($user),
            'quota' => Invitation::QUOTA,
            'days' => Invitation::DAYS,
        ]);
    }

    #[Route('/amis/inviter', name: 'invitations_create', methods: ['POST'])]
    public function create(#[CurrentUser] User $user, Request $request, Invitations $rules): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('invitations', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        if (0 === $rules->left($user)) {
            $this->addFlash('error', \sprintf('Tu as déjà %d liens en attente : attends qu’ils servent, ou annules-en un.', Invitation::QUOTA));

            return $this->redirectToRoute('invitations_index');
        }
        $invitation = $rules->create($user, $request->request->getString('note'));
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
            $this->addFlash('success', 'Lien annulé : il ne marche plus.');
        }

        return $this->redirectToRoute('invitations_index');
    }

    /** The page of a link, open to all: the friend's welcome, then their next steps. */
    #[Route('/invitation/{code}', name: 'invitation_show', methods: ['GET', 'POST'])]
    public function show(string $code, Request $request, Invitations $rules, SsoClient $sso): Response
    {
        $invitation = $this->invitations->byCode($code);
        if (!$invitation) {
            return $this->render('invitation/show.html.twig', ['state' => 'unknown', 'invitation' => null], new Response(status: 404));
        }
        $session = $request->getSession();
        if ($invitation->isUsed() && $session->get(self::GUEST_KEY) === $invitation->getId() && $invitation->getGuest()) {
            $guest = $invitation->getGuest();

            return $this->render('invitation/show.html.twig', [
                'state' => 'joined',
                'invitation' => $invitation,
                'guest' => $guest,
                'passkey' => $this->pocketId->hasPasskey((string) $guest->getSsoSubject()),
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
        $form->handleRequest($request);
        if ($form->isSubmitted() && $form->isValid()) {
            try {
                $subject = $this->pocketId->createUser($guest->getUsername(), $guest->getEmail());
                $rules->welcome($invitation, $guest, $subject);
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
        $guest = $this->joined($code, $request);
        try {
            return $this->redirect($this->pocketId->loginLink((string) $guest->getSsoSubject()));
        } catch (PocketIdException $e) {
            $this->addFlash('error', $e->getMessage());

            return $this->redirectToRoute('invitation_show', ['code' => $code]);
        }
    }

    /**
     * For the browser that joined, while Pocket ID's page is open: whether the passkey is there yet (null
     * when Pocket ID does not answer). Pocket ID cannot send the friend back by itself, so the invitation's
     * page asks, and closes Pocket ID's window once it is (see passkey_controller).
     */
    #[Route('/invitation/{code}/cle/etat', name: 'invitation_passkey_status', methods: ['GET'])]
    public function passkeyStatus(string $code, Request $request): JsonResponse
    {
        $guest = $this->joined($code, $request);

        return new JsonResponse(['passkey' => $this->pocketId->hasPasskey((string) $guest->getSsoSubject())]);
    }

    /** The player this browser joined with, by the link's code: no one else's steps are shown to it. */
    private function joined(string $code, Request $request): User
    {
        $invitation = $this->invitations->byCode($code);
        $guest = $invitation?->getGuest();
        if (!$invitation || !$guest || $request->getSession()->get(self::GUEST_KEY) !== $invitation->getId()) {
            throw $this->createNotFoundException();
        }

        return $guest;
    }
}
