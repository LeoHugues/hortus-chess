<?php

namespace App\Tests\Functional;

use App\Entity\User;
use App\Lichess\LichessApi;
use App\Play\GameGlance;
use App\Play\GameGlances;
use App\Repository\SentNotificationRepository;
use App\Repository\UserRepository;
use App\Tests\Lichess\FakeLichess;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\JsonMockResponse;
use Symfony\Component\HttpClient\Response\MockResponse;

/** Coming to a game under way: its page is drawn at once with what the server already knows, Lichess is not waited for. */
final class GameArrivalTest extends WebTestCase
{
    /** 1.e4, then 1…e5: the same game, read one move after the other. */
    private const AFTER_E4 = ['fen' => 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 'lastMove' => 'e2e4', 'isMyTurn' => false];

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        DemoDatabase::ensure(self::getContainer());
        self::getContainer()->get('cache.app')->clear();
    }

    public function testAGameOfTheListIsDrawnWithItsPage(): void
    {
        $this->client->loginUser($this->demo());
        $this->client->request('GET', '/jouer/en-ligne/parties', server: ['HTTP_TURBO_FRAME' => 'parties-en-cours']);
        FakeLichess::$asked = [];
        $page = $this->client->request('GET', '/jouer/en-ligne/partie/corresp1');
        self::assertResponseIsSuccessful();
        self::assertSame([], FakeLichess::$asked, 'The page itself asks nothing of Lichess.');

        // The board: every piece, the last move lit, seen from the player's side.
        self::assertSelectorCount(32, '.board-wrap.orientation-white cg-board piece');
        self::assertSelectorCount(2, '.board-wrap cg-board square.last-move');
        self::assertStringContainsString('translate(400%, 300%)', $page->filter('cg-board square.last-move')->last()->attr('style'), 'e5');
        // The players, whose turn it is and for how long; the words the stream would have brought.
        self::assertSelectorTextContains('[data-online-game-target="nameTop"]', 'Margot');
        self::assertSelectorTextSame('[data-online-game-target="ratingTop"]', '1620');
        self::assertSelectorTextSame('[data-online-game-target="clockBottom"]:not([hidden])', '2 j 4 h');
        self::assertSelectorExists('[data-online-game-target="turnChip"]:not([hidden])');
        self::assertSelectorTextContains('[data-online-game-target="status"]', 'À toi de jouer : ton coup sera à confirmer');
        self::assertSelectorTextContains('[data-online-game-target="title"]', 'Différé');
        self::assertSelectorTextContains('[data-online-game-target="rated"]', 'Classée');
        // The page's own code starts from there.
        $glance = json_decode($page->filter('main')->attr('data-online-game-glance-value'), true);
        self::assertSame(['color' => 'white', 'correspondence' => true, 'fen' => FakeLichess::PLAYING['fen'], 'lastMove' => 'e7e5', 'news' => null], $glance);
    }

    public function testAGameNothingIsKnownOfWaitsForItsStream(): void
    {
        $this->client->loginUser($this->demo());
        FakeLichess::$asked = [];
        $page = $this->client->request('GET', '/jouer/en-ligne/partie/corresp1');
        self::assertResponseIsSuccessful();
        self::assertSame([], FakeLichess::$asked);
        self::assertSelectorNotExists('cg-board piece');
        self::assertSelectorTextContains('[data-online-game-target="status"]', 'Connexion à la partie…');
        self::assertNull($page->filter('main')->attr('data-online-game-glance-value'));
        // A page shown again must not be the one of a while ago; the game's own address draws it anew.
        self::assertSelectorExists('meta[name="turbo-cache-control"][content="no-preview"]');
        self::assertSelectorExists('meta[name="turbo-refresh-method"][content="replace"]');
    }

    /** The server read the game before the opponent's move, then after: the page is to play that move, once. */
    public function testTheMoveThePlayerHasNotSeenIsLeftForThePageToPlay(): void
    {
        [$before, $after] = [['gameId' => 'arrivee1'] + self::AFTER_E4 + FakeLichess::PLAYING, ['gameId' => 'arrivee1'] + FakeLichess::PLAYING];
        $glance = $this->glance('arrivee1', [[$before], [$after]]);
        self::assertSame($before['fen'], $glance?->fen);
        self::assertSame('e2e4', $glance->lastMove);
        self::assertSame(['fen' => $after['fen'], 'squares' => 'e7e5'], $glance->news);

        // Seen on another phone, or in this one before: the position alone.
        self::getContainer()->get(SentNotificationRepository::class)->rememberSeen($this->demo(), 'arrivee1', $after['fen']);
        $glance = $this->glance('arrivee1', [[$before], [$after]]);
        self::assertSame($after['fen'], $glance?->fen);
        self::assertNull($glance->news);
    }

    /** Read again and again, the last move stays the same news; two moves later, what was one move before is not known. */
    public function testTheMoveBeforeIsKnownOnlyWhenItWasRead(): void
    {
        [$before, $after] = [['gameId' => 'arrivee2'] + self::AFTER_E4 + FakeLichess::PLAYING, ['gameId' => 'arrivee2'] + FakeLichess::PLAYING];
        $later = ['fen' => 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'lastMove' => 'b8c6'] + $after;
        self::assertNotNull($this->glance('arrivee2', [[$before], [$after], [$after]])?->news);
        $glance = $this->glance('arrivee2', [[$before], [$after], [$later]]);
        self::assertSame($later['fen'], $glance?->fen);
        self::assertNull($glance->news);
        // Not in the last list, or not on a usual board: nothing to draw.
        self::assertNull($this->glance('arrivee2', [[$after], []]));
        self::assertNull($this->glance('arrivee2', [[['variant' => ['key' => 'horde', 'name' => 'Horde']] + $after]]));
        self::assertNull($this->glance('arrivee2', [[['fen' => '8/8'] + $after]]));
    }

    /**
     * What is known of a game after these readings of the player's games, one after the other.
     *
     * @param list<list<array<string, mixed>>> $readings
     */
    private function glance(string $gameId, array $readings): ?GameGlance
    {
        $lichess = new LichessApi(new MockHttpClient(array_map(static fn (array $games): MockResponse => new JsonMockResponse(['nowPlaying' => $games]), $readings)), new ArrayAdapter());
        foreach ($readings as $games) {
            self::assertCount(\count($games), $lichess->playingIfKnown($this->demo()) ?? []);
        }

        return (new GameGlances($lichess, self::getContainer()->get(SentNotificationRepository::class)))->of($this->demo(), $gameId);
    }

    private function demo(): User
    {
        return self::getContainer()->get(UserRepository::class)->findOneByUsername('demo');
    }
}
