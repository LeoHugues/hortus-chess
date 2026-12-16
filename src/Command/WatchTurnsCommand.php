<?php

namespace App\Command;

use App\Invitation\Invitations;
use App\Notification\PushSender;
use App\Notification\TurnWatcher;
use App\Play\GameCalls;
use App\Repository\GameCallRepository;
use App\Repository\SentNotificationRepository;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * The watch behind « À toi de jouer », the challenges received and the planned moves (src/Notification/TurnWatcher.php),
 * and the calls nobody took (src/Play/GameCalls.php): a round every half minute, for an hour, then it stops and is
 * started again (docker/prod/entrypoint.sh), which keeps its memory fresh.
 * Each start also tidies up: the old notices, the old calls, the sign-ups left without a passkey (Invitations::sweep).
 */
#[AsCommand(name: 'app:notifications:watch', description: 'Notifies the players whose turn it is in their Lichess games')]
final readonly class WatchTurnsCommand
{
    public function __construct(
        private TurnWatcher $watcher,
        private PushSender $push,
        private SentNotificationRepository $sent,
        private Invitations $invitations,
        private GameCalls $calls,
        private GameCallRepository $callHistory,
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
            // Not configured: no notification, but the planned moves are still played.
            $io->note((string) $this->push->problem());
        }

        $this->sent->forgetBefore(new \DateTimeImmutable('-60 days'));
        $this->callHistory->forgetBefore(new \DateTimeImmutable('-2 days'));
        try {
            $this->invitations->sweep();
        } catch (\Throwable $e) {
            $this->logger->error('Invitation sweep failed: {message}', ['message' => $e->getMessage(), 'exception' => $e]);
        }
        do {
            $started = time();
            try {
                $this->calls->sweep();
                $count = $this->watcher->round();
                if ($count > 0) {
                    $io->writeln(\sprintf('[%s] %d notification(s) (tours, défis)', date('H:i:s'), $count));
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
