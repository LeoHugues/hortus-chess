<?php

namespace App\Tests\Unit\Sso;

use App\Sso\PocketId;
use App\Sso\PocketIdException;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\JsonMockResponse;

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
        self::assertNull($pocketId->hasPasskey('id-1'));
    }
}
