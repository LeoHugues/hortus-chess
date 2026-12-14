<?php

namespace App\Security;

use App\Sso\SsoClient;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\Security\Core\Exception\CustomUserMessageAuthenticationException;
use Symfony\Component\Security\Http\Authenticator\Passport\Credentials\PasswordCredentials;
use Symfony\Component\Security\Http\Event\CheckPassportEvent;

/**
 * Once the server's shared account is on (SsoClient), it is the only way in: the old passwords of the
 * first players no longer open anything. Without it (a development machine), the password form is the
 * way in, for the demo players.
 */
final class PasswordSignInGuard
{
    public function __construct(private readonly SsoClient $sso)
    {
    }

    #[AsEventListener(priority: 512)]
    public function __invoke(CheckPassportEvent $event): void
    {
        if ($this->sso->isEnabled() && $event->getPassport()->hasBadge(PasswordCredentials::class)) {
            throw new CustomUserMessageAuthenticationException(\sprintf('La connexion se fait avec %s.', $this->sso->name()));
        }
    }
}
