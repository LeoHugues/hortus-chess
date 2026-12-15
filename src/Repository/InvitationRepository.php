<?php

namespace App\Repository;

use App\Entity\Invitation;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<Invitation> */
class InvitationRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Invitation::class);
    }

    public function byCode(string $code): ?Invitation
    {
        return preg_match('/^[a-z0-9]{12}$/', $code) ? $this->findOneBy(['code' => $code]) : null;
    }

    /** @return list<Invitation> the player's links, the latest first (those of the last month, and any still open) */
    public function of(User $inviter): array
    {
        return $this->createQueryBuilder('i')
            ->leftJoin('i.guest', 'g')->addSelect('g')
            ->where('i.inviter = :inviter')->andWhere('i.createdAt >= :since')
            ->setParameter('inviter', $inviter)->setParameter('since', new \DateTimeImmutable('-30 days'))
            ->orderBy('i.createdAt', 'DESC')
            ->getQuery()->getResult();
    }

    /** How many of the player's links still wait for a friend: what the quota counts. */
    public function countOpen(User $inviter): int
    {
        return (int) $this->createQueryBuilder('i')->select('COUNT(i.id)')
            ->where('i.inviter = :inviter')->andWhere('i.usedAt IS NULL')->andWhere('i.revokedAt IS NULL')->andWhere('i.expiresAt > :now')
            ->setParameter('inviter', $inviter)->setParameter('now', new \DateTimeImmutable())
            ->getQuery()->getSingleScalarResult();
    }

    /** @return list<Invitation> those whose friend has no passkey yet (Invitation::isPending) */
    public function pending(?User $inviter = null): array
    {
        $query = $this->createQueryBuilder('i')->where('i.guest IS NOT NULL')->andWhere('i.usedAt IS NULL');
        if ($inviter) {
            $query->andWhere('i.inviter = :inviter')->setParameter('inviter', $inviter);
        }

        return $query->getQuery()->getResult();
    }

    /** Marks it used, once: whether it was this call that did. */
    public function markUsed(Invitation $invitation): bool
    {
        $marked = $this->createQueryBuilder('i')->update()->set('i.usedAt', ':now')
            ->where('i = :invitation')->andWhere('i.usedAt IS NULL')
            ->setParameter('now', new \DateTimeImmutable(), Types::DATETIME_IMMUTABLE)->setParameter('invitation', $invitation)
            ->getQuery()->execute();
        $this->getEntityManager()->refresh($invitation);

        return 1 === $marked;
    }

    /** The invitation a player joined with, if any. */
    public function ofGuest(User $guest): ?Invitation
    {
        return $this->findOneBy(['guest' => $guest]);
    }
}
