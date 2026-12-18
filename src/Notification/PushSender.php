<?php

namespace App\Notification;

use App\Entity\PushDevice;
use App\Entity\User;
use App\Repository\PushDeviceRepository;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Sends the notifications to the players' phones: the web app's (iPhone, browsers) through Web Push
 * (src/Notification/WebPushSender.php), the Android app's through Firebase Cloud Messaging, here.
 *
 * Firebase Cloud Messaging (HTTP v1 API) is the
 * only way Android wakes an app in the background without delay, even asleep (Doze). A job that would ask
 * the server from time to time is put off for hours when the app is seldom opened.
 *
 * The messages carry data only, with a high priority: the app shows them itself (android/…/Push.kt),
 * and not while it is on screen. The server signs in to Google with its service account
 * (FIREBASE_SERVICE_ACCOUNT, a JWT signed with its key), and keeps the access token for most of its hour.
 *
 * Android's are off when FIREBASE_SERVICE_ACCOUNT is empty, the web's when VAPID_PRIVATE_KEY is.
 */
class PushSender
{
    private const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

    /** @var array{project_id: string, client_email: string, private_key: string, token_uri: string}|null */
    private ?array $account;

    /** Why there are no notifications on Android: null when there are. */
    private ?string $problem = null;

    public function __construct(
        private readonly HttpClientInterface $http,
        private readonly CacheInterface $cache,
        private readonly PushDeviceRepository $devices,
        private readonly LoggerInterface $logger,
        #[Autowire('%env(FIREBASE_SERVICE_ACCOUNT)%')]
        string $serviceAccount,
        private readonly WebPushSender $web,
    ) {
        try {
            $this->account = self::readAccount($serviceAccount);
            if (null === $this->account) {
                $this->problem = 'La variable FIREBASE_SERVICE_ACCOUNT est vide sur le serveur : elle n’arrive pas jusqu’à l’application.';
            }
        } catch (\InvalidArgumentException $e) {
            // A wrong key must not take the pages down: no notification, and the reason in the log.
            $this->account = null;
            $this->problem = \sprintf('La clé FIREBASE_SERVICE_ACCOUNT du serveur est illisible (%d caractères reçus) : recopie le fichier JSON en base64.', \strlen(trim($serviceAccount)));
            $this->logger->error($e->getMessage());
        }
    }

    /** Why there are no notifications at all, in a sentence for the player; null when some work. */
    public function problem(): ?string
    {
        return $this->isEnabled() ? null : trim($this->problem.' '.$this->web->problem());
    }

    /** Some notifications work: Android's, the web's, or both. */
    public function isEnabled(): bool
    {
        return null !== $this->account || $this->web->isEnabled();
    }

    /**
     * Why none of these phones can be notified, in a sentence for the player; null when one can.
     *
     * @param list<PushDevice> $devices
     */
    public function problemFor(array $devices): ?string
    {
        foreach ($devices as $device) {
            if ($device->isWeb() ? $this->web->isEnabled() : null !== $this->account) {
                return null;
            }
        }
        if ([] === $devices) {
            return $this->problem();
        }

        return $devices[0]->isWeb() ? $this->web->problem() : $this->problem;
    }

    /** @return int how many of the player's phones their push service took the notice for */
    public function send(User $player, Notice $notice): int
    {
        // The player switched these off (the settings): the inbox keeps them, the phones are left alone.
        if (!NotificationTopic::wanted($player, $notice)) {
            return 0;
        }
        $sent = 0;
        foreach ($this->devices->ofPlayer($player) as $device) {
            $taken = $device->isWeb()
                ? $this->web->send($device, $notice)
                : null !== $this->account && $this->sendTo($device->getToken(), $notice);
            if ($taken) {
                ++$sent;
            }
        }

        return $sent;
    }

    /**
     * Takes a notice back from the player's phones (the game was seen, or played elsewhere). Android only: the
     * app removes it without a word (an app older than that ignores the message). A web push must show something
     * (Safari), so the web app's notices are closed by its pages instead (assets/chess/ui/phoneNotices.ts).
     */
    public function withdraw(User $player, string $tag): void
    {
        if (null === $this->account) {
            return;
        }
        foreach ($this->devices->ofPlayer($player) as $device) {
            if (!$device->isWeb()) {
                // Not urgent: a high priority is for what the player must see.
                $this->message($device->getToken(), ['cancel' => $tag], 'normal', $tag);
            }
        }
    }

