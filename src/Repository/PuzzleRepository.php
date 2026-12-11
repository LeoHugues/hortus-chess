<?php

namespace App\Repository;

use App\Entity\Puzzle;
use App\Entity\PuzzleAttempt;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<Puzzle> */
class PuzzleRepository extends ServiceEntityRepository
{
    /** The rating windows tried in turn around the wanted rating, from the closest to any. */
    private const WINDOWS = [40, 80, 160, 320, 640, 10000];

    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Puzzle::class);
    }

    /**
     * A puzzle close to the rating, that the player has never tried, of the theme if one is given.
     * The window around the rating widens until one is found.
     *
     * @param list<string> $excludedIds puzzles not to serve (those of the current session)
     */
    public function findFresh(User $player, int $rating, ?string $theme = null, array $excludedIds = [], int $minPopularity = 50): ?Puzzle
    {
        foreach (self::WINDOWS as $window) {
            $qb = $this->createQueryBuilder('p')
                ->where('p.rating BETWEEN :low AND :high')
                ->andWhere('p.popularity >= :popularity')
                ->andWhere(\sprintf('NOT EXISTS (SELECT 1 FROM %s a WHERE a.puzzle = p AND a.player = :player)', PuzzleAttempt::class))
                ->setParameter('low', $rating - $window)
                ->setParameter('high', $rating + $window)
                ->setParameter('popularity', $minPopularity)
                ->setParameter('player', $player);
            if (null !== $theme) {
                $qb->andWhere('p.themes LIKE :theme')->setParameter('theme', '% '.$theme.' %');
            }
            if ($excludedIds) {
                $qb->andWhere('p.id NOT IN (:excluded)')->setParameter('excluded', $excludedIds);
            }
            $count = (int) (clone $qb)->select('COUNT(p.id)')->getQuery()->getSingleScalarResult();
            if (0 === $count) {
                continue;
            }

            return $qb->orderBy('p.id')->setFirstResult(random_int(0, min($count, 500) - 1))->setMaxResults(1)
                ->getQuery()->getOneOrNullResult();
        }

        return null;
    }

    /** The puzzle of the day: the same for everyone, a popular one around 1 700, picked from the date. */
    public function findDaily(\DateTimeImmutable $day): ?Puzzle
    {
        $qb = $this->createQueryBuilder('p')
            ->where('p.rating BETWEEN 1400 AND 2000')
            ->andWhere('p.popularity >= 80');
        $count = (int) (clone $qb)->select('COUNT(p.id)')->getQuery()->getSingleScalarResult();
        if (0 === $count) {
            $qb = $this->createQueryBuilder('p');
            $count = (int) (clone $qb)->select('COUNT(p.id)')->getQuery()->getSingleScalarResult();
        }
        if (0 === $count) {
            return null;
        }

        return $qb->orderBy('p.id')->setFirstResult(crc32($day->format('Y-m-d')) % $count)->setMaxResults(1)
            ->getQuery()->getOneOrNullResult();
    }

    /**
     * Puzzles for a rush, by increasing rating from 600: a few at each step.
     *
     * @return list<Puzzle>
     */
    public function findForRush(int $count = 60): array
    {
        $puzzles = [];
        $ids = [];
        for ($i = 0; $i < $count; ++$i) {
            $rating = 600 + $i * 40;
            $qb = $this->createQueryBuilder('p')
                ->where('p.rating BETWEEN :low AND :high')
                ->andWhere('p.popularity >= 70')
                ->setParameter('low', $rating - 60)
                ->setParameter('high', $rating + 60);
            if ($ids) {
                $qb->andWhere('p.id NOT IN (:ids)')->setParameter('ids', $ids);
            }
            $found = (int) (clone $qb)->select('COUNT(p.id)')->getQuery()->getSingleScalarResult();
            if (0 === $found) {
                continue;
            }
            $puzzle = $qb->orderBy('p.id')->setFirstResult(random_int(0, min($found, 200) - 1))->setMaxResults(1)->getQuery()->getOneOrNullResult();
            if ($puzzle instanceof Puzzle) {
                $puzzles[] = $puzzle;
                $ids[] = $puzzle->getId();
            }
        }

        return $puzzles;
    }

    public function countByTheme(string $theme): int
    {
        return (int) $this->createQueryBuilder('p')->select('COUNT(p.id)')
            ->where('p.themes LIKE :theme')->setParameter('theme', '% '.$theme.' %')
            ->getQuery()->getSingleScalarResult();
    }

    public function countAll(): int
    {
        return $this->count([]);
    }
}
