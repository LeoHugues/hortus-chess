<?php

namespace App\Lichess;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Session\SessionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Linking a Lichess account, by OAuth 2 with PKCE (https://lichess.org/api#tag/OAuth): no client secret,
 * Lichess knows the app only by its name. The verifier waits in the session between the two steps.
 */
final readonly class LichessOAuth
{
    /**
     * What the app may do with the account: play, challenge and be challenged, take puzzles and send their
     * results back (the puzzle rating is Lichess's), see the friends.
     */
    public const SCOPES = ['board:play', 'challenge:read', 'challenge:write', 'puzzle:read', 'puzzle:write', 'follow:read'];

    /** What is asked only once it is needed, on top of SCOPES: blocking a player. */
    public const EXTRA_SCOPES = ['follow:write'];

    private const SESSION_KEY = 'lichess_oauth';

    public function __construct(
        #[Autowire(service: 'lichess.client')]
        private HttpClientInterface $lichess,
        #[Autowire('%env(LICHESS_URL)%')]
        private string $lichessUrl,
        #[Autowire('%env(LICHESS_CLIENT_ID)%')]
        private string $clientId,
    ) {
    }

    /** @param list<string> $extra what to ask beyond SCOPES (among EXTRA_SCOPES, the rest is ignored) */
    public function authorizationUrl(SessionInterface $session, string $redirectUri, array $extra = []): string
    {
        $scopes = [...self::SCOPES, ...array_values(array_intersect(self::EXTRA_SCOPES, $extra))];
        $verifier = self::base64Url(random_bytes(48));
        $state = self::base64Url(random_bytes(16));
        $session->set(self::SESSION_KEY, ['verifier' => $verifier, 'state' => $state, 'scopes' => $scopes]);

        return $this->lichessUrl.'/oauth?'.http_build_query([
            'response_type' => 'code',
            'client_id' => $this->clientId,
            'redirect_uri' => $redirectUri,
            'scope' => implode(' ', $scopes),
            'code_challenge_method' => 'S256',
            'code_challenge' => self::base64Url(hash('sha256', $verifier, true)),
            'state' => $state,
        ]);
    }

    /**
     * @return array{token: string, username: string, scopes: list<string>} scopes: what the token may do
     *
     * @throws LichessException when the answer is not the one expected (refused, expired, tampered with)
     */
    public function finish(SessionInterface $session, string $code, string $state, string $redirectUri): array
    {
        $pending = $session->remove(self::SESSION_KEY);
        if (!\is_array($pending) || !hash_equals((string) $pending['state'], $state)) {
            throw new LichessException('La connexion à Lichess a expiré, recommence.');
        }
        $response = $this->lichess->request('POST', '/api/token', ['body' => [
            'grant_type' => 'authorization_code',
            'code' => $code,
            'code_verifier' => $pending['verifier'],
            'redirect_uri' => $redirectUri,
            'client_id' => $this->clientId,
        ]]);
        if (200 !== $response->getStatusCode()) {
            throw new LichessException('Lichess a refusé la connexion.');
        }
        $token = (string) ($response->toArray()['access_token'] ?? '');
        $account = $this->lichess->request('GET', '/api/account', ['auth_bearer' => $token])->toArray(false);
        if ('' === $token || !isset($account['username'])) {
            throw new LichessException('Lichess n’a pas donné le compte.');
        }

        return ['token' => $token, 'username' => (string) $account['username'], 'scopes' => $pending['scopes'] ?? self::SCOPES];
    }

    /** Gives the token back to Lichess, so that it no longer works anywhere. */
    public function revoke(string $token): void
    {
        try {
            $this->lichess->request('DELETE', '/api/token', ['auth_bearer' => $token])->getStatusCode();
        } catch (\Throwable) {
            // Unlinked here all the same; the token expires on its own within a year.
        }
    }

    private static function base64Url(string $bytes): string
    {
        return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
    }
}
