<?php

namespace App\Repository;

use App\Entity\RushRace;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<RushRace> */
class RushRaceRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, RushRace::class);
    }

    /**
     * Keeps the day's puzzles, unless another player's page did a moment before: everyone then gets the first ones.
     *
     * @param list<array<string, mixed>> $puzzles
     */
    public function keepFirst(string $day, array $puzzles): RushRace
    {
        $this->getEntityManager()->getConnection()->executeStatement(
            'INSERT OR IGNORE INTO rush_race (day, puzzles) VALUES (:day, :puzzles)',
            ['day' => $day, 'puzzles' => json_encode($puzzles, \JSON_THROW_ON_ERROR)],
        );

        return $this->find($day) ?? throw new \LogicException('The race of the day was not kept.');
    }
}
