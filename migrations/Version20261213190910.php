<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213190910 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Notifications : les téléphones des joueurs (jetons Firebase) et les notifications déjà envoyées.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE push_device (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, token VARCHAR(512) NOT NULL, created_at DATETIME NOT NULL, seen_at DATETIME NOT NULL, player_id INTEGER NOT NULL, CONSTRAINT FK_229567AE99E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE UNIQUE INDEX push_device_token ON push_device (token)');
        $this->addSql('CREATE INDEX IDX_229567AE99E6F5DF ON push_device (player_id)');
        $this->addSql('CREATE TABLE sent_notification (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, notice_key VARCHAR(100) NOT NULL, sent_at DATETIME NOT NULL, player_id INTEGER NOT NULL, CONSTRAINT FK_B2C07F299E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE)');
        $this->addSql('CREATE UNIQUE INDEX sent_notification_key ON sent_notification (player_id, notice_key)');
        $this->addSql('CREATE INDEX IDX_B2C07F299E6F5DF ON sent_notification (player_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE push_device');
        $this->addSql('DROP TABLE sent_notification');
    }
}
