<?php

namespace App\Tests\Functional;

use App\Entity\Game;
use App\Entity\PushDevice;
use App\Entity\SentNotification;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;
use App\Lichess\LichessOAuth;
use App\Notification\TurnWatcher;
use App\Player\People;
use App\Repository\GameRepository;
use App\Repository\PushDeviceRepository;
use App\Repository\SentNotificationRepository;
use App\Repository\UserRepository;
use App\Settings\Habits;
use App\Settings\Settings;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * The shared blocks: a player of Hortus named the same everywhere (templates/_ui/player.html.twig), the site
 * whose figures are shown, the cadence played last.
 */
final class PeopleTest extends WebTestCase
{
    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        DemoDatabase::ensure(self::getContainer());
        $this->em()->createQuery('DELETE FROM '.SentNotification::class.' s')->execute();
        // margot_k is « Margot » on Lichess (FakeLichess plays and challenges under that name), « margot_cc » on Chess.com.
        $margot = $this->player('margot_k');
        $margot->linkLichess('Margot', 'jeton-margot', LichessOAuth::SCOPES);
        $margot->setChesscomUsername('margot_cc');
        foreach ([['Margot', GameSource::Lichess, GameResult::Win, 1600], ['margot_cc', GameSource::ChessCom, GameResult::Loss, 1100], ['margot_k', GameSource::Lichess, GameResult::Loss, 1590], ['EtrangerX', GameSource::Lichess, GameResult::Draw, 1580]] as $i => [$name, $source, $result, $rating]) {
            $game = new Game($this->player('demo'), $source, 'people-'.$i, 'white', $name, $result, 'resign', Speed::Classical, '1800+0', true, '1. e4 e5 *', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 2, new \DateTimeImmutable("-$i minutes"));
            $game->setRatings($rating, 1500);
            $this->em()->persist($game);
        }
        $this->em()->flush();
        $this->client->loginUser($this->player('demo'));
    }

    protected function tearDown(): void
    {
        $this->em()->createQuery('DELETE FROM '.Game::class." g WHERE g.externalId LIKE 'people-%'")->execute();
        $this->em()->createQuery('DELETE FROM '.SentNotification::class.' s')->execute();
        $this->em()->createQuery('DELETE FROM '.PushDevice::class." d WHERE d.token LIKE 'fcm-token-people-%'")->execute();
        $this->player('margot_k')->forgetLichess();
        $this->player('margot_k')->setChesscomUsername(null);
        $demo = $this->player('demo');
        $demo->setSettings(array_diff_key($demo->getSettings(), ['habits' => 1]));
        $this->em()->flush();
        parent::tearDown();
    }

    public function testAPlayerOfHortusGoesByTheirPseudoHereAnyoneElseByTheirNameThere(): void
    {
        $crawler = $this->client->request('GET', '/parties');
        $rows = $crawler->filter('.game-row');
        $names = $rows->each(static fn ($row) => trim($row->filter('.row-title a')->text('')));
        self::assertContains('margot_k', $names, 'The player of Hortus, by their pseudo.');
        self::assertNotContains('Margot', $names);
        self::assertSelectorExists('.game-row .player-link[href="/joueur/margot_k"]');
        self::assertSelectorExists('.game-row .player-face[href="/joueur/margot_k"] .piece-img');
        // Someone met on Lichess: their page here, not away from the app.
        self::assertSelectorExists('.game-row .player-link[href="/joueurs/lichess/EtrangerX"]:not([target])');
        // The rest of the row opens the game.
        self::assertMatchesRegularExpression('#^/parties/\d+$#', (string) $rows->first()->filter('a.cover')->attr('href'));
    }

    public function testTheGamesUnderWayAndTheChallengesNameThePlayersOfHortus(): void
    {
        foreach (['/accueil/en-ligne' => 'home-online', '/jouer/en-ligne/parties' => 'parties-en-cours', '/notifications' => 'defis'] as $url => $frame) {
            $this->client->request('GET', $url, server: ['HTTP_TURBO_FRAME' => $frame]);
            self::assertSelectorExists('.player-link[href="/joueur/margot_k"]', $url);
            self::assertSelectorNotExists('[href="https://lichess.org/@/Margot"]', $url);
        }
    }

    public function testTheNotificationsNameThePlayersOfHortus(): void
    {
        $container = self::getContainer();
        $container->get(PushDeviceRepository::class)->register($this->player('demo'), 'fcm-token-people-'.str_repeat('d', 30));
        $container->get(TurnWatcher::class)->watch($this->player('demo'));
        $bodies = array_map(static fn (SentNotification $notice) => $notice->getBody(), $container->get(SentNotificationRepository::class)->inbox($this->player('demo')));
        self::assertNotEmpty(preg_grep('/^margot_k a joué/', $bodies), implode("\n", $bodies));
        self::assertNotEmpty(preg_grep('/^margot_k te défie/', $bodies), implode("\n", $bodies));
        self::assertEmpty(preg_grep('/Margot/', $bodies), implode("\n", $bodies));
    }

    public function testTheGamePageLearnsWhoTheOpponentIs(): void
    {
        $this->client->request('GET', '/joueur-lichess/mArGoT');
        $known = json_decode((string) $this->client->getResponse()->getContent(), true);
        self::assertSame(['margot_k', '/joueur/margot_k', false], [$known['name'], $known['url'], $known['outside']]);
        self::assertStringContainsString('piece-img', $known['avatar']);
        $this->client->request('GET', '/joueur-lichess/EtrangerX');
        $stranger = json_decode((string) $this->client->getResponse()->getContent(), true);
        self::assertSame(['EtrangerX', '/joueurs/lichess/EtrangerX', false], [$stranger['name'], $stranger['url'], $stranger['outside']]);
    }

    /** The games name Margot as each site does: her pseudo here alone found none of them. */
    public function testTheRecordAgainstAFriendCountsTheGamesOfBothSites(): void
    {
        $games = self::getContainer()->get(GameRepository::class);
        self::assertSame(['win' => 1, 'loss' => 1, 'draw' => 0], $games->recordAgainst($this->player('demo'), $this->player('margot_k')));
        $this->client->request('GET', '/joueur/margot_k');
        self::assertSelectorTextContains('main', 'À égalité avec margot_k');
        self::assertSelectorTextContains('.record-legend', '1 victoire 0 nulle 1 défaite');
    }

    public function testTheOpponentsOfAListAreLookedUpTogether(): void
    {
        $people = self::getContainer()->get(People::class);
        $people->knowOpponents(self::getContainer()->get(GameRepository::class)->findRecent($this->player('demo'), 50));
        // Known already: no need of the database any more.
        $known = new \ReflectionProperty(People::class, 'known');
        self::assertSame([], array_diff(['margot', 'margot_k', 'etrangerx'], array_keys($known->getValue($people)['lichess'])));
        self::assertContains('margot_cc', array_keys($known->getValue($people)['chesscom']));
    }

    public function testAChesscomNameClaimedTwiceIsNobodys(): void
    {
        $nadia = $this->player('nadia');
        $nadia->setChesscomUsername('Margot_CC');
        $this->em()->flush();
        self::assertNull(self::getContainer()->get(People::class)->find('margot_cc', GameSource::ChessCom));
        $nadia->setChesscomUsername(null);
        $this->em()->flush();
        self::getContainer()->get(People::class)->reset();
        self::assertSame('margot_k', self::getContainer()->get(People::class)->find('margot_cc', GameSource::ChessCom)?->getUsername());
    }

    public function testTheSiteChosenIsKeptFromPageToPage(): void
    {
        $this->bothSites(true);
        $crawler = $this->client->request('GET', '/profil?cadence=classical');
        self::assertSelectorTextContains('.platform.is-active', 'Lichess');
        self::assertSelectorTextContains('#statistiques .figure', "1\u{202F}600");
        $this->client->submit($crawler->filter('button.platform[value="chesscom"]')->form());
        self::assertResponseRedirects('/profil', 303);
        $this->client->followRedirect();
        self::assertSelectorTextContains('.platform.is-active', 'Chess.com');
        self::assertSelectorTextContains('#statistiques .figure', "1\u{202F}100");
        // « Parties jouées » follows; the bots are a third choice there.
        $crawler = $this->client->request('GET', '/parties');
        self::assertSelectorTextContains('.platform.is-active', 'Chess.com');
        self::assertStringNotContainsString('EtrangerX', $crawler->filter('main')->text());
        self::assertSelectorExists('a.platform[href="/parties?source=bot"]');
        // A change of settings leaves the choice alone.
        $crawler = $this->client->request('GET', '/reglages');
        $this->client->submit($crawler->filter('form[data-controller="autosubmit"]')->form());
        $this->em()->clear();
        self::assertSame(GameSource::ChessCom, Habits::platform($this->player('demo'), $this->player('demo')));
        $this->bothSites(false);
    }

    /** A cadence or a span chosen answers the figures alone, and is found again on the whole page. */
    public function testTheFiguresOfAProfileChangeOnTheirOwn(): void
    {
        $crawler = $this->client->request('GET', '/profil');
        self::assertSelectorTextContains('#statistiques .segmented .is-active', '3 mois');
        $form = $crawler->filter('#statistiques button[value="annee"]')->form();
        $crawler = $this->client->request('GET', $form->getUri(), server: ['HTTP_TURBO_FRAME' => 'statistiques']);
        self::assertSelectorTextContains('#statistiques .segmented .is-active', 'Année');
        self::assertCount(12, $crawler->filter('.column'));
        self::assertSelectorNotExists('.page');
        $this->client->request('GET', '/profil?cadence=toutes', server: ['HTTP_TURBO_FRAME' => 'statistiques']);

        $this->client->request('GET', '/profil');
        self::assertSelectorTextContains('#statistiques .segmented .is-active', 'Année');
        self::assertSame('toutes', Habits::get($this->player('demo'), Habits::STATS_SPEED));
        self::assertSelectorNotExists('#statistiques .chart', 'No rating is common to all the cadences.');
        // A friend's figures open on the same span.
        $this->client->request('GET', '/joueur/margot_k?periode=nimporte');
        self::assertResponseIsSuccessful();
        self::assertSame('annee', Habits::get($this->player('demo'), Habits::STATS_PERIOD));
    }

    public function testWithOneSiteLinkedTheProfileStillSaysWhich(): void
    {
        $this->bothSites(false);
        $this->client->request('GET', '/profil');
        // Whose figures these are is seen at a glance; the games against the bots have theirs.
        self::assertSelectorTextContains('.platforms .platform.is-active', 'Lichess');
        $this->client->submit($this->client->getCrawler()->filter('.platforms button[value="bot"]')->form());
        self::assertResponseRedirects('/profil');
        $this->client->followRedirect();
        self::assertSelectorTextContains('.platforms .platform.is-active', 'Bots');
        $this->client->submit($this->client->getCrawler()->filter('.platforms button[value="lichess"]')->form());
        $this->client->request('GET', '/parties');
        // Their site first, the games against the bots beside it.
        self::assertSelectorCount(1, 'button.platform');
        self::assertSelectorTextContains('.platform.is-active', 'Lichess');
        self::assertSelectorExists('a.platform[href="/parties?source=bot"]');
    }

    public function testTheSiteIsNotChangedFromElsewhere(): void
    {
        $this->client->request('POST', '/reglages/plateforme', ['plateforme' => 'chesscom']);
        self::assertResponseStatusCodeSame(403);
        $this->bothSites(true);
        $token = $this->client->request('GET', '/profil')->filter('.platforms input[name="_token"]')->attr('value');
        foreach (['//ailleurs.example', '/\\ailleurs.example', 'https://ailleurs.example'] as $back) {
            $this->client->request('POST', '/reglages/plateforme', ['_token' => $token, 'plateforme' => 'lichess', 'back' => $back]);
            self::assertResponseRedirects('/profil');
        }
        $this->bothSites(false);
    }

    public function testTheCadencePlayedLastIsChosenAgain(): void
    {
        $bots = 'form[action="/jouer/bot"]';
        $crawler = $this->client->request('GET', '/jouer');
        self::assertSelectorTextContains($bots.' .family.is-active', 'Libre');
        $form = $crawler->filter($bots)->form();
        $form['cadence']->select('2+1');
        $this->client->submit($form);
        self::assertStringContainsString('cadence=2%2B1', (string) $this->client->getResponse()->headers->get('Location'));
        $this->client->request('GET', '/jouer');
        self::assertSelectorTextContains($bots.' .family.is-active', 'Bullet');
        self::assertSelectorExists($bots.' .family-times[data-speed="bullet"]:not([hidden]) input[value="2+1"][checked]');
        self::assertSelectorExists($bots.' .family-times[data-speed="blitz"][hidden]');
        // Each way of playing keeps its own (online, that of the last game played there); the cadences are no
        // setting sent to the boards.
        self::assertSelectorExists('form[action="/jouer/en-ligne/lancer"] input[name="cadence"][checked]');
        self::assertSelectorNotExists('form[action="/jouer/en-ligne/lancer"] input[value="2+1"][checked]');
        self::assertArrayNotHasKey('habits', Settings::of($this->player('demo')));
    }

    public function testEachFilterIsATapAwayFromBeingTakenOff(): void
    {
        $crawler = $this->client->request('GET', '/parties?source=bot&cadence=rapid&resultat=win');
        self::assertSame(['/parties?source=bot&resultat=win', '/parties?source=bot&cadence=rapid'], $crawler->filter('.filter-chip')->each(static fn ($chip) => $chip->attr('href')));
        // The sheet opens on what is chosen, and keeps to the bots.
        $form = $crawler->selectButton('Voir les parties')->form();
        self::assertSame(['source' => 'bot', 'cadence' => 'rapid', 'resultat' => 'win'], $form->getValues());
        $this->client->request('GET', '/parties?cadence=&resultat=');
        self::assertSelectorNotExists('.filter-chip');
    }

    private function bothSites(bool $both): void
    {
        $this->player('demo')->setChesscomUsername($both ? 'demo_cc' : null);
        $this->em()->flush();
    }

    private function player(string $username): User
    {
        return self::getContainer()->get(UserRepository::class)->findOneByUsername($username);
    }

    private function em(): EntityManagerInterface
    {
        return self::getContainer()->get(EntityManagerInterface::class);
    }
}
