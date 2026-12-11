<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261211151017 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Compte partagé du serveur (Pocket ID) : le « sub » relié à chaque joueur.';
    }

    public function up(Schema $schema): void
    {
        // A column added in place (SQLite cannot add a UNIQUE column, hence the index apart): no table rebuild.
        $this->addSql('ALTER TABLE player ADD COLUMN sso_subject VARCHAR(255) DEFAULT NULL');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_98197A657847F59E ON player (sso_subject)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX UNIQ_98197A657847F59E');
        $this->addSql('ALTER TABLE player DROP COLUMN sso_subject');
    }
}
