<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** The web app's notifications (Web Push): a subscription's keys, next to its address kept as the token. */
final class Version20261214165841 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Notifications de l’appli web : clés des abonnements Web Push';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE push_device ADD COLUMN p256dh VARCHAR(100) DEFAULT NULL');
        $this->addSql('ALTER TABLE push_device ADD COLUMN auth VARCHAR(50) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE push_device DROP COLUMN p256dh');
        $this->addSql('ALTER TABLE push_device DROP COLUMN auth');
    }
}
