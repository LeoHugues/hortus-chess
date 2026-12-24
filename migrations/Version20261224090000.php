<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * « Ta séance », the puzzle and the race of the day shared between friends, the positions sent to a friend, and the
 * mistakes that come back days apart. Nothing is deleted. A mistake now needs three finds instead of two: those
 * already corrected stay so.
 */
final class Version20261224090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Séance d’entraînement, problème et course du jour entre amis, positions envoyées, erreurs espacées';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE training_session (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, steps CLOB NOT NULL, started_at DATETIME NOT NULL, finished_at DATETIME DEFAULT NULL, player_id INTEGER NOT NULL, CONSTRAINT FK_D7A45DA99E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE INDEX IDX_D7A45DA99E6F5DF ON training_session (player_id)');
        $this->addSql('CREATE INDEX training_session_player ON training_session (player_id, started_at)');

        $this->addSql('CREATE TABLE daily_result (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, puzzle VARCHAR(8) NOT NULL, clean BOOLEAN NOT NULL, created_at DATETIME NOT NULL, player_id INTEGER NOT NULL, CONSTRAINT FK_9254F6BF99E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE INDEX IDX_9254F6BF99E6F5DF ON daily_result (player_id)');
        $this->addSql('CREATE INDEX daily_result_puzzle ON daily_result (puzzle)');
        $this->addSql('CREATE UNIQUE INDEX daily_result_player_puzzle ON daily_result (player_id, puzzle)');

        $this->addSql('CREATE TABLE position_challenge (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, fen VARCHAR(100) NOT NULL, played VARCHAR(20) NOT NULL, best VARCHAR(5) NOT NULL, motif VARCHAR(30) DEFAULT NULL, found BOOLEAN DEFAULT NULL, created_at DATETIME NOT NULL, answered_at DATETIME DEFAULT NULL, sender_id INTEGER NOT NULL, receiver_id INTEGER NOT NULL, CONSTRAINT FK_8228882CF624B39D FOREIGN KEY (sender_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE, CONSTRAINT FK_8228882CCD53EDB6 FOREIGN KEY (receiver_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE INDEX IDX_8228882CF624B39D ON position_challenge (sender_id)');
        $this->addSql('CREATE INDEX IDX_8228882CCD53EDB6 ON position_challenge (receiver_id)');
        $this->addSql('CREATE UNIQUE INDEX position_challenge_once ON position_challenge (sender_id, receiver_id, fen)');

        $this->addSql('CREATE TABLE rush_race (day VARCHAR(10) NOT NULL, puzzles CLOB NOT NULL, PRIMARY KEY (day))');
        $this->addSql('ALTER TABLE rush_run ADD COLUMN race_day VARCHAR(10) DEFAULT NULL');
        $this->addSql('CREATE UNIQUE INDEX rush_run_race ON rush_run (player_id, race_day)');

        $this->addSql('ALTER TABLE mistake ADD COLUMN due_at DATETIME DEFAULT NULL');
        $this->addSql('ALTER TABLE mistake ADD COLUMN motif VARCHAR(30) DEFAULT NULL');
        $this->addSql('UPDATE mistake SET streak = 3 WHERE streak = 2');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('UPDATE mistake SET streak = 2 WHERE streak >= 2');
        $this->addSql('ALTER TABLE mistake DROP COLUMN motif');
        $this->addSql('ALTER TABLE mistake DROP COLUMN due_at');
        $this->addSql('DROP INDEX rush_run_race');
        $this->addSql('ALTER TABLE rush_run DROP COLUMN race_day');
        $this->addSql('DROP TABLE rush_race');
        $this->addSql('DROP TABLE position_challenge');
        $this->addSql('DROP TABLE daily_result');
        $this->addSql('DROP TABLE training_session');
    }
}
