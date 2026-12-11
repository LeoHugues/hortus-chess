<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20261211093904 extends AbstractMigration
{
    public function getDescription(): string
    {
        return '';
    }

    public function up(Schema $schema): void
    {
        // this up() migration is auto-generated, please modify it to your needs
        $this->addSql('CREATE TABLE earned_badge (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, code VARCHAR(40) NOT NULL, earned_at DATETIME NOT NULL, player_id INTEGER NOT NULL, CONSTRAINT FK_1E9B581799E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE UNIQUE INDEX badge_once ON earned_badge (player_id, code)');
        $this->addSql('CREATE INDEX IDX_1E9B581799E6F5DF ON earned_badge (player_id)');
        $this->addSql('CREATE TABLE friendship (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, status VARCHAR(255) NOT NULL, created_at DATETIME NOT NULL, accepted_at DATETIME DEFAULT NULL, requester_id INTEGER NOT NULL, addressee_id INTEGER NOT NULL, CONSTRAINT FK_7234A45FED442CF4 FOREIGN KEY (requester_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE, CONSTRAINT FK_7234A45F2261B4C3 FOREIGN KEY (addressee_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE UNIQUE INDEX friendship_pair ON friendship (requester_id, addressee_id)');
        $this->addSql('CREATE INDEX IDX_7234A45FED442CF4 ON friendship (requester_id)');
        $this->addSql('CREATE INDEX IDX_7234A45F2261B4C3 ON friendship (addressee_id)');
        $this->addSql('CREATE TABLE game (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, source VARCHAR(255) NOT NULL, external_id VARCHAR(64) NOT NULL, color VARCHAR(5) NOT NULL, opponent VARCHAR(60) NOT NULL, opponent_rating INTEGER DEFAULT NULL, player_rating INTEGER DEFAULT NULL, result VARCHAR(255) NOT NULL, termination VARCHAR(30) NOT NULL, speed VARCHAR(255) NOT NULL, time_control VARCHAR(20) NOT NULL, rated BOOLEAN NOT NULL, pgn CLOB NOT NULL, final_fen VARCHAR(100) NOT NULL, eco VARCHAR(3) DEFAULT NULL, opening_name VARCHAR(120) DEFAULT NULL, plies INTEGER NOT NULL, played_at DATETIME NOT NULL, url VARCHAR(255) DEFAULT NULL, bot VARCHAR(30) DEFAULT NULL, accuracy DOUBLE PRECISION DEFAULT NULL, opponent_accuracy DOUBLE PRECISION DEFAULT NULL, analysis CLOB DEFAULT NULL, player_id INTEGER NOT NULL, CONSTRAINT FK_232B318C99E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE INDEX game_player_date ON game (player_id, played_at)');
        $this->addSql('CREATE UNIQUE INDEX game_external ON game (player_id, source, external_id)');
        $this->addSql('CREATE INDEX IDX_232B318C99E6F5DF ON game (player_id)');
        $this->addSql('CREATE TABLE lesson_progress (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, slug VARCHAR(80) NOT NULL, step INTEGER NOT NULL, completed_at DATETIME DEFAULT NULL, updated_at DATETIME NOT NULL, player_id INTEGER NOT NULL, CONSTRAINT FK_6A46B85F99E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE UNIQUE INDEX lesson_once ON lesson_progress (player_id, slug)');
        $this->addSql('CREATE INDEX IDX_6A46B85F99E6F5DF ON lesson_progress (player_id)');
        $this->addSql('CREATE TABLE mistake (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, ply INTEGER NOT NULL, fen VARCHAR(100) NOT NULL, played VARCHAR(10) NOT NULL, best VARCHAR(5) NOT NULL, severity VARCHAR(10) NOT NULL, loss DOUBLE PRECISION NOT NULL, streak INTEGER NOT NULL, tries INTEGER NOT NULL, last_tried_at DATETIME DEFAULT NULL, created_at DATETIME NOT NULL, player_id INTEGER NOT NULL, game_id INTEGER NOT NULL, CONSTRAINT FK_F01D87B199E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE, CONSTRAINT FK_F01D87B1E48FD905 FOREIGN KEY (game_id) REFERENCES game (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE UNIQUE INDEX mistake_ply ON mistake (game_id, ply)');
        $this->addSql('CREATE INDEX IDX_F01D87B199E6F5DF ON mistake (player_id)');
        $this->addSql('CREATE INDEX IDX_F01D87B1E48FD905 ON mistake (game_id)');
        $this->addSql('CREATE TABLE player (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, email VARCHAR(180) NOT NULL, username VARCHAR(24) NOT NULL, roles CLOB NOT NULL, password VARCHAR(255) NOT NULL, avatar_color VARCHAR(7) NOT NULL, avatar_piece VARCHAR(1) NOT NULL, country VARCHAR(2) DEFAULT NULL, bio VARCHAR(160) DEFAULT NULL, created_at DATETIME NOT NULL, xp INTEGER NOT NULL, streak INTEGER NOT NULL, best_streak INTEGER NOT NULL, last_active_on DATE DEFAULT NULL, puzzle_rating DOUBLE PRECISION NOT NULL, puzzle_deviation DOUBLE PRECISION NOT NULL, puzzle_volatility DOUBLE PRECISION NOT NULL, puzzle_rated_count INTEGER NOT NULL, path_level INTEGER NOT NULL, path_progress INTEGER NOT NULL, best_rush INTEGER NOT NULL, lichess_username VARCHAR(30) DEFAULT NULL, lichess_token VARCHAR(255) DEFAULT NULL, chesscom_username VARCHAR(30) DEFAULT NULL, games_imported_at DATETIME DEFAULT NULL, settings CLOB NOT NULL)');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_98197A65E7927C74 ON player (email)');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_98197A65F85E0677 ON player (username)');
        $this->addSql('CREATE TABLE puzzle (id VARCHAR(8) NOT NULL, fen VARCHAR(100) NOT NULL, moves CLOB NOT NULL, rating INTEGER NOT NULL, rating_deviation INTEGER NOT NULL, popularity INTEGER NOT NULL, plays INTEGER NOT NULL, themes VARCHAR(255) NOT NULL, game_url VARCHAR(255) DEFAULT NULL, opening_tags VARCHAR(255) DEFAULT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE INDEX puzzle_rating ON puzzle (rating)');
        $this->addSql('CREATE TABLE puzzle_attempt (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, mode VARCHAR(255) NOT NULL, solved BOOLEAN NOT NULL, helped BOOLEAN NOT NULL, rating_before INTEGER DEFAULT NULL, rating_after INTEGER DEFAULT NULL, seconds INTEGER NOT NULL, created_at DATETIME NOT NULL, player_id INTEGER NOT NULL, puzzle_id VARCHAR(8) NOT NULL, CONSTRAINT FK_9A567A9099E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE, CONSTRAINT FK_9A567A90D9816812 FOREIGN KEY (puzzle_id) REFERENCES puzzle (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE INDEX attempt_player_date ON puzzle_attempt (player_id, created_at)');
        $this->addSql('CREATE INDEX IDX_9A567A9099E6F5DF ON puzzle_attempt (player_id)');
        $this->addSql('CREATE INDEX IDX_9A567A90D9816812 ON puzzle_attempt (puzzle_id)');
        $this->addSql('CREATE TABLE rush_run (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, minutes INTEGER NOT NULL, score INTEGER NOT NULL, highest_rating INTEGER NOT NULL, created_at DATETIME NOT NULL, player_id INTEGER NOT NULL, CONSTRAINT FK_2DAA97CD99E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE INDEX IDX_2DAA97CD99E6F5DF ON rush_run (player_id)');
        $this->addSql('CREATE TABLE xp_entry (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, amount INTEGER NOT NULL, reason VARCHAR(40) NOT NULL, created_at DATETIME NOT NULL, player_id INTEGER NOT NULL, CONSTRAINT FK_E624552899E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE INDEX xp_player_date ON xp_entry (player_id, created_at)');
        $this->addSql('CREATE INDEX IDX_E624552899E6F5DF ON xp_entry (player_id)');
    }

    public function down(Schema $schema): void
    {
        // this down() migration is auto-generated, please modify it to your needs
        $this->addSql('DROP TABLE earned_badge');
        $this->addSql('DROP TABLE friendship');
        $this->addSql('DROP TABLE game');
        $this->addSql('DROP TABLE lesson_progress');
        $this->addSql('DROP TABLE mistake');
        $this->addSql('DROP TABLE player');
        $this->addSql('DROP TABLE puzzle');
        $this->addSql('DROP TABLE puzzle_attempt');
        $this->addSql('DROP TABLE rush_run');
        $this->addSql('DROP TABLE xp_entry');
    }
}
