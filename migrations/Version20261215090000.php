<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** The notifications given become the player's inbox: what each said, where it leads, whether it was seen. */
final class Version20261215090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Boîte de notifications : texte, lien, type et lecture des notifications envoyées';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE sent_notification ADD COLUMN title VARCHAR(120) DEFAULT NULL');
        $this->addSql('ALTER TABLE sent_notification ADD COLUMN body VARCHAR(255) DEFAULT NULL');
        $this->addSql('ALTER TABLE sent_notification ADD COLUMN path VARCHAR(255) DEFAULT NULL');
        $this->addSql('ALTER TABLE sent_notification ADD COLUMN kind VARCHAR(20) DEFAULT NULL');
        $this->addSql('ALTER TABLE sent_notification ADD COLUMN read_at DATETIME DEFAULT NULL');
        $this->addSql('CREATE INDEX sent_notification_inbox ON sent_notification (player_id, sent_at)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX sent_notification_inbox');
        $this->addSql('ALTER TABLE sent_notification DROP COLUMN title');
        $this->addSql('ALTER TABLE sent_notification DROP COLUMN body');
        $this->addSql('ALTER TABLE sent_notification DROP COLUMN path');
        $this->addSql('ALTER TABLE sent_notification DROP COLUMN kind');
        $this->addSql('ALTER TABLE sent_notification DROP COLUMN read_at');
    }
}
