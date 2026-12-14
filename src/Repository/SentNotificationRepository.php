<?php

namespace App\Repository;

use App\Entity\SentNotification;
use App\Entity\User;
use App\Notification\Notice;
use Doctrine\DBAL\Types\Types;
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

    /** The key, and with a notice, what it said: then it shows in the player's inbox. */
    public function remember(User $player, string $key, ?Notice $notice = null): void
    {
        $this->getEntityManager()->persist(new SentNotification($player, $key, $notice));
        $this->getEntityManager()->flush();
    }

    /**
     * The player's inbox: the notices with words, the latest first.
     *
     * @return list<SentNotification>
     */
    public function inbox(User $player, int $limit = 40): array
    {
        return $this->createQueryBuilder('s')
            ->where('s.player = :player')->andWhere('s.title IS NOT NULL')
            ->setParameter('player', $player)
            ->orderBy('s.sentAt', 'DESC')->addOrderBy('s.id', 'DESC')
            ->setMaxResults($limit)
            ->getQuery()->getResult();
    }

    /** The notices not seen yet; those of a kind given apart (the friend requests, counted while they wait) left out. */
    public function countUnread(User $player, ?string $except = null): int
    {
        $query = $this->createQueryBuilder('s')
            ->select('COUNT(s.id)')
            ->where('s.player = :player')->andWhere('s.title IS NOT NULL')->andWhere('s.readAt IS NULL')
            ->setParameter('player', $player);
        if (null !== $except) {
            $query->andWhere('s.kind IS NULL OR s.kind != :except')->setParameter('except', $except);
        }

        return (int) $query->getQuery()->getSingleScalarResult();
    }

    /** The inbox seen: nothing new any more. */
    public function markAllRead(User $player): void
    {
        $this->createQueryBuilder('s')->update()
            ->set('s.readAt', ':now')
            ->where('s.player = :player')->andWhere('s.readAt IS NULL')
            ->setParameter('now', new \DateTimeImmutable(), Types::DATETIME_IMMUTABLE)->setParameter('player', $player)
            ->getQuery()->execute();
    }

    /** Old keys are of no use: a game does not wait two months on the same position. */
    public function forgetBefore(\DateTimeImmutable $date): int
    {
        return $this->createQueryBuilder('s')->delete()->where('s.sentAt < :date')->setParameter('date', $date)->getQuery()->execute();
    }
}
