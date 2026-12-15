<?php

namespace App\Security;

use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Deletes a player and all that is theirs. The entities say what becomes of each row (onDelete), but SQLite
 * does not apply it: its foreign keys are off here, and must stay so, as the migrations that rebuild the
 * player table (DROP TABLE) would otherwise delete everyone's data. So it is done here, from the mapping.
 */
class PlayerRemover
{
    public function __construct(private readonly EntityManagerInterface $em)
    {
    }

    public function remove(User $player): void
    {
        $this->em->wrapInTransaction(function () use ($player): void {
            foreach ($this->em->getMetadataFactory()->getAllMetadata() as $entity) {
                foreach ($entity->associationMappings as $field => $mapping) {
                    if (User::class !== $mapping->targetEntity || !$mapping->isToOneOwningSide()) {
                        continue;
                    }
                    $kept = 'SET NULL' === strtoupper((string) $mapping->joinColumns[0]->onDelete);
                    $this->em->createQuery($kept
                        ? \sprintf('UPDATE %s e SET e.%s = NULL WHERE e.%2$s = :player', $entity->name, $field)
                        : \sprintf('DELETE %s e WHERE e.%s = :player', $entity->name, $field))
                        ->execute(['player' => $player]);
                }
            }
            $this->em->remove($player);
        });
    }
}
