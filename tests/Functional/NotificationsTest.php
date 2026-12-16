<?php

namespace App\Tests\Functional;

use App\Entity\User;
use App\Lichess\LichessApi;
use App\Entity\SentNotification;
use App\Notification\ChallengeNotifier;
use App\Notification\Notice;
use App\Notification\Notifier;
use App\Notification\PushSender;
use App\Notification\TurnWatcher;
use App\Play\PlannedMoves;
use App\Player\People;
use App\Repository\PlannedMoveRepository;
use App\Repository\PushDeviceRepository;
use App\Repository\SentNotificationRepository;
use App\Repository\UserRepository;
use Psr\Log\NullLogger;
use App\Tests\Lichess\FakeLichess;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\JsonMockResponse;
use Symfony\Component\HttpClient\Response\MockResponse;

/** The phones to notify, and « À toi de jouer ». */
final class NotificationsTest extends WebTestCase
{
    private const APP = 'HortusChess/1.0.80; Hotwire Native Android; bridge-components: [haptics diagnostic update notifications]';

    private const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

    /** The public key of the test VAPID key (.env.test). */
    private const VAPID_PUBLIC = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';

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

    public function testWithoutFirebaseTheTestOfAnAndroidPhoneSaysSo(): void
    {
        $this->signIn();
        $this->postJson('/api/notifications/appareil', ['token' => 'fcm-token-test-'.str_repeat('d', 30)]);
        $this->postJson('/api/notifications/test', []);
        self::assertResponseStatusCodeSame(503);
        self::assertStringContainsString('FIREBASE_SERVICE_ACCOUNT est vide', json_decode((string) $this->client->getResponse()->getContent(), true)['error']);
        $this->client->request('GET', '/deconnexion');
    }

    public function testInABrowserTheProfileOffersTheWebAppsNotifications(): void
    {
        $this->signIn();
        $this->client->request('GET', '/profil');
        self::assertSelectorExists('[data-controller="web-push"][data-web-push-register-value="true"][data-web-push-key-value="'.self::VAPID_PUBLIC.'"]');
        self::assertSelectorExists('a[data-controller="web-push"][hidden] [data-web-push-target="meta"]');
        self::assertSelectorExists('a.hide-installed[href$="/hortus-chess.apk"]');

        // In the Android app: its own notifications, not the web's.
        $this->client->request('GET', '/profil', server: ['HTTP_USER_AGENT' => self::APP]);
        self::assertSelectorNotExists('[data-controller="web-push"]');
    }

    public function testOnAnIphoneTheProfileAndThePortalSayHowToInstallTheWebApp(): void
    {
        $this->client->request('GET', '/', server: ['HTTP_USER_AGENT' => self::IPHONE]);
        self::assertSelectorTextContains('.hide-installed .install-help', 'Sur l’écran d’accueil');
        self::assertSelectorNotExists('a[href$="/hortus-chess.apk"]');
        self::assertSelectorExists('link[rel="apple-touch-icon"][href="/icon-180.png"]');

        $this->signIn();
        $this->client->request('GET', '/profil', server: ['HTTP_USER_AGENT' => self::IPHONE]);
        self::assertSelectorTextContains('.row.hide-installed', 'Appli iPhone');
        self::assertSelectorNotExists('a[href$="/hortus-chess.apk"]');
    }

    public function testTheBrowsersSubscriptionIsRegisteredThenForgottenOnSignOut(): void
    {
        $this->signIn();
        $endpoint = 'https://web.push.apple.com/QG'.str_repeat('x', 40);
        $subscription = ['endpoint' => $endpoint, 'expirationTime' => null, 'keys' => [
            'p256dh' => 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
            'auth' => 'BTBZMqHH6r4Tts7J_aSIgg',
        ]];
        $this->postJson('/api/notifications/navigateur', $subscription);
        self::assertResponseIsSuccessful();
        $devices = self::getContainer()->get(PushDeviceRepository::class);
        $device = $devices->findOneBy(['token' => $endpoint]);
        self::assertNotNull($device);
        self::assertTrue($device->isWeb());
        self::assertSame('BTBZMqHH6r4Tts7J_aSIgg', $device->getAuth());

        $this->client->request('GET', '/deconnexion');
        self::assertNull($devices->findOneBy(['token' => $endpoint]));
    }

