<?php

namespace App\Repository;

use App\Entity\SentNotification;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<SentNotification> */
class SentNotificationRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, SentNotification::class);
    }

    public function wasSent(User $player, string $key): bool
    {
        return null !== $this->findOneBy(['player' => $player, 'noticeKey' => $key]);
    }

    public function remember(User $player, string $key): void
    {
        $this->getEntityManager()->persist(new SentNotification($player, $key));
        $this->getEntityManager()->flush();
    }

    /** Old keys are of no use: a game does not wait two months on the same position. */
    public function forgetBefore(\DateTimeImmutable $date): int
    {
        return $this->createQueryBuilder('s')->delete()->where('s.sentAt < :date')->setParameter('date', $date)->getQuery()->execute();
    }
}
