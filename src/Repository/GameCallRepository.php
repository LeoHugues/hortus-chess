<?php

namespace App\Repository;

use App\Entity\GameCall;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\QueryBuilder;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<GameCall> */
class GameCallRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, GameCall::class);
    }

    /**
     * The calls that still wait for someone, the latest first.
     *
     * @param list<User> $players
     *
     * @return list<GameCall>
     */
    public function openOf(array $players): array
    {
        return [] === $players ? [] : $this->stillOpen($this->createQueryBuilder('c')->addSelect('p')->join('c.player', 'p'))
            ->andWhere('c.player IN (:players)')->setParameter('players', $players)
            ->orderBy('c.createdAt', 'DESC')->addOrderBy('c.id', 'DESC')
            ->getQuery()->getResult();
    }

    /** Whether the player called since that moment. */
    public function calledSince(User $player, \DateTimeImmutable $since): bool
    {
        return 0 < (int) $this->createQueryBuilder('c')->select('COUNT(c.id)')
            ->where('c.player = :player')->andWhere('c.createdAt > :since')
            ->setParameter('player', $player)->setParameter('since', $since, Types::DATETIME_IMMUTABLE)
            ->getQuery()->getSingleScalarResult();
    }

    /**
     * Closes the call for this friend, or for no one (withdrawn). In one query: of two friends who tap at the same
     * moment, one only gets it.
     *
     * @return bool false when it was already over
     */
    public function close(GameCall $call, ?User $taker = null): bool
    {
        $query = $this->stillOpen($this->createQueryBuilder('c')->update()->set('c.closedAt', ':now'))
            ->andWhere('c.id = :id')->setParameter('id', $call->getId());
        if (null !== $taker) {
            $query->set('c.takenBy', ':taker')->setParameter('taker', $taker);
        }
        $closed = 1 === $query->getQuery()->execute();
        $this->getEntityManager()->refresh($call);

        return $closed;
    }

    /** The game could not begin: the call waits again, for what time it has left. */
    public function reopen(GameCall $call): void
    {
        $this->createQueryBuilder('c')->update()->set('c.closedAt', 'NULL')->set('c.takenBy', 'NULL')
            ->where('c.id = :id')->setParameter('id', $call->getId())->getQuery()->execute();
        $this->getEntityManager()->refresh($call);
    }

    /** @return list<GameCall> those nobody took in time, not tidied up yet */
    public function expired(): array
    {
        return $this->createQueryBuilder('c')
            ->where('c.closedAt IS NULL')->andWhere('c.expiresAt <= :now')
            ->setParameter('now', new \DateTimeImmutable(), Types::DATETIME_IMMUTABLE)
            ->getQuery()->getResult();
    }

    public function markExpired(GameCall $call): void
    {
        $this->createQueryBuilder('c')->update()->set('c.closedAt', 'c.expiresAt')
            ->where('c.id = :id')->andWhere('c.closedAt IS NULL')->setParameter('id', $call->getId())->getQuery()->execute();
        $this->getEntityManager()->refresh($call);
    }

    /** A call over is of no use: the game it began is in the player's games. */
    public function forgetBefore(\DateTimeImmutable $date): void
    {
        $this->createQueryBuilder('c')->delete()->where('c.createdAt < :date')
            ->setParameter('date', $date, Types::DATETIME_IMMUTABLE)->getQuery()->execute();
    }

    private function stillOpen(QueryBuilder $query): QueryBuilder
    {
        return $query->andWhere('c.closedAt IS NULL')->andWhere('c.expiresAt > :now')
            ->setParameter('now', new \DateTimeImmutable(), Types::DATETIME_IMMUTABLE);
    }
}
