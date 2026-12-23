<?php

namespace App\Repository;

use App\Entity\PositionChallenge;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<PositionChallenge> */
class PositionChallengeRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PositionChallenge::class);
    }

    /** @return list<PositionChallenge> the friends' positions the player has not tried yet, the oldest first */
    public function waitingFor(User $player, int $limit = 5): array
    {
        return $this->findBy(['receiver' => $player, 'answeredAt' => null], ['createdAt' => 'ASC'], $limit);
    }

    /** @return list<PositionChallenge> what the friends did lately with the positions the player sent them */
    public function answeredFor(User $player, int $limit = 3): array
    {
        return $this->createQueryBuilder('c')
            ->where('c.sender = :player')->andWhere('c.answeredAt >= :since')
            ->setParameter('player', $player)->setParameter('since', new \DateTimeImmutable('-7 days'))
            ->orderBy('c.answeredAt', 'DESC')->setMaxResults($limit)
            ->getQuery()->getResult();
    }
}
