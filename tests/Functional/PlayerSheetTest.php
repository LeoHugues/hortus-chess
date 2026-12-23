<?php

namespace App\Tests\Functional;

use App\Lichess\LichessOAuth;
use App\Repository\UserRepository;
use App\Tests\Lichess\FakeLichess;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** The opponent's sheet over an online game, and blocking them on Lichess. */
final class PlayerSheetTest extends WebTestCase
{
    private const SHEET = '/joueur-lichess/Margot_L/fiche?cadence=rapid&partie=corresp1';

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        DemoDatabase::ensure(self::getContainer());
        $this->client->loginUser(self::getContainer()->get(UserRepository::class)->findOneByUsername('demo'));
        FakeLichess::$posted = [];
    }

    protected function tearDown(): void
    {
        $this->allow(LichessOAuth::SCOPES);
        parent::tearDown();
    }

    public function testTheSheetTellsWhoTheOpponentIs(): void
    {
        $this->client->request('GET', self::SHEET);
        self::assertResponseIsSuccessful();
        $sheet = $this->client->getCrawler()->filter('turbo-frame#player-sheet');
        $text = preg_replace('/\s+/u', ' ', $sheet->text());
        self::assertStringContainsString('WFM Margot_L', $text);
        self::assertStringContainsString('depuis janv. 2020', $text);
        // The speed of the game large, the others beside: those never played are left out.
        self::assertStringContainsString('1620', $sheet->filter('.sheet-rating-main')->text());
        self::assertSame(['1555', '1490?'], $sheet->filter('.sheet-rating-others li')->each(static fn ($li) => trim($li->text())));
        self::assertStringContainsString('51 %', $text);
        self::assertStringContainsString('3,5 – 2,5', $text);
        self::assertSame(1, $sheet->filter('svg[aria-label="France"]')->count());
        self::assertSame(0, $sheet->filter('[role="note"]')->count());
        $report = $sheet->filter('a[href^="https://lichess.org/report"]')->attr('href');
        parse_str((string) parse_url($report, \PHP_URL_QUERY), $query);
        self::assertSame(['username' => 'Margot_L', 'reason' => 'stall', 'postUrl' => 'https://lichess.org/corresp1'], $query);
    }

    public function testAMarkedAccountIsTold(): void
    {
        $this->client->request('GET', '/joueur-lichess/Tricheur99/fiche?cadence=blitz');
        self::assertResponseIsSuccessful();
        self::assertSelectorTextContains('[role="note"]', 'Lichess a marqué ce compte');
        self::assertSelectorTextContains('.tag-coral', 'Bloqué');
        self::assertSelectorTextContains('form button', 'Débloquer');
    }

    public function testWithoutAnAnswerOfLichessTheSheetStillLeadsToTheirPage(): void
    {
        $this->client->request('GET', '/joueur-lichess/Inconnu/fiche');
        self::assertResponseIsSuccessful();
        self::assertSelectorTextContains('#player-sheet', 'Lichess ne répond pas');
        self::assertSelectorExists('a[href="/joueurs/lichess/Inconnu"][data-turbo-frame="_top"]');
    }

    public function testTheirPageTellsWhatLichessKnowsOfThem(): void
    {
        FakeLichess::$blitzHistory = [[2026, 9, 1, 1500], [2026, 10, 1, 1530], [2026, 11, 1, 1555]];
        $this->client->request('GET', '/joueurs/lichess/Margot_L', server: ['HTTP_TURBO_FRAME' => 'compte-lichess']);
        self::assertResponseIsSuccessful();
        $page = $this->client->getCrawler();
        $text = preg_replace('/\s+/u', ' ', $page->filter('#compte-lichess')->text());
        self::assertStringContainsString('WFM Margot_L', $text);
        self::assertStringContainsString('Joueur Lichess depuis janvier 2020', $text);
        self::assertStringContainsString('51 %', $text);
        self::assertStringContainsString('3,5 – 2,5', $text);
        // Their cadences, the most played first; the curve of that one.
        self::assertSame(['1 555', '1 620', '1 490?'], $page->filter('.families .family .num')->each(static fn ($n) => str_replace("\u{202F}", ' ', trim($n->text()))));
        self::assertSelectorExists('.family.is-active[href$="cadence=blitz"]');
        self::assertSelectorExists('.plot-curve svg.chart');
        // Their name at once, and Lichess, a small link at the bottom.
        $this->client->request('GET', '/joueurs/lichess/Margot_L');
        self::assertSelectorTextContains('.profile-name', 'Margot_L');
        self::assertSelectorExists('a[href="https://lichess.org/@/Margot_L"][target="_blank"]');

        $this->client->request('GET', '/joueurs/lichess/Margot_L?cadence=rapid', server: ['HTTP_TURBO_FRAME' => 'compte-lichess']);
        self::assertSelectorExists('.family.is-active[href$="cadence=rapid"]');
        self::assertSelectorTextContains('#compte-lichess', 'Lichess ne donne pas sa courbe');
        FakeLichess::$blitzHistory = [];
    }

    public function testTheirPageSaysWhenLichessDoesNotAnswer(): void
    {
        $this->client->request('GET', '/joueurs/lichess/Inconnu', server: ['HTTP_TURBO_FRAME' => 'compte-lichess']);
        self::assertResponseIsSuccessful();
        self::assertSelectorTextContains('#compte-lichess', 'Lichess ne répond pas');
    }

    public function testBlockingAsksLichessForTheRightTheFirstTimeOnly(): void
    {
        // Without the right: the sheet offers to ask Lichess for it, and to come back to the game.
        $this->client->request('GET', self::SHEET);
        $form = $this->client->getCrawler()->filter('[data-player-sheet-target="confirm"] form');
        self::assertStringEndsWith('/lichess/connexion', $form->attr('action'));
        self::assertSame('/jouer/en-ligne/partie/corresp1?bloquer=1', $form->filter('[name="back"]')->attr('value'));
        $this->client->submit($form->form());
        self::assertStringContainsString('follow%3Aread+follow%3Awrite', (string) $this->client->getResponse()->headers->get('Location'));

        // With it: blocked, and the sheet says so.
        $this->allow([...LichessOAuth::SCOPES, 'follow:write']);
        $this->client->request('GET', self::SHEET);
        $this->client->submit($this->client->getCrawler()->filter('[data-player-sheet-target="confirm"] form')->form());
        self::assertResponseRedirects(null, 303);
        self::assertSame(['/api/rel/block/Margot_L'], array_column(FakeLichess::$posted, 'path'));
        $this->client->followRedirect();
        self::assertSelectorTextContains('.tag-coral', 'Bloqué');
        $this->client->submit($this->client->getCrawler()->filter('#player-sheet form')->form());
        self::assertSame('/api/rel/unblock/Margot_L', FakeLichess::$posted[1]['path']);
    }

    public function testLinkingAgainKeepsTheRightsGivenAndAddsNoOther(): void
    {
        $connect = function (array $fields): string {
            $this->client->request('GET', '/comptes');
            $token = $this->client->getCrawler()->filter('form[action$="/lichess/deconnexion"] [name="_token"]')->attr('value');
            $this->client->request('POST', '/lichess/connexion', ['_token' => $token] + $fields);
            parse_str((string) parse_url((string) $this->client->getResponse()->headers->get('Location'), \PHP_URL_QUERY), $query);

            return $query['scope'];
        };
        $usual = implode(' ', LichessOAuth::SCOPES);
        self::assertSame($usual, $connect([]));
        self::assertSame($usual, $connect(['droit' => 'team:write']));
        $this->allow([...LichessOAuth::SCOPES, 'follow:write']);
        self::assertSame($usual.' follow:write', $connect([]));
    }

    /** @param list<string> $scopes */
    private function allow(array $scopes): void
    {
        self::getContainer()->get(UserRepository::class)->findOneByUsername('demo')->linkLichess('demo_lichess', 'jeton-de-test', $scopes);
        self::getContainer()->get(EntityManagerInterface::class)->flush();
    }
}
