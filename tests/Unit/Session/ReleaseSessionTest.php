<?php

namespace App\Tests\Unit\Session;

use App\Session\ReleaseSession;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Session\Session;
use Symfony\Component\HttpFoundation\Session\Storage\MockArraySessionStorage;
use Symfony\Component\HttpKernel\Event\ControllerArgumentsEvent;
use Symfony\Component\HttpKernel\HttpKernelInterface;

/** A page being read does not keep the player's other pages waiting; what is sent keeps its session. */
final class ReleaseSessionTest extends TestCase
{
    public function testAPageReadGivesTheSessionBackAndStillReadsIt(): void
    {
        $session = $this->sessionAfter('GET');
        self::assertFalse($session->isStarted());
        self::assertSame('demo', $session->get('player'));
    }

    public function testAFormSentKeepsItsSession(): void
    {
        self::assertTrue($this->sessionAfter('POST')->isStarted());
    }

    private function sessionAfter(string $method): Session
    {
        $session = new Session(new MockArraySessionStorage());
        $session->set('player', 'demo');
        $request = Request::create('/', $method);
        $request->setSession($session);
        $kernel = $this->createStub(HttpKernelInterface::class);
        (new ReleaseSession())(new ControllerArgumentsEvent($kernel, static fn () => null, [], $request, HttpKernelInterface::MAIN_REQUEST));

        return $session;
    }
}
