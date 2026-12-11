<?php

namespace App\Repository;

use App\Entity\LessonProgress;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<LessonProgress> */
class LessonProgressRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, LessonProgress::class);
    }

    /** @return array<string, LessonProgress> slug => progress */
    public function bySlug(User $player): array
    {
        $progress = [];
        foreach ($this->findBy(['player' => $player]) as $row) {
            $progress[$row->getSlug()] = $row;
        }

        return $progress;
    }

    public function findOrCreate(User $player, string $slug): LessonProgress
    {
        $progress = $this->findOneBy(['player' => $player, 'slug' => $slug]);
        if (null === $progress) {
            $progress = new LessonProgress($player, $slug);
            $this->getEntityManager()->persist($progress);
        }

        return $progress;
    }

    public function countCompleted(User $player, string $prefix): int
    {
        return (int) $this->createQueryBuilder('l')->select('COUNT(l.id)')
            ->where('l.player = :player')->andWhere('l.completedAt IS NOT NULL')->andWhere('l.slug LIKE :prefix')
            ->setParameter('player', $player)->setParameter('prefix', $prefix.'%')
            ->getQuery()->getSingleScalarResult();
    }
}
