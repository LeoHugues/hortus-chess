<?php

namespace App\Repository;

use App\Entity\Friendship;
use App\Entity\User;
use App\Enum\FriendshipStatus;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<Friendship> */
class FriendshipRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Friendship::class);
    }

    /** @return list<User> */
    public function friendsOf(User $user): array
    {
        $friendships = $this->createQueryBuilder('f')
            ->addSelect('r', 'a')->join('f.requester', 'r')->join('f.addressee', 'a')
            ->where('f.requester = :user OR f.addressee = :user')->andWhere('f.status = :accepted')
            ->setParameter('user', $user)->setParameter('accepted', FriendshipStatus::Accepted)
            ->getQuery()->getResult();
        $friends = array_map(static fn (Friendship $f) => $f->other($user), $friendships);
        usort($friends, static fn (User $a, User $b) => strcasecmp($a->getUsername(), $b->getUsername()));

        return $friends;
    }

    /** @return list<Friendship> requests the user received and has not answered */
    public function incoming(User $user): array
    {
        return $this->findBy(['addressee' => $user, 'status' => FriendshipStatus::Pending], ['createdAt' => 'DESC']);
    }

    /** @return list<Friendship> requests the user sent, still unanswered */
    public function outgoing(User $user): array
    {
        return $this->findBy(['requester' => $user, 'status' => FriendshipStatus::Pending], ['createdAt' => 'DESC']);
    }

    public function between(User $one, User $other): ?Friendship
    {
        return $this->createQueryBuilder('f')
            ->where('(f.requester = :one AND f.addressee = :other) OR (f.requester = :other AND f.addressee = :one)')
            ->setParameter('one', $one)->setParameter('other', $other)
            ->getQuery()->getOneOrNullResult();
    }

    public function areFriends(User $one, User $other): bool
    {
        return $this->between($one, $other)?->isAccepted() ?? false;
    }
}
