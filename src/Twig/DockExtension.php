<?php

namespace App\Twig;

use App\Entity\User;
use App\Repository\SentNotificationRepository;
use Symfony\Bundle\SecurityBundle\Security;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

/**
 * What the tab bar says without a word (templates/_ui/nav.html.twig, and the Android app's own bar through
 * assets/controllers/native_tabs_controller.ts): how many games wait for the player's move, on « Jouer ».
 * One small query, once a page.
 */
final class DockExtension extends AbstractExtension
{
    /** @var array{turns: int}|null */
    private ?array $signals = null;

    public function __construct(
        private readonly Security $security,
        private readonly SentNotificationRepository $sent,
    ) {
    }

    public function getFunctions(): array
    {
        return [new TwigFunction('dock_signals', $this->signals(...))];
    }

    /** @return array{turns: int} */
    public function signals(): array
    {
        $user = $this->security->getUser();
        if (!$user instanceof User || null === $user->getId()) {
            return ['turns' => 0];
        }

        return $this->signals ??= ['turns' => \count($this->sent->unread($user, kind: 'turn'))];
    }
}