    public function testASubscriptionElsewhereThanAPushServiceIsRefused(): void
    {
        $this->signIn();
        $keys = ['p256dh' => 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'auth' => 'BTBZMqHH6r4Tts7J_aSIgg'];
        $this->postJson('/api/notifications/navigateur', ['endpoint' => 'https://169.254.169.254/latest/meta-data', 'keys' => $keys]);
        self::assertResponseStatusCodeSame(400);
        $this->postJson('/api/notifications/navigateur', ['endpoint' => 'https://web.push.apple.com/QGabc', 'keys' => ['p256dh' => 'court', 'auth' => 'court']]);
        self::assertResponseStatusCodeSame(400);
    }

    public function testItIsYourTurnOnceAPositionAndAChallengeOnce(): void
    {
        $container = self::getContainer();
        $em = $container->get(EntityManagerInterface::class);
        $em->createQuery('DELETE FROM '.SentNotification::class.' s')->execute();
        $demo = $container->get(UserRepository::class)->findOneByUsername('demo');
        $container->get(PushDeviceRepository::class)->register($demo, 'fcm-token-turn-'.str_repeat('b', 30));

        /** @var list<Notice> $sent */
        $sent = [];
        $watcher = $this->watcher($this->push($sent), $container->get(PlannedMoves::class));

        self::assertSame(2, $watcher->round());
        self::assertSame(0, $watcher->round(), 'The same position, the same challenge, are not notified twice.');
        self::assertCount(2, $sent);
        self::assertSame('À toi de jouer', $sent[0]->title);
        self::assertSame('Margot a joué. Il te reste 2 j.', $sent[0]->body);
        self::assertSame('/jouer/en-ligne/partie/'.FakeLichess::PLAYING['gameId'], $sent[0]->path);
        self::assertSame('game-corresp1', $sent[0]->tag);
        self::assertSame('Nouveau défi', $sent[1]->title);
        self::assertSame('Margot te défie : 3 j par coup, partie amicale.', $sent[1]->body);
        self::assertSame('/notifications', $sent[1]->path);

        // Both in the inbox, new until the page is opened.
        $demo = $container->get(UserRepository::class)->findOneByUsername('demo');
        self::assertSame(2, $container->get(SentNotificationRepository::class)->countUnread($demo));
        $this->signIn();
        $this->client->request('GET', '/');
        self::assertSelectorTextContains('a[href="/notifications"] .dot-count', '3', 'The two notices, and the friend request waiting.');
        $this->client->request('GET', '/notifications');
        self::assertResponseIsSuccessful();
        self::assertSelectorTextContains('#received-title', 'Défis reçus');
        self::assertSelectorExists('form[action="/jouer/en-ligne/defi/chalin01/accepter"]');
        self::assertSelectorTextContains('#requests-title', 'Demandes d’ami');
        self::assertCount(2, $this->client->getCrawler()->filter('.notice-row.is-new'));
        $this->client->request('GET', '/notifications');
        self::assertCount(0, $this->client->getCrawler()->filter('.notice-row.is-new'));
        self::assertCount(2, $this->client->getCrawler()->filter('.notice-row'));
        // Read: only the friend request counts still, until answered.
        $this->client->request('GET', '/');
        self::assertSelectorTextContains('a[href="/notifications"] .dot-count', '1');
    }

    public function testThePlanIsSavedFromTheGamesPage(): void
    {
        $this->signIn();
        $this->postJson('/jouer/en-ligne/partie/corresp1/prevus', ['moves' => [
            ['ply' => 2, 'position' => explode(' ', FakeLichess::PLAYING['fen'])[0], 'uci' => 'g1f3', 'label' => 'Cf3 si e5'],
            ['ply' => 4, 'position' => null, 'uci' => 'f1c4', 'label' => 'Fc4 quoi qu’il joue'],
        ]]);
        self::assertResponseIsSuccessful();
        $this->client->request('GET', '/jouer/en-ligne/partie/corresp1/prevus');
        $moves = json_decode((string) $this->client->getResponse()->getContent(), true)['moves'];
        self::assertSame(['g1f3', 'f1c4'], array_column($moves, 'uci'));
        self::assertNull($moves[1]['position']);

        $this->postJson('/jouer/en-ligne/partie/corresp1/prevus', ['moves' => [['ply' => 3, 'position' => null, 'uci' => 'roi']]]);
        self::assertResponseStatusCodeSame(400);
        $this->postJson('/jouer/en-ligne/partie/corresp1/prevus', ['moves' => []]);
        self::assertSame([], json_decode((string) $this->client->getResponse()->getContent(), true)['moves']);
    }

