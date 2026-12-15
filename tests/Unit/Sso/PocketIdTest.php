<?php

namespace App\Tests\Unit\Sso;

use App\Sso\PocketId;
use App\Sso\PocketIdAccount;
use App\Sso\PocketIdException;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\JsonMockResponse;
use Symfony\Component\HttpClient\Response\MockResponse;

final class PocketIdTest extends TestCase
{
    public function testAPseudoBecomesAUsernamePocketIdTakes(): void
    {
        self::assertSame('celia_77', PocketId::username('Célia_77'));
        self::assertSame('zoe', PocketId::username('_Zoé-'));
        self::assertSame('noel.leger', PocketId::username('Noël.Léger'));
        self::assertSame('joueur', PocketId::username('—'));
    }

    public function testATakenUsernameGetsANumber(): void
    {
        $asked = [];
        $http = new MockHttpClient(function (string $method, string $url, array $options) use (&$asked) {
            $username = json_decode($options['body'], true)['username'];
            $asked[] = $username;

            return 'margot' === $username
                ? new JsonMockResponse(['error' => 'Username is already in use'], ['http_code' => 409])
                : new JsonMockResponse(['id' => 'id-1'], ['http_code' => 201]);
        });
        self::assertSame('id-1', (new PocketId($http, 'https://id.example.test', 'cle', ''))->createUser('Margot', 'margot@example.org'));
        self::assertSame(['margot', 'margot2'], $asked);
    }

    public function testPocketIdV3IsFoundUnderAdmin(): void
    {
        $urls = [];
        $http = new MockHttpClient(function (string $method, string $url) use (&$urls) {
            $urls[] = $method.' '.$url;

            return str_contains($url, '/api/admin/')
                ? new JsonMockResponse(str_ends_with($url, '/one-time-access-token') ? ['token' => 'abc'] : ['id' => 'id-1'], ['http_code' => 201])
                : new JsonMockResponse(['error' => 'API endpoint not found'], ['http_code' => 404]);
        });
        $pocketId = new PocketId($http, 'https://id.example.test/', 'cle', '');
        self::assertSame('id-1', $pocketId->createUser('Margot', 'margot@example.org'));
        self::assertSame('https://id.example.test/lc/abc?redirect=%2Fsignup%2Fadd-passkey', $pocketId->loginLink('id-1'));
        // v2's routes asked once, then only v3's.
        self::assertSame([
            'POST https://id.example.test/api/users',
            'POST https://id.example.test/api/admin/users',
            'POST https://id.example.test/api/admin/users/id-1/one-time-access-token',
        ], $urls);
    }

    public function testAnUnknownUserIsNotAMissingRoute(): void
    {
        $asked = 0;
        $http = new MockHttpClient(function () use (&$asked) {
            ++$asked;

            return new JsonMockResponse(['error' => 'User not found'], ['http_code' => 404]);
        });
        $this->expectExceptionMessage('Pocket ID a répondu 404 : User not found.');
        try {
            (new PocketId($http, 'https://id.example.test', 'cle', ''))->loginLink('inconnu');
        } finally {
            self::assertSame(1, $asked);
        }
    }

    /** "Missing" lets the app delete a player: only Pocket ID's own answer says so, not any 404. */
    public function testAnAccountIsMissingOnlyWhenPocketIdSaysSo(): void
    {
        $state = static fn (MockResponse $answer) => (new PocketId(new MockHttpClient(static fn () => $answer), 'https://id.example.test', 'cle', ''))->account('id-1');
        self::assertSame(PocketIdAccount::Ready, $state(new JsonMockResponse([['id' => 'cle-1']])));
        self::assertSame(PocketIdAccount::NoPasskey, $state(new JsonMockResponse([])));
        self::assertSame(PocketIdAccount::Missing, $state(new JsonMockResponse(['error' => 'User not found'], ['http_code' => 404])));
        self::assertNull($state(new JsonMockResponse(['error' => 'API endpoint not found'], ['http_code' => 404])));
        self::assertNull($state(new MockResponse('404 page not found', ['http_code' => 404])));
        self::assertNull($state(new MockResponse('Bad Gateway', ['http_code' => 502])));
        self::assertNull($state(new JsonMockResponse(['error' => 'Unauthorized'], ['http_code' => 401])));
    }

    public function testARefusedKeyIsSaid(): void
    {
        $http = new MockHttpClient(new JsonMockResponse(['error' => 'Unauthorized'], ['http_code' => 401]));
        $this->expectException(PocketIdException::class);
        $this->expectExceptionMessage('POCKET_ID_API_KEY');
        (new PocketId($http, 'https://id.example.test', 'cle', ''))->createUser('Margot', 'margot@example.org');
    }

    public function testWithoutAKeyNothingIsAsked(): void
    {
        $pocketId = new PocketId(new MockHttpClient(static fn () => throw new \LogicException('Nothing should be asked.')), 'https://id.example.test', '', '');
        self::assertFalse($pocketId->isEnabled());
        self::assertNull($pocketId->account('id-1'));
    }
}