    private function sendTo(string $token, Notice $notice): bool
    {
        return $this->message($token, $notice->toData(), 'high', $notice->tag);
    }

    /** @param array<string, string> $data */
    private function message(string $token, array $data, string $priority, string $collapseKey): bool
    {
        \assert(null !== $this->account);
        try {
            $response = $this->http->request('POST', \sprintf('https://fcm.googleapis.com/v1/projects/%s/messages:send', rawurlencode($this->account['project_id'])), [
                'auth_bearer' => $this->accessToken(),
                'json' => ['message' => [
                    'token' => $token,
                    'data' => $data,
                    // A day at most: a turn older than that, the player has seen elsewhere.
                    'android' => ['priority' => $priority, 'ttl' => '86400s', 'collapse_key' => $collapseKey],
                ]],
            ]);
            $status = $response->getStatusCode();
            if (200 === $status) {
                return true;
            }
            $error = $response->toArray(false)['error'] ?? [];
            // The app was uninstalled, or the token renewed: that phone is forgotten.
            if (404 === $status || str_contains((string) json_encode($error), 'UNREGISTERED')) {
                $this->devices->forget($token);
            } else {
                $this->logger->warning('Firebase refused a notification: {status} {error}', ['status' => $status, 'error' => json_encode($error)]);
            }
        } catch (ExceptionInterface $e) {
            $this->logger->warning('Firebase cannot be reached: {message}', ['message' => $e->getMessage()]);
        }

        return false;
    }

    private function accessToken(): string
    {
        \assert(null !== $this->account);
        $account = $this->account;

        return $this->cache->get('fcm_token_'.md5($account['client_email']), function (ItemInterface $item) use ($account): string {
            $now = time();
            $jwt = self::jwt(['alg' => 'RS256', 'typ' => 'JWT'], [
                'iss' => $account['client_email'],
                'scope' => self::SCOPE,
                'aud' => $account['token_uri'],
                'iat' => $now,
                'exp' => $now + 3600,
            ], $account['private_key']);
            $answer = $this->http->request('POST', $account['token_uri'], [
                'body' => ['grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion' => $jwt],
            ])->toArray();
            // Taken again five minutes before Google lets it go.
            $item->expiresAfter(max(60, (int) ($answer['expires_in'] ?? 3600) - 300));

            return (string) $answer['access_token'];
        });
    }

    /**
     * @param array<string, mixed> $header
     * @param array<string, mixed> $claims
     */
    private static function jwt(array $header, array $claims, string $privateKey): string
    {
        $encode = static fn (string $bytes): string => rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
        $input = $encode((string) json_encode($header)).'.'.$encode((string) json_encode($claims));
        if (!openssl_sign($input, $signature, $privateKey, \OPENSSL_ALGO_SHA256)) {
            throw new \RuntimeException('The Firebase service account key cannot sign.');
        }

        return $input.'.'.$encode($signature);
    }

    /**
     * The service account's JSON key, as Firebase gives it, or in base64 (easier to paste in Coolify).
     *
     * @return array{project_id: string, client_email: string, private_key: string, token_uri: string}|null
     */
    private static function readAccount(string $value): ?array
    {
        $value = trim($value);
        if ('' === $value) {
            return null;
        }
        if (!str_starts_with($value, '{')) {
            $value = (string) base64_decode($value, true);
        }
        $account = json_decode($value, true);
        if (!\is_array($account) || !isset($account['project_id'], $account['client_email'], $account['private_key'])) {
            throw new \InvalidArgumentException('FIREBASE_SERVICE_ACCOUNT is not a Firebase service account key (JSON, or JSON in base64).');
        }

        return [
            'project_id' => (string) $account['project_id'],
            'client_email' => (string) $account['client_email'],
            'private_key' => (string) $account['private_key'],
            'token_uri' => (string) ($account['token_uri'] ?? 'https://oauth2.googleapis.com/token'),
        ];
    }
}
