<?php

namespace App\Repository;

use App\Entity\User;
use App\Entity\XpEntry;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<XpEntry> */
class XpEntryRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, XpEntry::class);
    }

    /**
     * XP earned by each player since a date, the highest first; players with none are listed with 0.
     *
     * @param list<User> $players
     *
     * @return list<array{player: User, xp: int}>
     */
    public function ranking(array $players, \DateTimeImmutable $since): array
    {
        if (!$players) {
            return [];
        }
        $rows = $this->createQueryBuilder('x')
            ->select('IDENTITY(x.player) AS id, SUM(x.amount) AS xp')
            ->where('x.player IN (:players)')->andWhere('x.createdAt >= :since')
            ->setParameter('players', $players)->setParameter('since', $since)
            ->groupBy('x.player')
            ->getQuery()->getArrayResult();
        $xp = [];
        foreach ($rows as $row) {
            $xp[(int) $row['id']] = (int) $row['xp'];
        }
        $ranking = array_map(static fn (User $p) => ['player' => $p, 'xp' => $xp[$p->getId()] ?? 0], $players);
        usort($ranking, static fn (array $a, array $b) => $b['xp'] <=> $a['xp'] ?: strcasecmp($a['player']->getUsername(), $b['player']->getUsername()));

        return $ranking;
    }

    /**
     * XP per day over the last days, for the activity strip of the profile.
     *
     * @return array<string, int> Y-m-d => xp
     */
    public function perDay(User $player, int $days = 28): array
    {
        $since = new \DateTimeImmutable(\sprintf('-%d days midnight', $days - 1));
        $entries = $this->createQueryBuilder('x')
            ->where('x.player = :player')->andWhere('x.createdAt >= :since')
            ->setParameter('player', $player)->setParameter('since', $since)
            ->getQuery()->getResult();
        $perDay = [];
        for ($i = 0; $i < $days; ++$i) {
            $perDay[$since->modify("+$i days")->format('Y-m-d')] = 0;
        }
        foreach ($entries as $entry) {
            $day = $entry->getCreatedAt()->format('Y-m-d');
            if (isset($perDay[$day])) {
                $perDay[$day] += $entry->getAmount();
            }
        }

        return $perDay;
    }

    /**
     * How many times the player earned XP for one of these reasons (a puzzle solved, the puzzle of the
     * day…), since a date if given: the app keeps no other trace of the puzzles, which are Lichess's.
     *
     * @param list<string> $reasons Rewarder::XP keys
     */
    public function countFor(User $player, array $reasons, ?\DateTimeImmutable $since = null): int
    {
        $query = $this->createQueryBuilder('x')
            ->select('COUNT(x.id)')
            ->where('x.player = :player')->andWhere('x.reason IN (:reasons)')
            ->setParameter('player', $player)->setParameter('reasons', $reasons);
        if (null !== $since) {
            $query->andWhere('x.createdAt >= :since')->setParameter('since', $since);
        }

        return (int) $query->getQuery()->getSingleScalarResult();
    }
}
