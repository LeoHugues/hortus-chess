<?php

namespace App\Tests\Unit\Notification;

use App\Entity\PushDevice;
use App\Entity\User;
use App\Notification\Notice;
use App\Notification\PushSender;
use App\Repository\PushDeviceRepository;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\JsonMockResponse;
use Symfony\Component\HttpClient\Response\MockResponse;

/** Firebase Cloud Messaging, as the HTTP v1 API answers. */
final class PushSenderTest extends TestCase
{
    public function testWithoutAKeyNothingIsSent(): void
    {
        $sender = new PushSender(new MockHttpClient([]), new ArrayAdapter(), self::createStub(PushDeviceRepository::class), new NullLogger(), '');
        self::assertFalse($sender->isEnabled());
        self::assertStringContainsString('vide', (string) $sender->problem());
        self::assertSame(0, $sender->send(new User(), $this->notice()));
    }

    public function testAWrongKeyTurnsTheNotificationsOffWithoutBreakingAnything(): void
    {
        $sender = new PushSender(new MockHttpClient([]), new ArrayAdapter(), self::createStub(PushDeviceRepository::class), new NullLogger(), 'pas du json');
        self::assertFalse($sender->isEnabled());
        self::assertStringContainsString('illisible (11 caractères reçus)', (string) $sender->problem());
    }

    public function testSignsInToGoogleOnceThenSendsADataMessageToEveryPhone(): void
    {
        $requests = [];
        $http = new MockHttpClient(function (string $method, string $url, array $options) use (&$requests) {
            $requests[] = ['url' => $url, 'options' => $options];

            return str_contains($url, 'oauth2')
                ? new JsonMockResponse(['access_token' => 'acces-google', 'expires_in' => 3599])
                : new JsonMockResponse(['name' => 'projects/hortus/messages/1']);
        });
        $player = new User();
        $devices = self::createStub(PushDeviceRepository::class);
        $devices->method('ofPlayer')->willReturn([new PushDevice($player, 'telephone-1'), new PushDevice($player, 'telephone-2')]);
        $sender = new PushSender($http, new ArrayAdapter(), $devices, new NullLogger(), base64_encode($this->serviceAccount()));

        self::assertTrue($sender->isEnabled());
        self::assertNull($sender->problem());
        self::assertSame(2, $sender->send($player, $this->notice()));

        self::assertCount(3, $requests, 'One sign-in, two messages.');
        self::assertStringContainsString('grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer', (string) $requests[0]['options']['body']);
        self::assertSame('https://fcm.googleapis.com/v1/projects/hortus/messages:send', $requests[1]['url']);
        self::assertContains('Authorization: Bearer acces-google', $requests[1]['options']['headers']);
        $message = json_decode((string) $requests[1]['options']['body'], true)['message'];
        self::assertSame('telephone-1', $message['token']);
        self::assertSame(['title' => 'À toi de jouer', 'body' => 'Margot a joué.', 'path' => '/jouer/en-ligne/partie/abcdefgh', 'channel' => 'turn', 'tag' => 'game-abcdefgh'], $message['data']);
        self::assertSame('high', $message['android']['priority']);
        self::assertArrayNotHasKey('notification', $message, 'Data only: the app shows it itself.');
    }

    public function testAnUninstalledAppsPhoneIsForgotten(): void
    {
        $http = new MockHttpClient(static fn (string $method, string $url) => str_contains($url, 'oauth2')
            ? new JsonMockResponse(['access_token' => 'acces-google', 'expires_in' => 3599])
            : new MockResponse(json_encode(['error' => ['code' => 404, 'status' => 'NOT_FOUND', 'details' => [['errorCode' => 'UNREGISTERED']]]]), ['http_code' => 404]));
        $player = new User();
        $devices = $this->createMock(PushDeviceRepository::class);
        $devices->method('ofPlayer')->willReturn([new PushDevice($player, 'telephone-parti')]);
        $devices->expects(self::once())->method('forget')->with('telephone-parti');
        $sender = new PushSender($http, new ArrayAdapter(), $devices, new NullLogger(), $this->serviceAccount());

        self::assertSame(0, $sender->send($player, $this->notice()));
    }

    private function notice(): Notice
    {
        return new Notice('À toi de jouer', 'Margot a joué.', '/jouer/en-ligne/partie/abcdefgh', 'turn', 'game-abcdefgh');
    }

    /** A service account key like Firebase's, with a key made for the test. */
    private function serviceAccount(): string
    {
        $options = ['private_key_bits' => 2048, 'private_key_type' => \OPENSSL_KEYTYPE_RSA];
        // On Windows, PHP's OpenSSL needs to be told where its configuration is.
        $config = \dirname(\PHP_BINARY).'/extras/ssl/openssl.cnf';
        $options += is_file($config) ? ['config' => $config] : [];
        $key = openssl_pkey_new($options);
        if (false === $key) {
            self::markTestSkipped('OpenSSL cannot make a key here.');
        }
        openssl_pkey_export($key, $pem, null, $options);

        return (string) json_encode([
            'type' => 'service_account',
            'project_id' => 'hortus',
            'private_key' => $pem,
            'client_email' => 'firebase-adminsdk@hortus.iam.gserviceaccount.com',
            'token_uri' => 'https://oauth2.googleapis.com/token',
        ]);
    }
}
