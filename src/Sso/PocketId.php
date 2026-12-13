<?php

namespace App\Sso;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\String\UnicodeString;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * The admin API of the server's Pocket ID (the provider behind SsoClient): an invited friend's account is
 * made there by the app, in the players' group, then opened once with a one-time link for them to add
 * their passkey. The API key (POCKET_ID_API_KEY) needs the scopes users:read, users:write and
 * users:login-codes.
 */
class PocketId
{
    /** How long the one-time link to add the passkey works. */
    private const LINK_TTL = '1h';

    public function __construct(
        private readonly HttpClientInterface $http,
        #[Autowire('%env(SSO_ISSUER)%')]
        private readonly string $issuer,
        #[Autowire('%env(POCKET_ID_API_KEY)%')]
        private readonly string $apiKey,
        #[Autowire('%env(POCKET_ID_GROUP_ID)%')]
        private readonly string $groupId,
    ) {
    }

    public function isEnabled(): bool
    {
        return '' !== $this->issuer && '' !== $this->apiKey;
    }

    /**
     * Makes the account and returns its id: the "sub" it will sign in with.
     *
     * @throws PocketIdException with "email" or "username" as property when one is taken there
     */
    public function createUser(string $pseudo, string $email): string
    {
        $username = self::username($pseudo);
        for ($n = 1; ; ++$n) {
            $candidate = 1 === $n ? $username : mb_substr($username, 0, 46).$n;
            try {
                $user = $this->call('POST', '/api/admin/users', [
                    'username' => $candidate,
                    'email' => $email,
                    'emailVerified' => false,
                    'firstName' => mb_substr($pseudo, 0, 50),
                    'displayName' => $pseudo,
                    'locale' => 'fr',
                    'userGroupIds' => '' === $this->groupId ? [] : [$this->groupId],
                ]);
            } catch (PocketIdException $e) {
                // Their username there is only made from the pseudo: another number, until one is free.
                if ('username' === $e->property && $n < 9) {
                    continue;
                }
                throw $e;
            }
            if (!\is_string($user['id'] ?? null) || '' === $user['id']) {
                throw new PocketIdException('Pocket ID n’a pas donné l’identifiant du compte.');
            }

            return $user['id'];
        }
    }

    /** A link that signs the account in once, onto its settings, where its passkey is added. */
    public function loginLink(string $userId): string
    {
        $answer = $this->call('POST', '/api/admin/users/'.rawurlencode($userId).'/one-time-access-token', ['ttl' => self::LINK_TTL]);
        if (!\is_string($answer['token'] ?? null)) {
            throw new PocketIdException('Pocket ID n’a pas donné de lien de connexion.');
        }

        return rtrim($this->issuer, '/').'/lc/'.rawurlencode($answer['token']).'?redirect='.rawurlencode('/settings/account');
    }

    /** Whether the account has a passkey yet (null when Pocket ID does not answer). */
    public function hasPasskey(string $userId): ?bool
    {
        try {
            $answer = $this->call('GET', '/api/admin/users/'.rawurlencode($userId).'/webauthn-credentials');
        } catch (PocketIdException) {
            return null;
        }

        return [] !== ($answer['data'] ?? $answer);
    }

    /** The pseudo as Pocket ID takes a username: ASCII letters, digits and . _ - @, starting and ending with a letter or digit. */
    public static function username(string $pseudo): string
    {
        $ascii = strtolower((new UnicodeString($pseudo))->ascii()->toString());
        $name = trim((string) preg_replace('/[^a-z0-9_.@-]+/', '', $ascii), '_.@-');

        return '' === $name ? 'joueur' : mb_substr($name, 0, 48);
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<mixed>
     */
    private function call(string $method, string $path, ?array $body = null): array
    {
        if (!$this->isEnabled()) {
            throw new PocketIdException('Les invitations ne sont pas encore branchées sur Pocket ID (POCKET_ID_API_KEY).');
        }
        try {
            $response = $this->http->request($method, rtrim($this->issuer, '/').$path, array_filter([
                'headers' => ['X-API-Key' => $this->apiKey, 'Accept' => 'application/json'],
                'json' => $body,
                'timeout' => 10,
            ], static fn ($value) => null !== $value));
            $status = $response->getStatusCode();
            $answer = '' === $response->getContent(false) ? [] : $response->toArray(false);
        } catch (ExceptionInterface) {
            throw new PocketIdException('Pocket ID ne répond pas, réessaie dans un instant.');
        }
        if (409 === $status) {
            $message = strtolower(\is_string($answer['error'] ?? null) ? $answer['error'] : '');
            throw new PocketIdException('Déjà pris sur Pocket ID.', str_contains($message, 'email') ? 'email' : (str_contains($message, 'username') ? 'username' : null));
        }
        if (401 === $status || 403 === $status) {
            throw new PocketIdException('Pocket ID refuse la clé d’API du serveur : vérifie POCKET_ID_API_KEY et ses droits.');
        }
        if ($status >= 300) {
            throw new PocketIdException(\sprintf('Pocket ID a répondu %d%s.', $status, \is_string($answer['error'] ?? null) ? ' : '.$answer['error'] : ''));
        }

        return $answer;
    }
}
