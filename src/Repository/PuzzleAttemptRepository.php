<?php

namespace App\Repository;

use App\Entity\Puzzle;
use App\Entity\PuzzleAttempt;
use App\Entity\User;
use App\Enum\PuzzleMode;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<PuzzleAttempt> */
class PuzzleAttemptRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PuzzleAttempt::class);
    }

    public function hasTried(User $player, Puzzle $puzzle): bool
    {
        return null !== $this->findOneBy(['player' => $player, 'puzzle' => $puzzle]);
    }

    /** @return list<PuzzleAttempt> */
    public function findRecent(User $player, int $limit = 50, int $offset = 0): array
    {
        return $this->createQueryBuilder('a')
            ->addSelect('p')->join('a.puzzle', 'p')
            ->where('a.player = :player')->setParameter('player', $player)
            ->orderBy('a.createdAt', 'DESC')->addOrderBy('a.id', 'DESC')
            ->setFirstResult($offset)->setMaxResults($limit)
            ->getQuery()->getResult();
    }

    /**
     * Puzzles failed and never solved since: what "Rejouer mes échecs" serves.
     *
     * @return list<Puzzle>
     */
    public function findFailedPuzzles(User $player, int $limit = 50): array
    {
        $em = $this->getEntityManager();

        return $em->createQuery(\sprintf(
            'SELECT p FROM %s p WHERE EXISTS (SELECT 1 FROM %2$s f WHERE f.puzzle = p AND f.player = :player AND f.solved = false)
             AND NOT EXISTS (SELECT 1 FROM %2$s s WHERE s.puzzle = p AND s.player = :player AND s.solved = true AND s.mode = :replay)',
            Puzzle::class, PuzzleAttempt::class,
        ))->setParameter('player', $player)->setParameter('replay', PuzzleMode::Replay)
            ->setMaxResults($limit)->getResult();
    }

    public function countFailedPuzzles(User $player): int
    {
        return \count($this->findFailedPuzzles($player, 500));
    }

    /** @return array{total: int, solved: int, clean: int} */
    public function totals(User $player, ?\DateTimeImmutable $since = null): array
    {
        $qb = $this->createQueryBuilder('a')
            ->select('COUNT(a.id) AS total, SUM(CASE WHEN a.solved = true THEN 1 ELSE 0 END) AS solved, SUM(CASE WHEN a.solved = true AND a.helped = false THEN 1 ELSE 0 END) AS clean')
            ->where('a.player = :player')->setParameter('player', $player);
        if ($since) {
            $qb->andWhere('a.createdAt >= :since')->setParameter('since', $since);
        }
        $row = $qb->getQuery()->getSingleResult();

        return ['total' => (int) $row['total'], 'solved' => (int) $row['solved'], 'clean' => (int) $row['clean']];
    }

    /**
     * The rating after each rated puzzle, oldest first: the curve of the puzzle dashboard.
     *
     * @return list<array{at: \DateTimeImmutable, rating: int}>
     */
    public function ratingHistory(User $player, int $limit = 200): array
    {
        $rows = $this->createQueryBuilder('a')
            ->select('a.createdAt AS at, a.ratingAfter AS rating')
            ->where('a.player = :player')->andWhere('a.ratingAfter IS NOT NULL')
            ->setParameter('player', $player)
            ->orderBy('a.createdAt', 'DESC')->setMaxResults($limit)
            ->getQuery()->getArrayResult();

        return array_reverse(array_map(static fn (array $r) => ['at' => $r['at'], 'rating' => (int) $r['rating']], $rows));
    }

    /**
     * Success by theme over the latest attempts, the weakest first: the dashboard's "à travailler".
     *
     * @return list<array{theme: string, total: int, solved: int, rate: float}>
     */
    public function byTheme(User $player, int $lastAttempts = 300): array
    {
        $attempts = $this->findRecent($player, $lastAttempts);
        $themes = [];
        foreach ($attempts as $attempt) {
            foreach ($attempt->getPuzzle()->getThemes() as $theme) {
                $themes[$theme] ??= ['theme' => $theme, 'total' => 0, 'solved' => 0, 'rate' => 0.0];
                ++$themes[$theme]['total'];
                $themes[$theme]['solved'] += $attempt->isClean() ? 1 : 0;
            }
        }
        foreach ($themes as &$row) {
            $row['rate'] = $row['solved'] / $row['total'];
        }
        unset($row);
        $themes = array_values(array_filter($themes, static fn (array $r) => $r['total'] >= 3));
        usort($themes, static fn (array $a, array $b) => $a['rate'] <=> $b['rate'] ?: $b['total'] <=> $a['total']);

        return $themes;
    }

    public function solvedDaily(User $player, Puzzle $daily): bool
    {
        return null !== $this->findOneBy(['player' => $player, 'puzzle' => $daily, 'mode' => PuzzleMode::Daily, 'solved' => true]);
    }
}
