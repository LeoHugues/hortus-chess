<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Invitations, everyone friends, and the welcome of new players. Adds rows, never removes any: the players
 * already here are taken as welcomed, and each pair of them becomes friends (requests waiting are accepted).
 */
final class Version20261213204035 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Invitations : les liens pour rejoindre, tout le monde ami, et l’accueil des nouveaux joueurs.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE invitation (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, code VARCHAR(16) NOT NULL, note VARCHAR(40) DEFAULT NULL, created_at DATETIME NOT NULL, expires_at DATETIME NOT NULL, revoked_at DATETIME DEFAULT NULL, used_at DATETIME DEFAULT NULL, inviter_id INTEGER NOT NULL, guest_id INTEGER DEFAULT NULL, CONSTRAINT FK_F11D61A2B79F4F04 FOREIGN KEY (inviter_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE, CONSTRAINT FK_F11D61A29A4AA658 FOREIGN KEY (guest_id) REFERENCES player (id) ON DELETE SET NULL NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_F11D61A277153098 ON invitation (code)');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_F11D61A29A4AA658 ON invitation (guest_id)');
        $this->addSql('CREATE INDEX IDX_F11D61A2B79F4F04 ON invitation (inviter_id)');
        $this->addSql('ALTER TABLE player ADD COLUMN onboarded_at DATETIME DEFAULT NULL');
        // The players already here know the app: no welcome for them.
        $this->addSql('UPDATE player SET onboarded_at = created_at');
        // Everyone is friends: the requests waiting are accepted, and every other pair is made friends.
        $this->addSql("UPDATE friendship SET status = 'accepted', accepted_at = CURRENT_TIMESTAMP WHERE status = 'pending'");
        $this->addSql("INSERT INTO friendship (status, created_at, accepted_at, requester_id, addressee_id)
            SELECT 'accepted', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, one.id, other.id FROM player one JOIN player other ON one.id < other.id
            WHERE NOT EXISTS (SELECT 1 FROM friendship f WHERE (f.requester_id = one.id AND f.addressee_id = other.id) OR (f.requester_id = other.id AND f.addressee_id = one.id))");
    }

    public function down(Schema $schema): void
    {
        // The friendships made here stay: nothing tells them from the others.
        $this->addSql('DROP TABLE invitation');
        $this->addSql('CREATE TEMPORARY TABLE __temp__player AS SELECT id, email, username, roles, password, avatar_color, avatar_piece, country, bio, created_at, xp, streak, best_streak, last_active_on, best_rush, sso_subject, lichess_username, lichess_token, lichess_scopes, lichess_puzzle_rating, chesscom_username, games_imported_at, settings FROM player');
        $this->addSql('DROP TABLE player');
        $this->addSql('CREATE TABLE player (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, email VARCHAR(180) NOT NULL, username VARCHAR(24) NOT NULL, roles CLOB NOT NULL, password VARCHAR(255) NOT NULL, avatar_color VARCHAR(7) NOT NULL, avatar_piece VARCHAR(1) NOT NULL, country VARCHAR(2) DEFAULT NULL, bio VARCHAR(160) DEFAULT NULL, created_at DATETIME NOT NULL, xp INTEGER NOT NULL, streak INTEGER NOT NULL, best_streak INTEGER NOT NULL, last_active_on DATE DEFAULT NULL, best_rush INTEGER NOT NULL, sso_subject VARCHAR(255) DEFAULT NULL, lichess_username VARCHAR(30) DEFAULT NULL, lichess_token VARCHAR(255) DEFAULT NULL, lichess_scopes VARCHAR(255) DEFAULT NULL, lichess_puzzle_rating INTEGER DEFAULT NULL, chesscom_username VARCHAR(30) DEFAULT NULL, games_imported_at DATETIME DEFAULT NULL, settings CLOB NOT NULL)');
        $this->addSql('INSERT INTO player (id, email, username, roles, password, avatar_color, avatar_piece, country, bio, created_at, xp, streak, best_streak, last_active_on, best_rush, sso_subject, lichess_username, lichess_token, lichess_scopes, lichess_puzzle_rating, chesscom_username, games_imported_at, settings) SELECT id, email, username, roles, password, avatar_color, avatar_piece, country, bio, created_at, xp, streak, best_streak, last_active_on, best_rush, sso_subject, lichess_username, lichess_token, lichess_scopes, lichess_puzzle_rating, chesscom_username, games_imported_at, settings FROM __temp__player');
        $this->addSql('DROP TABLE __temp__player');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_98197A65E7927C74 ON player (email)');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_98197A65F85E0677 ON player (username)');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_98197A657847F59E ON player (sso_subject)');
    }
}
