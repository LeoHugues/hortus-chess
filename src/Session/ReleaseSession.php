<?php

namespace App\Session;

use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\ControllerArgumentsEvent;

/**
 * The session given back before a page is made. PHP lets one request at a time hold a player's session: the
 * home page's live part, waiting for Lichess, kept every other page of the player waiting behind it (the app
 * « loading » for several seconds). The player is already known at this point; a page that still needs its
 * session (a CSRF token, a flash message) opens it again by itself, for the time of a read.
 *
 * Only for pages read: what is sent (POST) keeps its session to itself.
 */
#[AsEventListener]
final class ReleaseSession
{
    public function __invoke(ControllerArgumentsEvent $event): void
    {
        $request = $event->getRequest();
        if (!$event->isMainRequest() || !$request->isMethodSafe() || !$request->hasSession(true)) {
            return;
        }
        $session = $request->getSession();
        if ($session->isStarted()) {
            $session->save();
        }
    }
}
