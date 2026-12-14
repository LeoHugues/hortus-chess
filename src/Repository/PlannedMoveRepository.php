<?php

namespace App\Repository;

use App\Entity\PlannedMove;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<PlannedMove> */
class PlannedMoveRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PlannedMove::class);
    }

    /** @return list<PlannedMove> the player's planned moves in a game, in the order they come */
    public function forGame(User $player, string $gameId): array
    {
        return $this->findBy(['player' => $player, 'gameId' => $gameId], ['ply' => 'ASC', 'id' => 'ASC']);
    }

    /** @return list<string> the games where the player planned moves */
    public function gamesOf(User $player): array
    {
        return array_column($this->createQueryBuilder('m')->select('DISTINCT m.gameId')->where('m.player = :player')
            ->setParameter('player', $player)->getQuery()->getScalarResult(), 'gameId');
    }

    /** @return list<User> the players who planned moves somewhere */
    public function players(): array
    {
        return $this->getEntityManager()->createQueryBuilder()
            ->select('DISTINCT p')->from(User::class, 'p')
            ->join(PlannedMove::class, 'm', 'WITH', 'm.player = p')
            ->where('p.lichessToken IS NOT NULL')
            ->getQuery()->getResult();
    }

    /** Forgets the game's planned moves, all of them or those before a ply (the game went past them). */
    public function forget(User $player, string $gameId, ?int $beforePly = null): void
    {
        $query = $this->createQueryBuilder('m')->delete()->where('m.player = :player')->andWhere('m.gameId = :game')
            ->setParameter('player', $player)->setParameter('game', $gameId);
        if (null !== $beforePly) {
            $query->andWhere('m.ply < :ply')->setParameter('ply', $beforePly);
        }
        $query->getQuery()->execute();
    }
}