    public function testAPlannedMoveIsPlayedWhenTheTurnComesAndOneOffTheLineIsForgotten(): void
    {
        $container = self::getContainer();
        $em = $container->get(EntityManagerInterface::class);
        $demo = $container->get(UserRepository::class)->findOneByUsername('demo');
        $container->get(PushDeviceRepository::class)->register($demo, 'fcm-token-plan-'.str_repeat('c', 30));
        $planned = $container->get(PlannedMoveRepository::class);

        $sent = [];
        $plannedMoves = new PlannedMoves($container->get(LichessApi::class), $planned, $this->push($sent), $em, $container->get(People::class));
        // Nf3 after ...e5 (this very position), a move for a position the game never reached, and one further on.
        $plannedMoves->replace($demo, 'corresp1', [
            ['ply' => 2, 'position' => 'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR', 'uci' => 'd1h5', 'label' => 'Dh5 si Fc4'],
            ['ply' => 2, 'position' => explode(' ', FakeLichess::PLAYING['fen'])[0], 'uci' => 'g1f3', 'label' => 'Cf3 si e5'],
            ['ply' => 4, 'position' => null, 'uci' => 'f1c4', 'label' => 'Fc4 quoi qu’il joue'],
        ]);
        // The other notices (the challenge received) on phones of their own.
        $others = [];
        $watcher = $this->watcher($this->push($others), $plannedMoves);
        FakeLichess::$posted = [];

        $watcher->round();
        self::assertSame(['/api/board/game/corresp1/move/g1f3'], array_column(FakeLichess::$posted, 'path'));
        self::assertCount(1, $sent, 'The move played, and no « À toi de jouer » for it.');
        self::assertSame('Coup prévu joué', $sent[0]->title);
        self::assertSame('Contre Margot : Cf3 si e5, comme tu l’avais prévu.', $sent[0]->body);
        // The moves of this point of the game are gone; the one further on is kept.
        self::assertSame([4], array_map(static fn ($move) => $move->getPly(), $planned->forGame($demo, 'corresp1')));
        $demo = $container->get(UserRepository::class)->findOneByUsername('demo'); // the watch let go of it
        // The opponent plays something that was not foreseen: what was planned further on goes as well.
        $plannedMoves->replace($demo, 'corresp1', [
            ['ply' => 2, 'position' => 'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR', 'uci' => 'd1h5', 'label' => 'si 1…Cc6, 2.Dh5'],
            ['ply' => 4, 'position' => 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R', 'uci' => 'f1b5', 'label' => 'si 2…Cc6, 3.Fb5'],
        ]);
        FakeLichess::$posted = [];
        self::assertSame([], $plannedMoves->play($demo, [FakeLichess::PLAYING]));
        self::assertSame([], FakeLichess::$posted);
        self::assertSame([], $planned->forGame($demo, 'corresp1'));

        // The player has just moved, and the list of games does not know it yet: the new plan is left alone.
        $plannedMoves->replace($demo, 'corresp1', [['ply' => 3, 'position' => null, 'uci' => 'f1c4', 'label' => 'Fc4 quoi qu’il joue']]);
        self::assertSame([], $plannedMoves->play($demo, [['color' => 'black'] + FakeLichess::PLAYING]));
        self::assertCount(1, $planned->forGame($demo, 'corresp1'));
        $plannedMoves->replace($demo, 'corresp1', []);
    }

    public function testAGameWithAClockIsNeverTold(): void
    {
        $sent = [];
        $demo = $this->watched('fcm-token-clock-');
        $lichess = $this->lichess(array_map(
            static fn (string $speed): array => ['gameId' => 'game'.substr($speed, 0, 4), 'speed' => $speed] + FakeLichess::PLAYING,
            ['bullet', 'blitz', 'rapid', 'classical'],
        ), [FakeLichess::CHALLENGE_IN]);

        $this->watcher($this->push($sent), self::getContainer()->get(PlannedMoves::class), $lichess)->watch($demo);
        self::assertSame(['Nouveau défi'], array_column($sent, 'title'), 'The challenges are still told.');
    }

    public function testOpeningTheGameReadsItsNoticesAndClearsThePhones(): void
    {
        $container = self::getContainer();
        $demo = $this->watched('fcm-token-seen-');
        $inbox = $container->get(SentNotificationRepository::class);
        $inbox->remember($demo, 'turn:corresp1:a', new Notice('À toi de jouer', 'Margot a joué.', '/jouer/en-ligne/partie/corresp1', 'turn', 'game-corresp1'));
        $inbox->remember($demo, 'challenge-answer:corresp1', new Notice('Défi accepté', 'Margot a accepté.', '/jouer/en-ligne/partie/corresp1', 'challenge', 'challenge-corresp1'));
        $inbox->remember($demo, 'turn:corresp2:a', new Notice('À toi de jouer', 'Nadia a joué.', '/jouer/en-ligne/partie/corresp2', 'turn', 'game-corresp2'));

        $sent = $withdrawn = [];
        (new Notifier($inbox, $this->push($sent, $withdrawn), new NullLogger(), $container->get(EntityManagerInterface::class)))->gameSeen($demo, 'corresp1');
        self::assertSame(1, $inbox->countUnread($demo), 'The other game still waits.');
        self::assertEqualsCanonicalizing(['game-corresp1', 'challenge-corresp1'], $withdrawn);

        // The game's page says it through the server, without a word on the notices of the others.
        $this->signIn();
        $this->client->request('GET', '/jouer/en-ligne/partie/corresp2');
        self::assertSelectorExists('[data-online-game-seen-url-value="/jouer/en-ligne/partie/corresp2/vue"]');
        $this->postJson('/jouer/en-ligne/partie/corresp2/vue', ['position' => null]);
        self::assertResponseIsSuccessful();
        self::assertSame(0, $inbox->countUnread($demo));
        $this->postJson('/jouer/en-ligne/partie/corresp2/vue', ['position' => 'n’importe quoi']);
        self::assertResponseStatusCodeSame(400);
    }

    public function testAMoveSeenOnTheBoardIsNotTold(): void
    {
        $demo = $this->watched('fcm-token-board-');
        $this->signIn();
        $this->postJson('/jouer/en-ligne/partie/corresp1/vue', ['position' => explode(' ', FakeLichess::PLAYING['fen'])[0]]);
        self::assertResponseIsSuccessful();

        $sent = [];
        $container = self::getContainer();
        $demo = $container->get(UserRepository::class)->findOneByUsername('demo');
        $this->watcher($this->push($sent), $container->get(PlannedMoves::class))->watch($demo);
        self::assertSame(['Nouveau défi'], array_column($sent, 'title'));
        self::assertSame([], array_filter($container->get(SentNotificationRepository::class)->inbox($demo), static fn ($notice) => 'turn' === $notice->getKind()));

        // Another position of the same game is told again, and only the last one seen is kept.
        $seen = $container->get(SentNotificationRepository::class);
        $seen->rememberSeen($demo, 'corresp1', '8/8/8/8/8/8/8/K6k w - - 0 1');
        self::assertTrue($seen->wasSeen($demo, 'corresp1', '8/8/8/8/8/8/8/K6k'));
        self::assertFalse($seen->wasSeen($demo, 'corresp1', FakeLichess::PLAYING['fen']));
    }

    public function testATurnPlayedElsewhereIsReadButNotWhenLichessIsSilent(): void
    {
        $container = self::getContainer();
        $demo = $this->watched('fcm-token-else-');
        $inbox = $container->get(SentNotificationRepository::class);
        foreach (['corresp1', 'corresp2', 'finished'] as $game) {
            $inbox->remember($demo, 'turn:'.$game.':a', new Notice('À toi de jouer', 'Margot a joué.', '/jouer/en-ligne/partie/'.$game, 'turn', 'game-'.$game));
        }
        $sent = $withdrawn = [];
        $push = $this->push($sent, $withdrawn);

        $this->watcher($push, $container->get(PlannedMoves::class), $this->lichess(null))->watch($demo);
        self::assertSame(3, $inbox->countUnread($demo), 'Lichess out of reach says nothing of the games.');

        // corresp1 still waits for the player, corresp2 was played on lichess.org, the last one is over.
        $lichess = $this->lichess([FakeLichess::PLAYING, ['gameId' => 'corresp2', 'isMyTurn' => false] + FakeLichess::PLAYING]);
        $this->watcher($push, $container->get(PlannedMoves::class), $lichess)->watch($demo);
        self::assertEqualsCanonicalizing(['game-corresp2', 'game-finished'], $withdrawn);
        self::assertSame([], array_filter($inbox->unread($demo), static fn ($notice) => null !== $notice->getPath() && !str_ends_with($notice->getPath(), 'corresp1')));
    }

    public function testTheWordsOfAnUnusualGame(): void
    {
        $start = TurnWatcher::notice(['gameId' => 'abcdefgh', 'hasMoved' => false, 'secondsLeft' => 600], self::getContainer()->get(People::class)->ofLichess(['ai' => 3])->name);
        self::assertSame('Ta partie contre Stockfish niveau 3 commence. Il te reste 10 min.', $start->body);
        self::assertSame('5 h', TurnWatcher::duration(5 * 3600 + 59));
        self::assertNotSame(TurnWatcher::key(FakeLichess::PLAYING), TurnWatcher::key(['lastMove' => 'g1f3'] + FakeLichess::PLAYING));
    }

    /**
     * A push sender that keeps what it sends.
     *
     * @param list<Notice> $sent
     * @param list<string> $withdrawn the tags taken back
     */
    private function push(array &$sent, array &$withdrawn = []): PushSender
    {
        $push = self::createStub(PushSender::class);
        $push->method('isEnabled')->willReturn(true);
        $push->method('send')->willReturnCallback(static function (User $player, Notice $notice) use (&$sent): int {
            $sent[] = $notice;

            return 1;
        });
        $push->method('withdraw')->willReturnCallback(static function (User $player, string $tag) use (&$withdrawn): void {
            $withdrawn[] = $tag;
        });

        return $push;
    }

    /** The demo player with an empty inbox and a phone to notify. */
    private function watched(string $token): User
    {
        $container = self::getContainer();
        $container->get(EntityManagerInterface::class)->createQuery('DELETE FROM '.SentNotification::class.' s')->execute();
        $demo = $container->get(UserRepository::class)->findOneByUsername('demo');
        $container->get(PushDeviceRepository::class)->register($demo, $token.str_repeat('e', 30));

        return $demo;
    }

    /**
     * Lichess with these games and challenges; out of reach with null.
     *
     * @param list<array<string, mixed>>|null $playing
     * @param list<array<string, mixed>>      $challenges
     */
    private function lichess(?array $playing, array $challenges = []): LichessApi
    {
        return new LichessApi(new MockHttpClient(static fn (string $method, string $url): MockResponse => match (true) {
            null === $playing => new MockResponse('', ['http_code' => 503]),
            str_contains($url, '/api/account/playing') => new JsonMockResponse(['nowPlaying' => $playing]),
            str_contains($url, '/api/challenge') => new JsonMockResponse(['in' => $challenges, 'out' => []]),
            default => new MockResponse('', ['http_code' => 404]),
        }));
    }

    private function watcher(PushSender $push, PlannedMoves $plannedMoves, ?LichessApi $lichess = null): TurnWatcher
    {
        $container = self::getContainer();
        $notifier = new Notifier($container->get(SentNotificationRepository::class), $push, new NullLogger(), $container->get(EntityManagerInterface::class));

        return new TurnWatcher(
            $lichess ?? $container->get(LichessApi::class),
            $container->get(PushDeviceRepository::class),
            $notifier,
            new ChallengeNotifier($notifier, $container->get(LichessApi::class), $container->get(UserRepository::class), $container->get(SentNotificationRepository::class)),
            $container->get(EntityManagerInterface::class),
            $plannedMoves,
            $container->get(PlannedMoveRepository::class),
            $container->get(SentNotificationRepository::class),
            $container->get(People::class),
        );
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
