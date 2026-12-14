<?php

namespace App\Notification;

use App\Entity\User;
use App\Repository\SentNotificationRepository;
use Psr\Log\LoggerInterface;

/**
 * Tells a player something: once per key, in their inbox (the « Notifications » page) and, when asked, on
 * their phones. A push that fails never fails the page or the watch that notified: the inbox keeps it.
 */
class Notifier
{
    public function __construct(
        private readonly SentNotificationRepository $sent,
        private readonly PushSender $push,
        private readonly LoggerInterface $logger,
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
}
