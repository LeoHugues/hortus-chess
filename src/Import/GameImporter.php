<?php

namespace App\Import;

use App\ChessCom\ChessComApi;
use App\Entity\User;
use App\Lichess\LichessApi;
use App\Repository\GameRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;

/**
 * Brings the player's games from Lichess and Chess.com, the new ones only: the first time the last
 * few months, then what was played since the previous import.
 */
final readonly class GameImporter
{
    /** How far back the first import goes. */
    public const FIRST_IMPORT_MONTHS = 3;

    public function __construct(
        private LichessApi $lichess,
        private ChessComApi $chesscom,
        private LichessGameMapper $lichessMapper,
        private ChessComGameMapper $chesscomMapper,
        private GameRepository $games,
        private EntityManagerInterface $em,
        private LoggerInterface $logger,
    ) {
    }

    public function import(User $player, ?int $limitPerSource = 300): ImportReport
    {
        $since = $player->getGamesImportedAt()?->modify('-1 day') ?? new \DateTimeImmutable(\sprintf('-%d months', self::FIRST_IMPORT_MONTHS));
        $report = new ImportReport();
        $startedAt = new \DateTimeImmutable();

        if ($player->getLichessUsername()) {
            try {
                foreach ($this->lichess->games($player->getLichessUsername(), $since, $limitPerSource ?? 300) as $json) {
                    $this->keep($player, $this->lichessMapper->map($player, $json, $player->getLichessUsername()), $report, 'lichess');
                }
            } catch (\Throwable $e) {
                $this->logger->warning('Lichess import failed: {message}', ['message' => $e->getMessage()]);
                $report->errors[] = 'Lichess n’a pas pu être lu.';
            }
        }

        if ($player->getChesscomUsername()) {
            $archives = $this->chesscom->archives($player->getChesscomUsername());
            if (!$archives) {
                $report->errors[] = \sprintf('Aucune partie trouvée sur Chess.com pour « %s ».', $player->getChesscomUsername());
            }
            $taken = 0;
            // Newest month first; only the months since the last import.
            foreach (array_reverse($archives) as $url) {
                if (preg_match('#/(\d{4})/(\d{2})$#', $url, $m) && new \DateTimeImmutable("$m[1]-$m[2]-01 +1 month") < $since) {
                    break;
                }
                foreach (array_reverse($this->chesscom->archive($url)) as $json) {
                    if (($json['end_time'] ?? 0) < $since->getTimestamp() || (null !== $limitPerSource && $taken >= $limitPerSource)) {
                        continue;
                    }
                    if ($this->keep($player, $this->chesscomMapper->map($player, $json, $player->getChesscomUsername()), $report, 'chesscom')) {
                        ++$taken;
                    }
                }
            }
        }

        $player->setGamesImportedAt($startedAt);
        $this->em->flush();

        return $report;
    }

    private function keep(User $player, ?\App\Entity\Game $game, ImportReport $report, string $source): bool
    {
        if (null === $game || $this->games->exists($player, $game->getSource(), $game->getExternalId())) {
            return false;
        }
        $this->em->persist($game);
        ++$report->imported[$source];

        return true;
    }
}
