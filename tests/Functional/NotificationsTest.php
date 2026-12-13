<?php

namespace App\Tests\Functional;

use App\Entity\User;
use App\Lichess\LichessApi;
use App\Notification\Notice;
use App\Notification\PushSender;
use App\Notification\TurnWatcher;
use App\Repository\PushDeviceRepository;
use App\Repository\SentNotificationRepository;
use App\Repository\UserRepository;
use App\Tests\Lichess\FakeLichess;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** The phones to notify, and « À toi de jouer ». */
final class NotificationsTest extends WebTestCase
{
    private const APP = 'HortusChess/1.0.80; Hotwire Native Android; bridge-components: [haptics diagnostic update notifications]';

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        DemoDatabase::ensure(self::getContainer());
    }

    public function testInTheAppEveryPageRegistersThePhoneAndTheProfileShowsTheNotifications(): void
    {
        $this->signIn();
        $this->client->request('GET', '/profil', server: ['HTTP_USER_AGENT' => self::APP]);
        self::assertResponseIsSuccessful();
        self::assertSelectorExists('[data-controller="notifications"][data-notifications-register-value="true"]');
        self::assertSelectorExists('a[data-controller="notifications"] [data-notifications-target="meta"]');

        // In a browser: neither.
        $this->client->request('GET', '/profil');
        self::assertSelectorNotExists('[data-controller="notifications"]');
    }

    public function testThePhoneIsRegisteredThenForgottenOnSignOut(): void
    {
        $this->signIn();
        $token = 'fcm-token-'.str_repeat('a', 40);
        $this->postJson('/api/notifications/appareil', ['token' => $token]);
        self::assertResponseIsSuccessful();
        $devices = self::getContainer()->get(PushDeviceRepository::class);
        self::assertSame('demo', $devices->findOneBy(['token' => $token])?->getPlayer()->getUsername());

        // The same phone again: still one.
        $this->postJson('/api/notifications/appareil', ['token' => $token]);
        self::assertCount(1, $devices->findBy(['token' => $token]));

        $this->client->request('GET', '/deconnexion');
        self::assertNull($devices->findOneBy(['token' => $token]));
    }

    public function testAWrongTokenIsRefused(): void
    {
        $this->signIn();
        $this->postJson('/api/notifications/appareil', ['token' => 'pas un jeton']);
        self::assertResponseStatusCodeSame(400);
    }

    public function testWithoutFirebaseTheTestSaysSo(): void
    {
        $this->signIn();
        $this->postJson('/api/notifications/test', []);
        self::assertResponseStatusCodeSame(503);
        self::assertStringContainsString('FIREBASE_SERVICE_ACCOUNT est vide', json_decode((string) $this->client->getResponse()->getContent(), true)['error']);
    }

    public function testItIsYourTurnOnceAPosition(): void
    {
        $container = self::getContainer();
        $em = $container->get(EntityManagerInterface::class);
        $demo = $container->get(UserRepository::class)->findOneByUsername('demo');
        $container->get(PushDeviceRepository::class)->register($demo, 'fcm-token-turn-'.str_repeat('b', 30));

        /** @var list<Notice> $sent */
        $sent = [];
        $push = self::createStub(PushSender::class);
        $push->method('send')->willReturnCallback(static function (User $player, Notice $notice) use (&$sent): int {
            $sent[] = $notice;

            return 1;
        });
        $watcher = new TurnWatcher($container->get(LichessApi::class), $container->get(PushDeviceRepository::class), $container->get(SentNotificationRepository::class), $push, $em);

        self::assertSame(1, $watcher->round());
        self::assertSame(0, $watcher->round(), 'The same position is not notified twice.');
        self::assertCount(1, $sent);
        self::assertSame('À toi de jouer', $sent[0]->title);
        self::assertSame('Margot a joué. Il te reste 2 j.', $sent[0]->body);
        self::assertSame('/jouer/en-ligne/partie/'.FakeLichess::PLAYING['gameId'], $sent[0]->path);
        self::assertSame('game-corresp1', $sent[0]->tag);
    }

    public function testFastGamesAndTheOpponentsTurnAreLeftOut(): void
    {
        self::assertNotContains('blitz', TurnWatcher::SPEEDS);
        self::assertNotContains('bullet', TurnWatcher::SPEEDS);
        $start = TurnWatcher::notice(['gameId' => 'abcdefgh', 'hasMoved' => false, 'opponent' => ['ai' => 3], 'secondsLeft' => 600]);
        self::assertSame('Ta partie contre Stockfish niveau 3 commence. Il te reste 10 min.', $start->body);
        self::assertSame('5 h', TurnWatcher::duration(5 * 3600 + 59));
        self::assertNotSame(TurnWatcher::key(FakeLichess::PLAYING), TurnWatcher::key(['lastMove' => 'g1f3'] + FakeLichess::PLAYING));
    }

    private function signIn(): void
    {
        $this->client->loginUser(self::getContainer()->get(UserRepository::class)->findOneByUsername('demo'));
    }

    /** @param array<string, mixed> $body */
    private function postJson(string $url, array $body): void
    {
        $this->client->request('GET', '/analyse');
        $token = $this->client->getCrawler()->filter('meta[name="csrf-token"]')->attr('content');
        $this->client->request('POST', $url, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_X_CSRF_TOKEN' => $token], content: json_encode($body));
    }
}
