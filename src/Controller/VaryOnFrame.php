<?php

namespace App\Controller;

use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\ResponseEvent;

/**
 * A page and its frames share an address (Frames): said to the browser, which would otherwise give back a frame alone,
 * kept from a while ago, as the whole page (« Retour » after an outside link).
 */
#[AsEventListener]
final class VaryOnFrame
{
    public function __invoke(ResponseEvent $event): void
    {
        if ($event->isMainRequest() && $event->getRequest()->isMethodSafe()) {
            $event->getResponse()->setVary('Turbo-Frame', false);
        }
    }
}
