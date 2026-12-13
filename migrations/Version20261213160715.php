<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213160715 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Problèmes : tout vient de Lichess. Fin de la base de problèmes locale, des tentatives, de la cote et du parcours maison ; les autorisations Lichess et une copie de la cote Lichess.';
    }

    public function up(Schema $schema): void
    {
        // The puzzles and their attempts (decided with the owner: the history goes, XP and badges stay).
        $this->addSql('DROP TABLE puzzle_attempt');
        $this->addSql('DROP TABLE puzzle');
        // Columns dropped and added in place (SQLite 3.35+): no rebuild of the player table, whose
        // removal would cascade to everything that belongs to the players.
        foreach (['puzzle_rating', 'puzzle_deviation', 'puzzle_volatility', 'puzzle_rated_count', 'path_level', 'path_progress'] as $column) {
            $this->addSql(\sprintf('ALTER TABLE player DROP COLUMN %s', $column));
        }
        $this->addSql('ALTER TABLE player ADD COLUMN lichess_scopes VARCHAR(255) DEFAULT NULL');
        $this->addSql('ALTER TABLE player ADD COLUMN lichess_puzzle_rating INTEGER DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE player DROP COLUMN lichess_puzzle_rating');
        $this->addSql('ALTER TABLE player DROP COLUMN lichess_scopes');
        $this->addSql('ALTER TABLE player ADD COLUMN puzzle_rating DOUBLE PRECISION DEFAULT 1500 NOT NULL');
        $this->addSql('ALTER TABLE player ADD COLUMN puzzle_deviation DOUBLE PRECISION DEFAULT 500 NOT NULL');
        $this->addSql('ALTER TABLE player ADD COLUMN puzzle_volatility DOUBLE PRECISION DEFAULT 0.09 NOT NULL');
        $this->addSql('ALTER TABLE player ADD COLUMN puzzle_rated_count INTEGER DEFAULT 0 NOT NULL');
        $this->addSql('ALTER TABLE player ADD COLUMN path_level INTEGER DEFAULT 1 NOT NULL');
        $this->addSql('ALTER TABLE player ADD COLUMN path_progress INTEGER DEFAULT 0 NOT NULL');
        $this->addSql('CREATE TABLE puzzle (id VARCHAR(8) NOT NULL, fen VARCHAR(100) NOT NULL, moves CLOB NOT NULL, rating INTEGER NOT NULL, rating_deviation INTEGER NOT NULL, popularity INTEGER NOT NULL, plays INTEGER NOT NULL, themes VARCHAR(255) NOT NULL, game_url VARCHAR(255) DEFAULT NULL, opening_tags VARCHAR(255) DEFAULT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE INDEX puzzle_rating ON puzzle (rating)');
        $this->addSql('CREATE TABLE puzzle_attempt (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, mode VARCHAR(255) NOT NULL, solved BOOLEAN NOT NULL, helped BOOLEAN NOT NULL, rating_before INTEGER DEFAULT NULL, rating_after INTEGER DEFAULT NULL, seconds INTEGER NOT NULL, created_at DATETIME NOT NULL, player_id INTEGER NOT NULL, puzzle_id VARCHAR(8) NOT NULL, CONSTRAINT FK_9A567A9099E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE, CONSTRAINT FK_9A567A90D9816812 FOREIGN KEY (puzzle_id) REFERENCES puzzle (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE INDEX IDX_9A567A90D9816812 ON puzzle_attempt (puzzle_id)');
        $this->addSql('CREATE INDEX IDX_9A567A9099E6F5DF ON puzzle_attempt (player_id)');
        $this->addSql('CREATE INDEX attempt_player_date ON puzzle_attempt (player_id, created_at)');
    }
}
