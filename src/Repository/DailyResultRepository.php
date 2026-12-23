<?php

namespace App\Repository;

use App\Entity\DailyResult;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<DailyResult> */
class DailyResultRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, DailyResult::class);
    }

    public function of(User $player, string $puzzle): ?DailyResult
    {
        return $this->findOneBy(['player' => $player, 'puzzle' => $puzzle]);
    }

    /**
     * Those of these players who tried the puzzle, who found it first.
     *
     * @param list<User> $players
     *
     * @return list<DailyResult>
     */
    public function among(array $players, string $puzzle): array
    {
        return $players ? $this->findBy(['player' => $players, 'puzzle' => $puzzle], ['clean' => 'DESC', 'createdAt' => 'ASC']) : [];
    }
}
