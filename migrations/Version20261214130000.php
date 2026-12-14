<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** The puzzles solved in a row (the streak shown on the puzzle screen), and the best one. */
final class Version20261214130000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Série de problèmes réussis : en cours et record';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE player ADD COLUMN puzzle_streak INTEGER DEFAULT 0 NOT NULL');
        $this->addSql('ALTER TABLE player ADD COLUMN best_puzzle_streak INTEGER DEFAULT 0 NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE player DROP COLUMN puzzle_streak');
        $this->addSql('ALTER TABLE player DROP COLUMN best_puzzle_streak');
    }
}
