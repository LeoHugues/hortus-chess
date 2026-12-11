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
            ->setParameter('contains', '%'.addcslashes($query, '%_').'%')
            ->setParameter('me', $except)
            ->orderBy('LENGTH(u.username)', 'ASC')
            ->setMaxResults($limit)
            ->getQuery()->getResult();
    }
}
