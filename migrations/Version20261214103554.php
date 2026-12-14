<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * The moves planned in correspondence games (conditional, or « whatever he plays »), played by the watch.
 * A new table: nothing of the players' is touched.
 */
final class Version20261214103554 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Coups prévus des parties en différé.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE planned_move (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, game_id VARCHAR(12) NOT NULL, ply INTEGER NOT NULL, position VARCHAR(100) DEFAULT NULL, uci VARCHAR(5) NOT NULL, label VARCHAR(60) NOT NULL, created_at DATETIME NOT NULL, player_id INTEGER NOT NULL, CONSTRAINT FK_54665AE599E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE INDEX planned_move_game ON planned_move (player_id, game_id)');
        $this->addSql('CREATE INDEX IDX_54665AE599E6F5DF ON planned_move (player_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE planned_move');
    }
}
