<?php

namespace App\Invitation;

use App\Entity\Invitation;
use App\Entity\User;
use App\Repository\FriendshipRepository;
use App\Repository\InvitationRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Who may invite, and how a friend joins: each player has Invitation::QUOTA links waiting at most (the
 * admins, ADMIN_USERNAMES, none), and a newcomer is everyone's friend at once.
 */
class Invitations
{
    /** @var list<string> */
    private readonly array $admins;

    public function __construct(
        private readonly InvitationRepository $invitations,
        private readonly FriendshipRepository $friendships,
        private readonly EntityManagerInterface $em,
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

    /** The friend's player, made from the invitation with the account they will sign in with ($subject). */
    public function welcome(Invitation $invitation, User $guest, string $subject): void
    {
        // No password of its own: the form never accepts an empty one, so only the provider signs it in.
        $guest->linkSso($subject)->setPassword('');
        $this->em->persist($guest);
        $invitation->useFor($guest);
        $this->em->flush();
        $this->friendships->befriendEveryone($guest);
        $this->em->flush();
    }
}
