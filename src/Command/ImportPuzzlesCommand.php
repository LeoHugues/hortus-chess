<?php

namespace App\Command;

use Doctrine\DBAL\Connection;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Loads puzzles from the Lichess puzzle database (https://database.lichess.org/#puzzles, CC0):
 * lichess_db_puzzle.csv.zst as downloaded (read through `zstd`), or the CSV itself.
 * Puzzles already there are updated (their rating and popularity move as they are played).
 */
#[AsCommand(name: 'app:puzzles:import', description: 'Importe des problèmes depuis la base Lichess (CSV ou CSV.zst)')]
final class ImportPuzzlesCommand extends Command
{
    private const HEADER = ['PuzzleId', 'FEN', 'Moves', 'Rating', 'RatingDeviation', 'Popularity', 'NbPlays', 'Themes', 'GameUrl', 'OpeningTags'];
    private const BATCH = 2000;

    public function __construct(
        private readonly Connection $db,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addArgument('file', InputArgument::REQUIRED, 'lichess_db_puzzle.csv.zst ou .csv')
            ->addOption('limit', null, InputOption::VALUE_REQUIRED, 'Nombre maximal de problèmes à importer')
            ->addOption('min-popularity', null, InputOption::VALUE_REQUIRED, 'Popularité minimale (-100 à 100)', '60')
            ->addOption('min-plays', null, InputOption::VALUE_REQUIRED, 'Nombre minimal de parties jouées', '100')
            ->addOption('if-empty', null, InputOption::VALUE_NONE, 'Ne rien faire s’il y a déjà des problèmes (démarrage du conteneur)');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        if ($input->getOption('if-empty') && false !== $this->db->fetchOne('SELECT 1 FROM puzzle LIMIT 1')) {
            $io->note('Des problèmes sont déjà là : rien à importer.');

            return Command::SUCCESS;
        }
        $file = (string) $input->getArgument('file');
        if (!is_file($file)) {
            $io->error(\sprintf('Fichier introuvable : %s', $file));

            return Command::FAILURE;
        }
        $handle = str_ends_with($file, '.zst') ? popen('zstd -dc '.escapeshellarg($file), 'r') : fopen($file, 'r');
        if (false === $handle) {
            $io->error('Impossible de lire le fichier (pour un .zst, installe zstd).');

            return Command::FAILURE;
        }
        $limit = null !== $input->getOption('limit') ? (int) $input->getOption('limit') : null;
        $minPopularity = (int) $input->getOption('min-popularity');
        $minPlays = (int) $input->getOption('min-plays');

        $progress = $io->createProgressBar();
        $progress->setFormat(' %current% problèmes importés  [%elapsed%]');
        $imported = 0;
        $skipped = 0;
        $rows = [];
        $first = true;
        while (false !== ($line = fgetcsv($handle, escape: ''))) {
            if ($first) {
                $first = false;
                if ($line === self::HEADER || 'PuzzleId' === $line[0]) {
                    continue;
                }
            }
            if (\count($line) < 8) {
                continue;
            }
            [$id, $fen, $moves, $rating, $deviation, $popularity, $plays, $themes] = $line;
            if ((int) $popularity < $minPopularity || (int) $plays < $minPlays) {
                ++$skipped;
                continue;
            }
            $rows[] = [$id, $fen, $moves, (int) $rating, (int) $deviation, (int) $popularity, (int) $plays, ' '.trim($themes).' ', $line[8] ?? null, ($line[9] ?? '') ?: null];
            ++$imported;
            if (\count($rows) >= self::BATCH) {
                $this->flush($rows);
                $rows = [];
                $progress->setProgress($imported);
            }
            if (null !== $limit && $imported >= $limit) {
                break;
            }
        }
        $this->flush($rows);
        $progress->setProgress($imported);
        $progress->finish();
        str_ends_with($file, '.zst') ? pclose($handle) : fclose($handle);

        $io->newLine(2);
        $io->success(\sprintf('%d problèmes importés (%d écartés, trop peu joués ou appréciés).', $imported, $skipped));

        return Command::SUCCESS;
    }

    /** @param list<list<mixed>> $rows */
    private function flush(array $rows): void
    {
        if (!$rows) {
            return;
        }
        $this->db->transactional(function (Connection $db) use ($rows): void {
            $sql = 'INSERT INTO puzzle (id, fen, moves, rating, rating_deviation, popularity, plays, themes, game_url, opening_tags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET rating = excluded.rating, rating_deviation = excluded.rating_deviation, popularity = excluded.popularity, plays = excluded.plays, themes = excluded.themes';
            foreach ($rows as $row) {
                $db->executeStatement($sql, $row);
            }
        });
    }
}
