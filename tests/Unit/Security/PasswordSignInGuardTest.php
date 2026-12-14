<?php

namespace App\Tests\Unit\Security;

use App\Entity\User;
use App\Security\PasswordSignInGuard;
use App\Sso\SsoClient;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\Security\Core\Exception\CustomUserMessageAuthenticationException;
use Symfony\Component\Security\Http\Authenticator\AuthenticatorInterface;
use Symfony\Component\Security\Http\Authenticator\Passport\Badge\UserBadge;
use Symfony\Component\Security\Http\Authenticator\Passport\Credentials\PasswordCredentials;
use Symfony\Component\Security\Http\Authenticator\Passport\Passport;
use Symfony\Component\Security\Http\Authenticator\Passport\SelfValidatingPassport;
use Symfony\Component\Security\Http\Event\CheckPassportEvent;

final class PasswordSignInGuardTest extends TestCase
{
    public function testWithTheSharedAccountAPasswordIsRefused(): void
    {
        $this->expectException(CustomUserMessageAuthenticationException::class);
        $this->expectExceptionMessage('La connexion se fait avec The Sweet Spot.');
        ($this->guard('https://id.example.test'))($this->event(new Passport(new UserBadge('demo@hortus.chess', fn () => new User()), new PasswordCredentials('hortus-demo'))));
    }

    public function testTheSharedAccountItselfStillSignsIn(): void
    {
        ($this->guard('https://id.example.test'))($this->event(new SelfValidatingPassport(new UserBadge('demo@hortus.chess', fn () => new User()))));
        $this->addToAssertionCount(1);
    }

    public function testWithoutTheSharedAccountThePasswordIsTheWayIn(): void
    {
        ($this->guard(''))($this->event(new Passport(new UserBadge('demo@hortus.chess', fn () => new User()), new PasswordCredentials('hortus-demo'))));
        $this->addToAssertionCount(1);
    }

    private function guard(string $issuer): PasswordSignInGuard
    {
        return new PasswordSignInGuard(new SsoClient(new MockHttpClient(), new ArrayAdapter(), $issuer, '' === $issuer ? '' : 'hortus-chess', 'The Sweet Spot'));
    }

    private function event(Passport $passport): CheckPassportEvent
    {
        return new CheckPassportEvent($this->createStub(AuthenticatorInterface::class), $passport);
    }
}
