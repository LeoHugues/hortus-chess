<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** The calls of a player to their friends: « 3 + 2, qui vient ? », for a few minutes (App\Entity\GameCall). */
final class Version20261215214537 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Appels entre amis : une partie proposée à tous, au premier qui accepte';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE game_call (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, minutes INTEGER NOT NULL, increment INTEGER NOT NULL, rated BOOLEAN NOT NULL, color VARCHAR(6) NOT NULL, created_at DATETIME NOT NULL, expires_at DATETIME NOT NULL, closed_at DATETIME DEFAULT NULL, game_id VARCHAR(12) DEFAULT NULL, player_id INTEGER NOT NULL, taken_by_id INTEGER DEFAULT NULL, CONSTRAINT FK_279B431299E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE, CONSTRAINT FK_279B431217F014F6 FOREIGN KEY (taken_by_id) REFERENCES player (id) ON DELETE SET NULL NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE INDEX game_call_open ON game_call (expires_at)');
        $this->addSql('CREATE INDEX IDX_279B431299E6F5DF ON game_call (player_id)');
        $this->addSql('CREATE INDEX IDX_279B431217F014F6 ON game_call (taken_by_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE game_call');
    }
}
