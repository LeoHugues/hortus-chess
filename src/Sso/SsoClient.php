<?php

namespace App\Sso;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Session\SessionInterface;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Signing in with the shared account of the server (Pocket ID, an OpenID Connect provider), by the
 * authorization code flow with PKCE. The app is a public client: no secret, only its client id.
 *
 * The code is exchanged directly with the provider, over TLS, and the account read from its userinfo
 * endpoint with the token received: no ID token to verify. The verifier and the state wait in the
 * session between the two steps.
 *
 * Off when SSO_ISSUER or SSO_CLIENT_ID is empty: the pages then show no button.
 */
class SsoClient
{
    private const SESSION_KEY = 'sso_oauth';

    public function __construct(
        private readonly HttpClientInterface $http,
        private readonly CacheInterface $cache,
        #[Autowire('%env(SSO_ISSUER)%')]
        private readonly string $issuer,
        #[Autowire('%env(SSO_CLIENT_ID)%')]
        private readonly string $clientId,
        #[Autowire('%env(SSO_NAME)%')]
        private readonly string $name,
    ) {
    }

    public function isEnabled(): bool
    {
        return '' !== $this->issuer && '' !== $this->clientId;
    }

    /** The name the players know the shared account by, as in "Se connecter avec …". */
    public function name(): string
    {
        return $this->name;
    }

    /** @param bool $link whether the account is to be linked to the player signed in, rather than signed in with */
    public function authorizationUrl(SessionInterface $session, string $redirectUri, bool $link = false): string
    {
        $verifier = self::base64Url(random_bytes(48));
        $state = self::base64Url(random_bytes(16));
        $session->set(self::SESSION_KEY, ['verifier' => $verifier, 'state' => $state, 'link' => $link]);

        return $this->endpoints()['authorization_endpoint'].'?'.http_build_query([
            'response_type' => 'code',
            'client_id' => $this->clientId,
            'redirect_uri' => $redirectUri,
            'scope' => 'openid profile email',
            'code_challenge_method' => 'S256',
            'code_challenge' => self::base64Url(hash('sha256', $verifier, true)),
            'state' => $state,
        ]);
    }

    /**
     * @return array{subject: string, email: ?string, username: ?string, name: ?string, link: bool}
     *
     * @throws SsoException when the answer is not the one expected (refused, expired, tampered with)
     */
    public function finish(SessionInterface $session, string $code, string $state, string $redirectUri): array
    {
        $pending = $session->remove(self::SESSION_KEY);
        if (!\is_array($pending) || '' === $state || !hash_equals((string) $pending['state'], $state)) {
            throw new SsoException('La connexion a expiré, recommence.');
        }
        $endpoints = $this->endpoints();
        $response = $this->http->request('POST', $endpoints['token_endpoint'], ['body' => [
            'grant_type' => 'authorization_code',
            'code' => $code,
            'code_verifier' => $pending['verifier'],
            'redirect_uri' => $redirectUri,
            'client_id' => $this->clientId,
        ]]);
        if (200 !== $response->getStatusCode()) {
            throw new SsoException(\sprintf('%s a refusé la connexion.', $this->name));
        }
        $token = (string) ($response->toArray(false)['access_token'] ?? '');
        if ('' === $token) {
            throw new SsoException(\sprintf('%s n’a pas donné d’accès.', $this->name));
        }
        $account = $this->http->request('GET', $endpoints['userinfo_endpoint'], ['auth_bearer' => $token])->toArray(false);
        $subject = (string) ($account['sub'] ?? '');
        if ('' === $subject) {
            throw new SsoException(\sprintf('%s n’a pas donné le compte.', $this->name));
        }

        return [
            'subject' => $subject,
            'email' => self::text($account['email'] ?? null),
            'username' => self::text($account['preferred_username'] ?? null),
            'name' => self::text($account['name'] ?? null),
            'link' => (bool) $pending['link'],
        ];
    }

    /** The state of the sign-in this session started, if any. */
    public function pendingState(SessionInterface $session): ?string
    {
        $pending = $session->get(self::SESSION_KEY);

        return \is_array($pending) ? (string) $pending['state'] : null;
    }

    /**
     * The sign-in this session started, claimed by its state when it was finished elsewhere (the Android
     * app signs in with the provider in the phone's browser, see AppHandoff): whether it was to link the
     * account, or null when the session started none with this state.
     */
    public function claim(SessionInterface $session, string $state): ?bool
    {
        $pending = $session->get(self::SESSION_KEY);
        if (!\is_array($pending) || '' === $state || !hash_equals((string) $pending['state'], $state)) {
            return null;
        }
        $session->remove(self::SESSION_KEY);

        return (bool) $pending['link'];
    }

    /**
     * The provider's endpoints, from its discovery document (kept a day).
     *
     * @return array{authorization_endpoint: string, token_endpoint: string, userinfo_endpoint: string}
     */
    private function endpoints(): array
    {
        $issuer = rtrim($this->issuer, '/');

        return $this->cache->get('sso_discovery_'.hash('xxh128', $issuer), function (ItemInterface $item) use ($issuer): array {
            $item->expiresAfter(86400);
            $document = $this->http->request('GET', $issuer.'/.well-known/openid-configuration')->toArray();
            if (rtrim((string) ($document['issuer'] ?? ''), '/') !== $issuer) {
                throw new SsoException('Le fournisseur d’identité n’est pas celui attendu.');
            }
            $endpoints = [];
            foreach (['authorization_endpoint', 'token_endpoint', 'userinfo_endpoint'] as $key) {
                $endpoints[$key] = (string) ($document[$key] ?? throw new SsoException('Le fournisseur d’identité est mal configuré.'));
            }

            return $endpoints;
        });
    }

    private static function text(mixed $value): ?string
    {
        return \is_string($value) && '' !== trim($value) ? trim($value) : null;
    }

    private static function base64Url(string $bytes): string
    {
        return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
    }
}
