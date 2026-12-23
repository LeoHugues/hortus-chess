<?php

namespace App\Repository;

use App\Entity\TrainingSession;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<TrainingSession> */
class TrainingSessionRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, TrainingSession::class);
    }

    /** The session under way, begun today: one left since yesterday is not taken up again, its choice has aged. */
    public function underWay(User $player): ?TrainingSession
    {
        $last = $this->findOneBy(['player' => $player], ['startedAt' => 'DESC', 'id' => 'DESC']);

        return null !== $last && null === $last->getFinishedAt() && $last->getStartedAt() >= new \DateTimeImmutable('today') ? $last : null;
    }

    /** The last one finished today, if any. */
    public function finishedToday(User $player): ?TrainingSession
    {
        return $this->createQueryBuilder('s')
            ->where('s.player = :player')->andWhere('s.finishedAt >= :today')
            ->setParameter('player', $player)->setParameter('today', new \DateTimeImmutable('today'))
            ->orderBy('s.finishedAt', 'DESC')->setMaxResults(1)
            ->getQuery()->getOneOrNullResult();
    }
}
