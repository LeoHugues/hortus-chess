<?php

namespace App\Twig;

use App\Entity\GameCall;
use App\Entity\User;
use App\Play\GameCalls;
use App\Repository\SentNotificationRepository;
use Symfony\Bundle\SecurityBundle\Security;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

/**
 * What the disc of the tab bar says without a word (templates/_ui/nav.html.twig): a game where it is the player's
 * turn (the first one's page), a friend who calls for a game. Two small queries, once a page.
 */
final class DockExtension extends AbstractExtension
{
    /** @var array{turns: int, turn: ?string, call: ?GameCall}|null */
    private ?array $signals = null;

    public function __construct(
        private readonly Security $security,
        private readonly SentNotificationRepository $sent,
        private readonly GameCalls $calls,
    ) {
    }

    public function getFunctions(): array
    {
        return [new TwigFunction('dock_signals', $this->signals(...))];
    }

    /** @return array{turns: int, turn: ?string, call: ?GameCall} */
    public function signals(): array
    {
        $user = $this->security->getUser();
        if (!$user instanceof User || null === $user->getId()) {
            return ['turns' => 0, 'turn' => null, 'call' => null];
        }
        if (null === $this->signals) {
            $turns = $this->sent->unread($user, kind: 'turn');
            $this->signals = [
                'turns' => \count($turns),
                'turn' => ([] === $turns ? null : $turns[0]->getPath()),
                'call' => $this->calls->waitingFor($user)[0] ?? null,
            ];
        }

        return $this->signals;
    }
}
