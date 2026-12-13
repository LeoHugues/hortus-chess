<?php

namespace App\Command;

use App\Notification\PushSender;
use App\Notification\TurnWatcher;
use App\Repository\SentNotificationRepository;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * The watch behind « À toi de jouer » (src/Notification/TurnWatcher.php): a round every half minute, for
 * an hour, then it stops and is started again (docker/prod/entrypoint.sh), which keeps its memory fresh.
 */
#[AsCommand(name: 'app:notifications:watch', description: 'Notifies the players whose turn it is in their Lichess games')]
final readonly class WatchTurnsCommand
{
    public function __construct(
        private TurnWatcher $watcher,
        private PushSender $push,
        private SentNotificationRepository $sent,
        private LoggerInterface $logger,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Option('Seconds between two rounds')] int $interval = 30,
        #[Option('Seconds after which the watch stops (0: never)')] int $timeLimit = 3600,
        #[Option('One round, then stop')] bool $once = false,
    ): int {
        $end = $timeLimit > 0 ? time() + $timeLimit : \PHP_INT_MAX;
        if (!$this->push->isEnabled()) {
            // Not configured: nothing to do, and no need to be started again every few seconds.
            $io->note('FIREBASE_SERVICE_ACCOUNT est vide : pas de notification.');
            if (!$once) {
                sleep(max(0, min($end, time() + 3600) - time()));
            }

            return 0;
        }

        $this->sent->forgetBefore(new \DateTimeImmutable('-60 days'));
        do {
            $started = time();
            try {
                $count = $this->watcher->round();
                if ($count > 0) {
                    $io->writeln(\sprintf('[%s] %d notification(s) « À toi de jouer »', date('H:i:s'), $count));
                }
            } catch (\Throwable $e) {
                // Lichess or the database out of reach for a moment: the next round will tell.
                $this->logger->error('Turn watch round failed: {message}', ['message' => $e->getMessage(), 'exception' => $e]);
            }
            if ($once) {
                break;
            }
            sleep(max(1, $interval - (time() - $started)));
        } while (time() < $end);

        return 0;
    }
}
