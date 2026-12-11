<?php

namespace App\Repository;

use App\Entity\Game;
use App\Entity\Mistake;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<Mistake> */
class MistakeRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Mistake::class);
    }

    /**
     * The mistakes still to learn: the least tried first, then the most costly.
     *
     * @return list<Mistake>
     */
    public function findPending(User $player, int $limit = 50): array
    {
        return $this->createQueryBuilder('m')
            ->addSelect('g')->join('m.game', 'g')
            ->where('m.player = :player')->andWhere('m.streak < :mastered')
            ->setParameter('player', $player)->setParameter('mastered', Mistake::MASTERED_AFTER)
            ->orderBy('m.lastTriedAt', 'ASC')->addOrderBy('m.loss', 'DESC')
            ->setMaxResults($limit)->getQuery()->getResult();
    }

    public function countPending(User $player): int
    {
        return (int) $this->createQueryBuilder('m')->select('COUNT(m.id)')
            ->where('m.player = :player')->andWhere('m.streak < :mastered')
            ->setParameter('player', $player)->setParameter('mastered', Mistake::MASTERED_AFTER)
            ->getQuery()->getSingleScalarResult();
    }

    public function removeForGame(Game $game): void
    {
        $this->createQueryBuilder('m')->delete()->where('m.game = :game')->setParameter('game', $game)->getQuery()->execute();
    }
}
