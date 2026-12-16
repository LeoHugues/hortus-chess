<?php

namespace App\Notification;

use App\Entity\SentNotification;
use App\Entity\User;
use App\Repository\SentNotificationRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;

/**
 * Tells a player something: once per key, in their inbox (the « Notifications » page) and, when asked, on
 * their phones. A push that fails never fails the page or the watch that notified: the inbox keeps it.
 *
 * And takes it back: what a notice said is no longer news once the player has seen the game (gameSeen), or
 * once it is not their turn any more (turnPassed). It is read in the inbox, and gone from their phones.
 */
class Notifier
{
    public function __construct(
        private readonly SentNotificationRepository $sent,
        private readonly PushSender $push,
        private readonly LoggerInterface $logger,
        private readonly EntityManagerInterface $entityManager,
    ) {
    }

    /** @return bool whether the notice is new (false: this key was already given) */
    public function notify(User $player, string $key, Notice $notice, bool $push = true): bool
    {
        if ($this->sent->wasSent($player, $key)) {
            return false;
        }
        // Noted even when no phone takes it (Firebase out of reach): it is not worth a flood later.
        $this->sent->remember($player, $key, $notice);
        if ($push && $this->push->isEnabled()) {
            try {
                $this->push->send($player, $notice);
            } catch (\Throwable $e) {
                $this->logger->error('Push failed: {message}', ['message' => $e->getMessage(), 'exception' => $e]);
            }
        }

        return true;
    }

    /**
     * The player has the game on their screen: its notices are read. With the position shown, the watch will
     * not tell them of a move they have just seen arrive (TurnWatcher).
     */
    public function gameSeen(User $player, string $gameId, ?string $position = null): void
    {
        if (null !== $position) {
            $this->sent->rememberSeen($player, $gameId, $position);
        }
        $this->read($player, $this->sent->unread($player, path: self::gamePath($gameId)));
    }

    /**
     * « À toi de jouer » is over for every game but those where the turn is still theirs: played on lichess.org,
     * on another phone, or finished.
     *
     * @param list<string> $waiting the games where it is the player's turn
     * @param list<string> $played  those where a planned move was just played: the phone tells that, in the notice's place
     */
    public function turnPassed(User $player, array $waiting, array $played = []): void
    {
        $over = static fn (SentNotification $notice): bool => !\in_array(self::gameOf($notice), $waiting, true);
        $this->read($player, array_values(array_filter($this->sent->unread($player, kind: 'turn'), $over)), $played);
    }

    /**
     * @param list<SentNotification> $notices
     * @param list<string>           $keptOnPhones games whose notice stays on the phones
     */
    private function read(User $player, array $notices, array $keptOnPhones = []): void
    {
        if ([] === $notices) {
            return;
        }
        $tags = [];
        foreach ($notices as $notice) {
            $notice->markRead();
            $game = self::gameOf($notice);
            if (!\in_array($game, $keptOnPhones, true)) {
                $tags[] = ('challenge' === $notice->getKind() ? 'challenge-' : 'game-').$game;
            }
        }
        $this->entityManager->flush();
        foreach (array_unique($tags) as $tag) {
            $this->withdraw($player, $tag);
        }
    }

    /**
     * A notice is no longer news: read, and gone from the phones. For all those it was given to (a call to one's
     * friends is over: src/Play/GameCalls.php), or for one of them who has seen what it led to.
     */
    public function takeBack(string $key, string $tag, ?User $player = null): void
    {
        $notices = $this->sent->findBy(['noticeKey' => $key, 'readAt' => null] + (null !== $player ? ['player' => $player] : []));
        foreach ($notices as $notice) {
            $notice->markRead();
        }
        $this->entityManager->flush();
        foreach ($notices as $notice) {
            $this->withdraw($notice->getPlayer(), $tag);
        }
    }

    private function withdraw(User $player, string $tag): void
    {
        if (!$this->push->isEnabled()) {
            return;
        }
        try {
            $this->push->withdraw($player, $tag);
        } catch (\Throwable $e) {
            $this->logger->error('Push withdrawal failed: {message}', ['message' => $e->getMessage(), 'exception' => $e]);
        }
    }

    /** The page of a game under way: where its notices lead, and how they are found again. */
    public static function gamePath(string $gameId): string
    {
        return '/jouer/en-ligne/partie/'.$gameId;
    }

    private static function gameOf(SentNotification $notice): string
    {
        return basename((string) $notice->getPath());
    }
}
