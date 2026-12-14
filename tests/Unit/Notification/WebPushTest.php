<?php

namespace App\Tests\Unit\Notification;

use App\Entity\PushDevice;
use App\Entity\User;
use App\Notification\Notice;
use App\Notification\WebPushCrypto;
use App\Notification\WebPushSender;
use App\Repository\PushDeviceRepository;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/** Web Push: the message encrypted for the browser (RFC 8291), the VAPID signature (RFC 8292), the sending. */
final class WebPushTest extends TestCase
{
    /** The keys of RFC 8291's example (appendix A). */
    public const SERVER_KEY = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw';
    private const SERVER_PUBLIC = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
    private const BROWSER_KEY = 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94';
    private const BROWSER_PUBLIC = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
    private const AUTH = 'BTBZMqHH6r4Tts7J_aSIgg';

    public function testThePublicKeysComeFromThePrivateOnes(): void
    {
        self::assertSame(self::SERVER_PUBLIC, WebPushCrypto::publicKeyOf(self::SERVER_KEY));
        self::assertSame(self::BROWSER_PUBLIC, WebPushCrypto::publicKeyOf(self::BROWSER_KEY));
        $keys = WebPushCrypto::newKeys();
        self::assertSame($keys['public'], WebPushCrypto::publicKeyOf($keys['private']));
        self::assertSame(87, \strlen($keys['public']));
    }

    public function testTheMessageIsTheOneOfTheRfc(): void
    {
        $keys = WebPushCrypto::keys(
            WebPushCrypto::decode('kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs'),
            WebPushCrypto::decode(self::AUTH),
            WebPushCrypto::decode(self::BROWSER_PUBLIC),
            WebPushCrypto::decode(self::SERVER_PUBLIC),
            WebPushCrypto::decode('DGv6ra1nlYgDCS1FRnbzlw'),
        );
        self::assertSame('oIhVW04MRdy2XN9CiKLxTg', WebPushCrypto::encode($keys['cek']));
        self::assertSame('4h_95klXJ5E_qnoN', WebPushCrypto::encode($keys['nonce']));

        $body = WebPushCrypto::encrypt('When I grow up, I want to be a watermelon', self::BROWSER_PUBLIC, self::AUTH, WebPushCrypto::decode('DGv6ra1nlYgDCS1FRnbzlw'), self::SERVER_KEY);
        self::assertSame(
            'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
            WebPushCrypto::encode($body),
        );
    }

    public function testAMessageWithRandomKeysOpensWithTheBrowsersKey(): void
    {
        $body = WebPushCrypto::encrypt('{"title":"À toi de jouer"}', self::BROWSER_PUBLIC, self::AUTH);
        self::assertSame('{"title":"À toi de jouer"}', self::open($body));
    }

