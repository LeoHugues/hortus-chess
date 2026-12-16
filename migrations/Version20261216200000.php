<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** When each player last opened a page (App\Player\Presence): the friends here now, on the home page and the friends'. */
final class Version20261216200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Dernière visite de chaque joueur, pour voir les amis connectés';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE player ADD COLUMN seen_at DATETIME DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE player DROP COLUMN seen_at');
    }
}
