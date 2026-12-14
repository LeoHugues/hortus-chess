<?php

namespace App\Notification;

use App\Entity\PushDevice;
use App\Repository\PushDeviceRepository;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * The notifications of the web app (Web Push): the iPhone, where the site added to the Home Screen is the
 * app (docs/iphone.md), and the browsers of computers. The browser subscribed with the push service of
 * its maker (Apple, Google, Mozilla, Microsoft) and gave the address and keys to the server
 * (assets/controllers/web_push_controller.ts); the server encrypts the notice for it and signs with its
 * VAPID key (src/Notification/WebPushCrypto.php), and the service worker shows it (public/sw.js).
 *
 * No account with anyone: the VAPID key is the server's own (`app:notifications:vapid`).
 * Off when VAPID_PRIVATE_KEY is empty.
 */
class WebPushSender
{
    /**
     * The push services a subscription may point to: the server posts to that address, so not to any.
     */
    private const PUSH_SERVICES = '/^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)(\/|$)/';

    private ?string $privateKey;

    /** Why there are no notifications on the web: null when there are. */
    private ?string $problem = null;

    public function __construct(
        private readonly HttpClientInterface $http,
        private readonly PushDeviceRepository $devices,
        private readonly LoggerInterface $logger,
        #[Autowire('%env(VAPID_PRIVATE_KEY)%')]
        string $privateKey,
        #[Autowire('%env(DEFAULT_URI)%')]
        private readonly string $subject,
    ) {
        $privateKey = trim($privateKey);
        $this->privateKey = null;
        if ('' === $privateKey) {
            $this->problem = 'La variable VAPID_PRIVATE_KEY est vide sur le serveur : les notifications de l’appli web sont coupées.';

            return;
        }
        try {
            WebPushCrypto::publicKeyOf($privateKey);
            $this->privateKey = $privateKey;
        } catch (\InvalidArgumentException $e) {
            $this->problem = 'La clé VAPID_PRIVATE_KEY du serveur est illisible : recopie celle que donne app:notifications:vapid.';
            $this->logger->error($e->getMessage());
        }
    }

    public function isEnabled(): bool
    {
        return null !== $this->privateKey;
    }

    public function problem(): ?string
    {
        return $this->problem;
    }

    /** The key the browsers subscribe with (applicationServerKey); null when off. */
    public function publicKey(): ?string
    {
        return null !== $this->privateKey ? WebPushCrypto::publicKeyOf($this->privateKey) : null;
    }

    public static function isPushService(string $endpoint): bool
    {
        return \strlen($endpoint) <= 512 && 1 === preg_match(self::PUSH_SERVICES, $endpoint);
    }

    /** @return bool whether the push service took the notice */
    public function send(PushDevice $device, Notice $notice): bool
    {
        $endpoint = $device->getToken();
        if (null === $this->privateKey || !$device->isWeb() || !self::isPushService($endpoint)) {
            return false;
        }
        try {
            $body = WebPushCrypto::encrypt((string) json_encode($notice->toData(), \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES), (string) $device->getP256dh(), (string) $device->getAuth());
            $response = $this->http->request('POST', $endpoint, [
                'headers' => [
                    'Authorization' => WebPushCrypto::vapidAuthorization($endpoint, $this->privateKey, $this->subject),
                    'Content-Encoding' => 'aes128gcm',
                    'Content-Type' => 'application/octet-stream',
                    // A day at most, as on Android: a turn older than that, the player has seen elsewhere.
                    'TTL' => '86400',
                    'Urgency' => 'high',
                    // A later notice about the same game replaces this one while it waits.
                    'Topic' => substr(preg_replace('/[^A-Za-z0-9_-]/', '', $notice->tag) ?? '', 0, 32),
                ],
                'body' => $body,
            ]);
            $status = $response->getStatusCode();
            if ($status >= 200 && $status < 300) {
                return true;
            }
            // Unsubscribed (permission withdrawn, app removed from the Home Screen): forgotten.
            if (404 === $status || 410 === $status) {
                $this->devices->forget($endpoint);
            } else {
                $this->logger->warning('A push service refused a notification: {status} {body}', ['status' => $status, 'body' => substr($response->getContent(false), 0, 300)]);
            }
        } catch (ExceptionInterface|\InvalidArgumentException $e) {
            $this->logger->warning('Web push failed: {message}', ['message' => $e->getMessage()]);
        }

        return false;
    }
}
