<?php

namespace App\Invitation;

use App\Entity\Invitation;
use App\Entity\User;
use App\Repository\FriendshipRepository;
use App\Repository\InvitationRepository;
use App\Security\PlayerRemover;
use App\Sso\PocketId;
use App\Sso\PocketIdAccount;
use App\Sso\PocketIdException;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Who may invite, and how a friend joins: each player has Invitation::QUOTA links waiting at most (the
 * admins, ADMIN_USERNAMES, none), and a newcomer is everyone's friend at once.
 *
 * An account without a passkey is useless: no one can sign in with it. So the friend's player and their
 * account at Pocket ID are made on the form, but count only once the passkey is there (settle); until then
 * the same link goes on with it, and what is left behind is deleted, here and there (abandon, sweep).
 */
class Invitations
{
    /** @var list<string> */
    private readonly array $admins;

    public function __construct(
        private readonly InvitationRepository $invitations,
        private readonly FriendshipRepository $friendships,
        private readonly EntityManagerInterface $em,
        private readonly PocketId $pocketId,
        private readonly PlayerRemover $remover,
        #[Autowire('%env(ADMIN_USERNAMES)%')]
        string $admins,
    ) {
        $this->admins = array_values(array_filter(array_map(static fn (string $name) => mb_strtolower(trim($name)), explode(',', $admins))));
    }

    public function isAdmin(User $user): bool
    {
        return \in_array(mb_strtolower($user->getUsername()), $this->admins, true);
    }

    /** How many more links the player may make now; null: no limit. */
    public function left(User $user): ?int
    {
        return $this->isAdmin($user) ? null : max(0, Invitation::QUOTA - $this->invitations->countOpen($user));
    }

    public function create(User $inviter, ?string $note): Invitation
    {
        if (0 === $this->left($inviter)) {
            throw new \LogicException('No invitation left.');
        }
        $invitation = new Invitation($inviter, $note);
        $this->em->persist($invitation);
        $this->em->flush();

        return $invitation;
    }

    /**
     * The friend's player and their account at Pocket ID, waiting for the passkey.
     *
     * @throws PocketIdException
     */
    public function start(Invitation $invitation, User $guest): void
    {
        $subject = $this->pocketId->createUser($guest->getUsername(), $guest->getEmail());
        try {
            // No password of its own: the form never accepts an empty one, so only the provider signs it in.
            $guest->linkSso($subject)->setPassword('');
            $invitation->reserveFor($guest);
            $this->em->persist($guest);
            $this->em->flush();
        } catch (\Throwable $e) {
            // No player here (the pseudo taken meanwhile…): no account left there for nothing.
            try {
                $this->pocketId->deleteUser($subject);
            } catch (PocketIdException) {
            }
            throw $e;
        }
    }

    /**
     * Looks whether the friend has their passkey; if so, they have joined: the link is used, and they are
     * everyone's friend. Null when Pocket ID does not tell.
     */
    public function settle(Invitation $invitation): ?PocketIdAccount
    {
        if ($invitation->isUsed()) {
            return PocketIdAccount::Ready;
        }
        $guest = $invitation->getGuest() ?? throw new \LogicException('No one is joining with this invitation.');
        $account = $this->pocketId->account((string) $guest->getSsoSubject());
        // The page asks every two seconds: only the first to see the passkey makes the friendships.
        if (PocketIdAccount::Ready === $account && $this->invitations->markUsed($invitation)) {
            $this->friendships->befriendEveryone($guest);
            $this->em->flush();
        }

        return $account;
    }

    /**
     * Undoes a sign-up without a passkey, here and at Pocket ID: the link is as new. False when there is
     * nothing to undo (the passkey is there after all: they have joined) or Pocket ID does not answer.
     */
    public function abandon(Invitation $invitation): bool
    {
        $account = $this->settle($invitation);
        if (null === $account || PocketIdAccount::Ready === $account) {
            return false;
        }
        $guest = $invitation->getGuest();
        if (PocketIdAccount::NoPasskey === $account) {
            try {
                $this->pocketId->deleteUser((string) $guest->getSsoSubject());
            } catch (PocketIdException) {
                return false;
            }
        }
        $invitation->release();
        $this->em->flush();
        $this->remover->remove($guest);

        return true;
    }

    /** A friend given a new link signs up again with the same address: their unfinished sign-up makes way. */
    public function freeAddress(string $email): void
    {
        $email = mb_strtolower(trim($email));
        foreach ($this->invitations->pending() as $invitation) {
            if ($invitation->getGuest()?->getEmail() === $email) {
                $this->abandon($invitation);
            }
        }
    }

    /** The sign-ups left without a passkey: finished if it is there after all, deleted once their link is over. */
    public function sweep(): void
    {
        foreach ($this->invitations->pending() as $invitation) {
            $invitation->isOpen() ? $this->settle($invitation) : $this->abandon($invitation);
        }
    }
}
