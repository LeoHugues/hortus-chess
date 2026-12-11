<?php

namespace App\Repository;

use App\Entity\RushRun;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<RushRun> */
class RushRunRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, RushRun::class);
    }

    public function best(User $player, int $minutes): ?RushRun
    {
        return $this->findOneBy(['player' => $player, 'minutes' => $minutes], ['score' => 'DESC', 'createdAt' => 'ASC']);
    }

    /** @return list<RushRun> */
    public function recent(User $player, int $limit = 10): array
    {
        return $this->findBy(['player' => $player], ['createdAt' => 'DESC'], $limit);
    }

    /**
     * The best run of each friend (and the player), the highest first.
     *
     * @param list<User> $players
     *
     * @return list<array{player: User, score: int}>
     */
    public function leaderboard(array $players, int $minutes): array
    {
        if (!$players) {
            return [];
        }
        $rows = $this->createQueryBuilder('r')
            ->select('IDENTITY(r.player) AS id, MAX(r.score) AS score')
            ->where('r.player IN (:players)')->andWhere('r.minutes = :minutes')
            ->setParameter('players', $players)->setParameter('minutes', $minutes)
            ->groupBy('r.player')->orderBy('score', 'DESC')
            ->getQuery()->getArrayResult();
        $byId = [];
        foreach ($players as $player) {
            $byId[$player->getId()] = $player;
        }

        return array_map(static fn (array $r) => ['player' => $byId[(int) $r['id']], 'score' => (int) $r['score']], $rows);
    }
}
