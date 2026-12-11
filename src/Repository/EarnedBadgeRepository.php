<?php

namespace App\Repository;

use App\Entity\EarnedBadge;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<EarnedBadge> */
class EarnedBadgeRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, EarnedBadge::class);
    }

    /** @return array<string, EarnedBadge> code => badge, the latest first */
    public function byCode(User $player): array
    {
        $badges = [];
        foreach ($this->findBy(['player' => $player], ['earnedAt' => 'DESC']) as $badge) {
            $badges[$badge->getCode()] = $badge;
        }

        return $badges;
    }
}
