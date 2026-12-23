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

    public function ofRace(User $player, string $day): ?RushRun
    {
        return $this->findOneBy(['player' => $player, 'raceDay' => $day]);
    }

    /**
     * The race of the day among these players: the same puzzles for all, one try each. The highest score first, then
     * who did it first.
     *
     * @param list<User> $players
     *
     * @return list<RushRun>
     */
    public function race(array $players, string $day): array
    {
        return $players ? $this->findBy(['player' => $players, 'raceDay' => $day], ['score' => 'DESC', 'createdAt' => 'ASC']) : [];
    }
}
