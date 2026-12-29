<?php

namespace App\Repository;

use App\Entity\Game;
use App\Entity\Mistake;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\ORM\QueryBuilder;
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

    /**
     * Those that can be served now (their rest is over): the ones already found once first, not to lose them, then
     * the most costly.
     *
     * @return list<Mistake>
     */
    public function findDue(User $player, int $limit = 10): array
    {
        return $this->due($player)->addSelect('g')->join('m.game', 'g')
            ->orderBy('m.streak', 'DESC')->addOrderBy('m.lastTriedAt', 'ASC')->addOrderBy('m.loss', 'DESC')
            ->setMaxResults($limit)->getQuery()->getResult();
    }

    public function countDue(User $player): int
    {
        return (int) $this->due($player)->select('COUNT(m.id)')->getQuery()->getSingleScalarResult();
    }

    /**
     * The ideas missed most often in the games, among the mistakes still to learn.
     *
     * @return array<string, int> theme => mistakes, the most frequent first
     */
    public function motifs(User $player): array
    {
        $rows = $this->createQueryBuilder('m')->select('m.motif AS motif, COUNT(m.id) AS nb')
            ->where('m.player = :player')->andWhere('m.streak < :mastered')->andWhere('m.motif IS NOT NULL')
            ->setParameter('player', $player)->setParameter('mastered', Mistake::MASTERED_AFTER)
            ->groupBy('m.motif')->orderBy('nb', 'DESC')->addOrderBy('m.motif', 'ASC')
            ->getQuery()->getArrayResult();

        return array_map('intval', array_column($rows, 'nb', 'motif'));
    }

    /**
     * What the player's mistakes had to teach over the month before a game, that game left out: a lesson that comes back
     * is a habit (assets/chess/domain/coach/Journey.ts).
     *
     * @return array<string, int> lesson => mistakes
     */
    public function lessonsBefore(Game $game): array
    {
        $rows = $this->createQueryBuilder('m')->select('m.lesson AS lesson, COUNT(m.id) AS nb')->join('m.game', 'g')
            ->where('m.player = :player')->andWhere('m.lesson IS NOT NULL')->andWhere('g.id <> :game')
            ->andWhere('g.playedAt BETWEEN :from AND :to')
            ->setParameter('player', $game->getPlayer())->setParameter('game', $game->getId())
            ->setParameter('from', $game->getPlayedAt()->modify('-30 days'))->setParameter('to', $game->getPlayedAt())
            ->groupBy('m.lesson')->getQuery()->getArrayResult();

        return array_map('intval', array_column($rows, 'nb', 'lesson'));
    }

    private function due(User $player): QueryBuilder
    {
        return $this->createQueryBuilder('m')
            ->where('m.player = :player')->andWhere('m.streak < :mastered')->andWhere('m.dueAt IS NULL OR m.dueAt <= :now')
            ->setParameter('player', $player)->setParameter('mastered', Mistake::MASTERED_AFTER)->setParameter('now', new \DateTimeImmutable());
    }

    public function countPending(User $player): int
    {
        return (int) $this->createQueryBuilder('m')->select('COUNT(m.id)')
            ->where('m.player = :player')->andWhere('m.streak < :mastered')
            ->setParameter('player', $player)->setParameter('mastered', Mistake::MASTERED_AFTER)
            ->getQuery()->getSingleScalarResult();
    }

    /** @return array<int, Mistake> the mistakes of a game, by ply */
    public function ofGame(Game $game): array
    {
        $byPly = [];
        foreach ($this->findBy(['game' => $game]) as $mistake) {
            $byPly[$mistake->getPly()] = $mistake;
        }

        return $byPly;
    }
}