    public function testTheVapidSignatureIsAValidEs256Jwt(): void
    {
        $header = WebPushCrypto::vapidAuthorization('https://web.push.apple.com/QGabc?x=1', self::SERVER_KEY, 'https://chess.example.test', 1_000_000);
        self::assertMatchesRegularExpression('/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k='.self::SERVER_PUBLIC.'$/', $header);
        preg_match('/t=([\w-]+)\.([\w-]+)\.([\w-]+)/', $header, $jwt);
        self::assertSame(['typ' => 'JWT', 'alg' => 'ES256'], json_decode(WebPushCrypto::decode($jwt[1]), true));
        self::assertSame(['aud' => 'https://web.push.apple.com', 'exp' => 1_043_200, 'sub' => 'https://chess.example.test'], json_decode(WebPushCrypto::decode($jwt[2]), true));

        $signature = WebPushCrypto::decode($jwt[3]);
        self::assertSame(64, \strlen($signature));
        $integer = static function (string $bytes): string {
            $bytes = ltrim($bytes, "\x00");
            $bytes = \ord($bytes[0]) >= 0x80 ? "\x00".$bytes : $bytes;

            return "\x02".\chr(\strlen($bytes)).$bytes;
        };
        $sequence = $integer(substr($signature, 0, 32)).$integer(substr($signature, 32));
        $publicKey = self::pem('PUBLIC KEY', hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200').WebPushCrypto::decode(self::SERVER_PUBLIC));
        self::assertSame(1, openssl_verify($jwt[1].'.'.$jwt[2], "\x30".\chr(\strlen($sequence)).$sequence, $publicKey, \OPENSSL_ALGO_SHA256));
    }

    public function testOnlyTheKnownPushServicesAreAddressed(): void
    {
        self::assertTrue(WebPushSender::isPushService('https://web.push.apple.com/QGabc'));
        self::assertTrue(WebPushSender::isPushService('https://fcm.googleapis.com/fcm/send/abc:def'));
        self::assertTrue(WebPushSender::isPushService('https://updates.push.services.mozilla.com/wpush/v2/abc'));
        self::assertTrue(WebPushSender::isPushService('https://wns2-par02p.notify.windows.com/w/?token=abc'));
        self::assertFalse(WebPushSender::isPushService('http://web.push.apple.com/QGabc'));
        self::assertFalse(WebPushSender::isPushService('https://web.push.apple.com.evil.test/QGabc'));
        self::assertFalse(WebPushSender::isPushService('https://localhost/push.apple.com'));
        self::assertFalse(WebPushSender::isPushService('https://169.254.169.254/'));
    }

    public function testSendsTheNoticeEncryptedAndSigned(): void
    {
        $requests = [];
        $http = new MockHttpClient(static function (string $method, string $url, array $options) use (&$requests) {
            $requests[] = ['method' => $method, 'url' => $url, 'options' => $options];

            return new MockResponse('', ['http_code' => 201]);
        });
        $sender = new WebPushSender($http, self::createStub(PushDeviceRepository::class), new NullLogger(), self::SERVER_KEY, 'https://chess.example.test');
        self::assertSame(self::SERVER_PUBLIC, $sender->publicKey());

        self::assertTrue($sender->send($this->iphone(), $this->notice()));
        self::assertCount(1, $requests);
        self::assertSame('POST', $requests[0]['method']);
        self::assertSame('https://web.push.apple.com/QGabc', $requests[0]['url']);
        $headers = implode("\n", $requests[0]['options']['headers']);
        self::assertStringContainsString('Content-Encoding: aes128gcm', $headers);
        self::assertStringContainsString('TTL: 86400', $headers);
        self::assertStringContainsString('Urgency: high', $headers);
        self::assertStringContainsString('Topic: game-abcdefgh', $headers);
        self::assertStringContainsString('Authorization: vapid t=', $headers);
        self::assertSame(
            ['title' => 'À toi de jouer', 'body' => 'Margot a joué.', 'path' => '/jouer/en-ligne/partie/abcdefgh', 'channel' => 'turn', 'tag' => 'game-abcdefgh'],
            json_decode(self::open((string) $requests[0]['options']['body']), true),
        );
    }

    public function testAnUnsubscribedBrowserIsForgotten(): void
    {
        $devices = $this->createMock(PushDeviceRepository::class);
        $devices->expects(self::once())->method('forget')->with('https://web.push.apple.com/QGabc');
        $sender = new WebPushSender(new MockHttpClient(new MockResponse('', ['http_code' => 410])), $devices, new NullLogger(), self::SERVER_KEY, 'https://chess.example.test');
        self::assertFalse($sender->send($this->iphone(), $this->notice()));
    }

    public function testWithoutAKeyNothingIsSent(): void
    {
        $sender = new WebPushSender(new MockHttpClient([]), self::createStub(PushDeviceRepository::class), new NullLogger(), '', 'https://chess.example.test');
        self::assertFalse($sender->isEnabled());
        self::assertNull($sender->publicKey());
        self::assertStringContainsString('VAPID_PRIVATE_KEY est vide', (string) $sender->problem());
        self::assertFalse($sender->send($this->iphone(), $this->notice()));

        $wrong = new WebPushSender(new MockHttpClient([]), self::createStub(PushDeviceRepository::class), new NullLogger(), 'pas une clé', 'https://chess.example.test');
        self::assertFalse($wrong->isEnabled());
        self::assertStringContainsString('illisible', (string) $wrong->problem());
    }

    private function iphone(): PushDevice
    {
        return (new PushDevice(new User(), 'https://web.push.apple.com/QGabc'))->withKeys(self::BROWSER_PUBLIC, self::AUTH);
    }

    private function notice(): Notice
    {
        return new Notice('À toi de jouer', 'Margot a joué.', '/jouer/en-ligne/partie/abcdefgh', 'turn', 'game-abcdefgh');
    }

    /** What the browser does: the message decrypted with its private key (RFC 8291). */
    private static function open(string $body): string
    {
        $salt = substr($body, 0, 16);
        $serverPublic = substr($body, 21, 65);
        $browser = openssl_pkey_get_private(self::pem('EC PRIVATE KEY', hex2bin('30310201010420').WebPushCrypto::decode(self::BROWSER_KEY).hex2bin('a00a06082a8648ce3d030107')));
        $server = openssl_pkey_get_public(self::pem('PUBLIC KEY', hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200').$serverPublic));
        self::assertNotFalse($browser);
        self::assertNotFalse($server);
        $keys = WebPushCrypto::keys((string) openssl_pkey_derive($server, $browser), WebPushCrypto::decode(self::AUTH), WebPushCrypto::decode(self::BROWSER_PUBLIC), $serverPublic, $salt);
        $record = substr($body, 86);
        $plaintext = openssl_decrypt(substr($record, 0, -16), 'aes-128-gcm', $keys['cek'], \OPENSSL_RAW_DATA, $keys['nonce'], substr($record, -16));
        self::assertIsString($plaintext);
        self::assertStringEndsWith("\x02", $plaintext);

        return substr($plaintext, 0, -1);
    }

    private static function pem(string $label, string $der): string
    {
        return "-----BEGIN $label-----\n".chunk_split(base64_encode($der), 64, "\n")."-----END $label-----\n";
    }
}
