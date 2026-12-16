<?php

namespace App\Player;

use App\Entity\User;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\TerminateEvent;

/** Each page opened says the player is here (Presence), once the page is sent: it never waits for it. */
#[AsEventListener]
final readonly class SeenListener
{
    public function __construct(
        private Security $security,
        private Presence $presence,
    ) {
    }

    public function __invoke(TerminateEvent $event): void
    {
        $player = $this->security->getUser();
        if ($player instanceof User && $event->getResponse()->isSuccessful()) {
            $this->presence->see($player);
        }
    }
}
