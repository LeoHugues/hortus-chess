<?php

namespace App\Repository;

use App\Entity\GameHistory;
use App\Entity\User;
use App\Enum\GameSource;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<GameHistory> */
class GameHistoryRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, GameHistory::class);
    }

    /** What is known of the account the player has there now; null when nothing is yet. */
    public function of(User $player, GameSource $source): ?GameHistory
    {
        $history = $this->findOneBy(['player' => $player, 'source' => $source]);
        $account = $player->accountOn($source);

        return null !== $account && $history?->isOf($account) ? $history : null;
    }
}
