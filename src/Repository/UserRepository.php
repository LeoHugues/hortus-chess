<?php

namespace App\Repository;

use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Security\Core\Exception\UnsupportedUserException;
use Symfony\Component\Security\Core\User\PasswordAuthenticatedUserInterface;
use Symfony\Component\Security\Core\User\PasswordUpgraderInterface;

/** @extends ServiceEntityRepository<User> */
class UserRepository extends ServiceEntityRepository implements PasswordUpgraderInterface
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, User::class);
    }

    public function upgradePassword(PasswordAuthenticatedUserInterface $user, string $newHashedPassword): void
    {
        if (!$user instanceof User) {
            throw new UnsupportedUserException(\sprintf('Instances of "%s" are not supported.', $user::class));
        }
        $user->setPassword($newHashedPassword);
        $this->getEntityManager()->flush();
    }

    public function findOneByUsername(string $username): ?User
    {
        return $this->createQueryBuilder('u')
            ->where('LOWER(u.username) = :name')
            ->setParameter('name', mb_strtolower($username))
            ->getQuery()->getOneOrNullResult();
    }

    /** Leaves out those still joining (Invitation::isPending): not players until they have a passkey. */
    private const JOINED = 'u.id NOT IN (SELECT IDENTITY(i.guest) FROM App\Entity\Invitation i WHERE i.guest IS NOT NULL AND i.usedAt IS NULL)';

    /** @return list<User> every player who has joined for good */
    public function joined(): array
    {
        return $this->createQueryBuilder('u')->where(self::JOINED)->getQuery()->getResult();
    }

    /** The player who linked this Lichess account (its name or its id, Lichess's name in lower case). */
    public function findOneByLichessUsername(string $lichessName): ?User
    {
        return $this->createQueryBuilder('u')
            ->where('LOWER(u.lichessUsername) = :name')
            ->setParameter('name', mb_strtolower($lichessName))
            ->setMaxResults(1)
            ->getQuery()->getOneOrNullResult();
    }

    /**
     * The players who linked these Lichess accounts, by Lichess id (the name in lower case).
     *
     * @param list<string> $lichessNames
     *
     * @return array<string, User>
     */
    public function byLichessNames(array $lichessNames): array
    {
        $names = array_values(array_unique(array_map('mb_strtolower', array_filter($lichessNames))));
        if ([] === $names) {
            return [];
        }
        $found = [];
        foreach ($this->createQueryBuilder('u')->where('LOWER(u.lichessUsername) IN (:names)')->setParameter('names', $names)->getQuery()->getResult() as $user) {
            $found[mb_strtolower((string) $user->getLichessUsername())] = $user;
        }

        return $found;
    }

    /**
     * The players who linked these Chess.com accounts, by name in lower case. Chess.com links are declared, not
     * proven: a name two players claim is nobody's.
     *
     * @param list<string> $names
     *
     * @return array<string, User>
     */
    public function byChesscomNames(array $names): array
    {
        $names = array_values(array_unique(array_map('mb_strtolower', array_filter($names))));
        if ([] === $names) {
            return [];
        }
        $found = [];
        foreach ($this->createQueryBuilder('u')->where('LOWER(u.chesscomUsername) IN (:names)')->setParameter('names', $names)->getQuery()->getResult() as $user) {
            $found[mb_strtolower((string) $user->getChesscomUsername())][] = $user;
        }

        return array_map(static fn (array $users) => $users[0], array_filter($found, static fn (array $users) => 1 === \count($users)));
    }

    /** @return list<int> the ids of the players who linked a site, Lichess or Chess.com */
    public function linkedIds(): array
    {
        return array_map('intval', $this->createQueryBuilder('u')->select('u.id')
            ->where('u.lichessUsername IS NOT NULL OR u.chesscomUsername IS NOT NULL')
            ->orderBy('u.id')->getQuery()->getSingleColumnResult());
    }

    /** @return list<User> players whose name starts with (or contains) the search, the closest first */
    public function search(string $query, User $except, int $limit = 20): array
    {
        $query = mb_strtolower(trim($query));
        if ('' === $query) {
            return [];
        }

        return $this->createQueryBuilder('u')
            ->where('LOWER(u.username) LIKE :contains')
            ->andWhere('u != :me')
            ->andWhere(self::JOINED)
            ->setParameter('contains', '%'.addcslashes($query, '%_').'%')
            ->setParameter('me', $except)
            ->orderBy('LENGTH(u.username)', 'ASC')
            ->setMaxResults($limit)
            ->getQuery()->getResult();
    }
}
