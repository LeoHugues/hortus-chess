<?php

namespace App\Notification;

use App\Controller\NotificationController;
use App\Repository\PushDeviceRepository;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\Security\Http\Event\LogoutEvent;

/**
 * Signed out in the app: that phone no longer gets the player's notifications. Before Symfony empties
 * the session (SessionLogoutListener, priority 0), which holds the phone's token.
 */
#[AsEventListener(priority: 10)]
final readonly class ForgetDeviceOnLogout
{
    public function __construct(
        private PushDeviceRepository $devices,
    ) {
    }

    public function __invoke(LogoutEvent $event): void
    {
        $request = $event->getRequest();
        $token = $request->hasSession() ? $request->getSession()->get(NotificationController::SESSION_KEY) : null;
        if (\is_string($token)) {
            $this->devices->forget($token);
        }
    }
}
