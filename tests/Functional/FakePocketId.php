<?php

namespace App\Tests\Functional;

use App\Sso\PocketId;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\JsonMockResponse;
use Symfony\Component\HttpClient\Response\MockResponse;

/** A Pocket ID that remembers its accounts, behind the app's real client (App\Sso\PocketId). */
final class FakePocketId
{
    public const ISSUER = 'https://id.example.test';
    public const GROUP = 'groupe-hortus';

    /** @var list<array{method: string, url: string, body: mixed}> what it was asked */
    public array $calls = [];

    /** @var array<string, bool> the accounts by id: whether they have a passkey */
    public array $accounts = [];

    /** Whether it says the e-mail is taken. */
    public bool $emailTaken = false;

    public bool $down = false;

    public function client(string $apiKey = 'cle-api'): PocketId
    {
        return new PocketId(new MockHttpClient($this->answer(...)), self::ISSUER, $apiKey, self::GROUP);
    }

    /** @param array<string, mixed> $options */
    private function answer(string $method, string $url, array $options): MockResponse
    {
        $body = isset($options['body']) && '' !== $options['body'] ? json_decode($options['body'], true) : null;
        $this->calls[] = ['method' => $method, 'url' => $url, 'body' => $body];
        if ($this->down) {
            return new MockResponse('Bad Gateway', ['http_code' => 502]);
        }
        if ('POST' === $method && self::ISSUER.'/api/users' === $url) {
            if ($this->emailTaken) {
                return new JsonMockResponse(['error' => 'Email is already in use', 'code' => 'already_in_use'], ['http_code' => 409]);
            }
            $this->accounts['id-'.$body['username']] = false;

            return new JsonMockResponse(['id' => 'id-'.$body['username'], 'username' => $body['username']], ['http_code' => 201]);
        }
        preg_match('#/api/users/([^/]+)(/.*)?$#', $url, $path);
        $id = $path[1] ?? '';
        if (!isset($this->accounts[$id])) {
            return new JsonMockResponse(['error' => 'User not found', 'code' => 'user_not_found'], ['http_code' => 404]);
        }
        if ('DELETE' === $method) {
            unset($this->accounts[$id]);

            return new MockResponse('', ['http_code' => 204]);
        }

        return match ($path[2] ?? '') {
            '/one-time-access-token' => new JsonMockResponse(['token' => 'code-unique'], ['http_code' => 201]),
            '/webauthn-credentials' => new JsonMockResponse($this->accounts[$id] ? [['id' => 'cle-1']] : []),
        };
    }
}
