<?php

namespace App\Repository;

use App\Entity\PushDevice;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<PushDevice> */
class PushDeviceRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PushDevice::class);
    }

    /**
     * The phone the app gave this token for (or the web app this subscription): now the player's, seen
     * today. [p256dh] and [auth]: a Web Push subscription's keys.
     */
    public function register(User $player, string $token, ?string $p256dh = null, ?string $auth = null): PushDevice
    {
        $device = $this->findOneBy(['token' => $token]);
        if (null === $device) {
            $device = new PushDevice($player, $token);
            $this->getEntityManager()->persist($device);
        } else {
            $device->seen($player);
        }
        if (null !== $p256dh && null !== $auth) {
            $device->withKeys($p256dh, $auth);
        }
        $this->getEntityManager()->flush();

        return $device;
    }

    /** @return list<PushDevice> */
    public function ofPlayer(User $player): array
    {
        return $this->findBy(['player' => $player], ['seenAt' => 'DESC']);
    }

    /**
     * The players who linked Lichess and have at least one phone to notify: the ones the watch looks at.
     *
     * @return list<User>
     */
    public function playersToWatch(): array
    {
        return $this->getEntityManager()->createQueryBuilder()
            ->select('DISTINCT p')->from(User::class, 'p')
            ->join(PushDevice::class, 'd', 'WITH', 'd.player = p')
            ->where('p.lichessToken IS NOT NULL')
            ->getQuery()->getResult();
    }

    public function forget(string $token): void
    {
        $this->createQueryBuilder('d')->delete()->where('d.token = :token')->setParameter('token', $token)->getQuery()->execute();
    }
}
