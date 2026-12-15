<?php

namespace App\Command;

use App\Entity\User;
use App\Enum\GameSource;
use App\Import\GameImporter;
use App\Repository\GameHistoryRepository;
use App\Repository\UserRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * The games of the players, brought without their asking: the new ones every hour, and their history a month
 * further back at each round until a year is known (App\Import\GameImporter). The figures of the profile are
 * then those of the sites. One request at a time, as both sites ask.
 *
 * It runs beside the web server (docker/prod/entrypoint.sh), stops after an hour and is started again.
 */
#[AsCommand(name: 'app:games:import', description: 'Brings the players\' new games, and their history little by little')]
final class ImportGamesCommand
{
    private const REFRESH_EVERY = 3600;
    private const RETRY_AFTER = 600;

    /** @var array<string, int> when a site that did not answer is asked again, by player and site */
    private array $waits = [];

    public function __construct(
        private readonly GameImporter $importer,
        private readonly UserRepository $users,
        private readonly GameHistoryRepository $histories,
        private readonly EntityManagerInterface $em,
        private readonly LoggerInterface $logger,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Option('Seconds between two rounds, when nothing is left to bring')] int $interval = 60,
        #[Option('Seconds after which it stops (0: never)')] int $timeLimit = 3600,
        #[Option('Everything there is to bring now, then stop')] bool $once = false,
    ): int {
        $end = $timeLimit > 0 ? time() + $timeLimit : \PHP_INT_MAX;
        do {
            $worked = false;
            foreach ($this->users->linkedIds() as $id) {
                foreach ([GameSource::Lichess, GameSource::ChessCom] as $source) {
                    $worked = $this->visit($id, $source) || $worked;
                    if (!$this->em->isOpen()) {
                        // A write that failed closed it: a new start is the clean way out.
                        return 1;
                    }
                    $this->em->clear();
                }
            }
            if (!$worked) {
                if ($once) {
                    break;
                }
                sleep(max(1, $interval));
            }
        } while (time() < $end);
        $io->writeln('Parties à jour.', SymfonyStyle::VERBOSITY_VERBOSE);

        return 0;
    }

    /** One step for a player on a site: their new games if it is time, else a month further back. True when something was done. */
    private function visit(int $id, GameSource $source): bool
    {
        $key = $id.'-'.$source->value;
        $player = $this->users->find($id);
        if (!$player instanceof User || null === $player->accountOn($source) || ($this->waits[$key] ?? 0) > time()) {
            return false;
        }
        $history = $this->histories->of($player, $source);
        try {
            if (null === $history || $history->getKnownTo()->getTimestamp() < time() - self::REFRESH_EVERY) {
                if (!$this->importer->refresh($player, $source)) {
                    $this->waits[$key] = time() + self::RETRY_AFTER;

                    return false;
                }

                return true;
            }

            return $this->importer->extend($player, $source);
        } catch (\Throwable $e) {
            $this->waits[$key] = time() + self::RETRY_AFTER;
            $this->logger->warning('Game history failed: {message}', ['message' => $e->getMessage(), 'exception' => $e]);

            return false;
        }
    }
}
