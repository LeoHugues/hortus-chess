<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * How far each player's games are known, site by site (App\Entity\GameHistory), and which games brought their XP:
 * an import in the background may now bring a game before its page is opened. Those already here did, or never will.
 */
final class Version20261215222845 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Historique des parties par site, et XP accordée une seule fois par partie';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE game_history (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, source VARCHAR(255) NOT NULL, account VARCHAR(30) NOT NULL, known_from DATETIME NOT NULL, known_to DATETIME NOT NULL, player_id INTEGER NOT NULL, CONSTRAINT FK_B2780F6499E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE UNIQUE INDEX game_history_site ON game_history (player_id, source)');
        $this->addSql('CREATE INDEX IDX_B2780F6499E6F5DF ON game_history (player_id)');
        $this->addSql('ALTER TABLE game ADD COLUMN rewarded_at DATETIME DEFAULT NULL');
        $this->addSql('UPDATE game SET rewarded_at = played_at');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE game_history');
        $this->addSql('ALTER TABLE game DROP COLUMN rewarded_at');
    }
}
