<?php

namespace App\Notification;

use App\Entity\User;
use App\Lichess\LichessApi;
use App\Play\PlannedMoves;
use App\Repository\PlannedMoveRepository;
use App\Repository\PushDeviceRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * « À toi de jouer », « Nouveau défi » : for every player who linked Lichess and has a phone to notify, asks Lichess for the
 * games they are playing, and notifies once each position where it is their turn. Run every half minute
 * by `app:notifications:watch` (src/Command/WatchTurnsCommand.php).
 *
 * Before that, the moves the player planned are played for them (src/Play/PlannedMoves.php): a game where one
 * was played is not their turn any more.
 *
 * The fast games (bullet, blitz) are left out: a notification half a minute late does not help there,
 * and the player is on the board anyway. The app does not show the notice while it is on screen.
 *
 * The challenges received are told too (src/Notification/ChallengeNotifier.php): those of players of Hortus
 * are told when sent, the others here.
 */
class TurnWatcher
{
    /** Lichess speeds worth a notification. */
    public const SPEEDS = ['rapid', 'classical', 'correspondence'];

    public function __construct(
        private readonly LichessApi $lichess,
        private readonly PushDeviceRepository $devices,
        private readonly Notifier $notifier,
        private readonly ChallengeNotifier $challenges,
        private readonly EntityManagerInterface $entityManager,
        private readonly PlannedMoves $plannedMoves,
        private readonly PlannedMoveRepository $planned,
    ) {
    }

    /** One look at every player's games and challenges. @return int how many new notices */
    public function round(): int
    {
        $count = 0;
        // The players with a phone to notify, and those who planned moves (with a phone or not).
        $players = [];
        foreach ([...$this->devices->playersToWatch(), ...$this->planned->players()] as $player) {
            $players[$player->getId()] = $player;
        }
        foreach ($players as $player) {
            $count += $this->watch($player);
        }
        // Fresh entities next round: the players may have unlinked Lichess or changed token meanwhile.
        $this->entityManager->clear();

        return $count;
    }

    public function watch(User $player): int
    {
        $count = 0;
        $playing = $this->lichess->playing($player, 50);
        $played = $this->plannedMoves->play($player, $playing);
        if ([] === $this->devices->ofPlayer($player)) {
            return 0;
        }
        foreach ($playing as $game) {
            if (!($game['isMyTurn'] ?? false) || !\in_array($game['speed'] ?? null, self::SPEEDS, true)) {
                continue;
            }
            $id = (string) ($game['gameId'] ?? '');
            if ('' === $id || \in_array($id, $played, true)) {
                continue;
            }
            if ($this->notifier->notify($player, self::key($game), self::notice($game))) {
                ++$count;
            }
        }
        foreach ($this->lichess->challenges($player)['in'] as $challenge) {
            if ($this->challenges->received($player, $challenge)) {
                ++$count;
            }
        }

        return $count;
    }

    /** One key per game and position: the next move of the opponent is a new notice. @param array<string, mixed> $game */
    public static function key(array $game): string
    {
        return 'turn:'.$game['gameId'].':'.substr(md5((string) ($game['fen'] ?? '').'|'.($game['lastMove'] ?? '')), 0, 12);
    }

    /** @param array<string, mixed> $game a game of Lichess's /api/account/playing */
    public static function notice(array $game): Notice
    {
        $opponent = self::opponent($game['opponent'] ?? []);
        $left = isset($game['secondsLeft']) ? ' Il te reste '.self::duration((int) $game['secondsLeft']).'.' : '';
        $body = ($game['hasMoved'] ?? true) && !empty($game['lastMove'])
            ? $opponent.' a joué.'.$left
            : 'Ta partie contre '.$opponent.' commence.'.$left;

        return new Notice(
            title: 'À toi de jouer',
            body: $body,
            path: '/jouer/en-ligne/partie/'.$game['gameId'],
            channel: 'turn',
            tag: 'game-'.$game['gameId'],
        );
    }

    /** @param array<string, mixed> $opponent */
    private static function opponent(array $opponent): string
    {
        if (isset($opponent['ai'])) {
            return 'Stockfish niveau '.$opponent['ai'];
        }

        return (string) ($opponent['username'] ?? 'ton adversaire');
    }

    /** « 2 j », « 5 h », « 12 min ». */
    public static function duration(int $seconds): string
    {
        return match (true) {
            $seconds >= 86400 => intdiv($seconds, 86400).' j',
            $seconds >= 3600 => intdiv($seconds, 3600).' h',
            default => max(1, intdiv($seconds, 60)).' min',
        };
    }
}
