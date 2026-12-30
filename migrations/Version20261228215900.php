<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * What each mistake has to teach (« threat », « chance:fork »), for Michel to tell a player what comes back from game to
 * game. Nothing is deleted. The mistakes already kept have none until their game is reviewed again.
 */
final class Version20261228215900 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Bilan : la leçon de chaque erreur';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE mistake ADD COLUMN lesson VARCHAR(30) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE mistake DROP COLUMN lesson');
    }
}
