<?php

namespace App\Tests\Functional;

use App\Entity\Game;
use App\Entity\SentNotification;
use App\Notification\Notice;
use App\Repository\UserRepository;
use App\Tests\Lichess\FakeLichess;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Every page opens for a signed-in player, and the JSON endpoints answer. */
final class PagesTest extends WebTestCase
{
    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        DemoDatabase::ensure(self::getContainer());
    }

    public function testAVisitorSeesThePortalAndCannotSignUpWithoutAnInvitation(): void
    {
        $this->client->request('GET', '/');
        self::assertResponseIsSuccessful();
        self::assertSelectorTextContains('h1', 'Les échecs entre amis');
        self::assertSelectorExists('a[href$="/releases/latest/download/hortus-chess.apk"]');
        $this->client->request('GET', '/connexion');
        self::assertResponseIsSuccessful();
        $this->client->request('GET', '/inscription');
        self::assertResponseStatusCodeSame(404);
        // The rest stays for the players.
        $this->client->request('GET', '/profil');
        self::assertResponseRedirects('/connexion');
    }

    #[DataProvider('pages')]
    public function testPageOpens(string $url): void
    {
        $this->signIn();
        $this->client->request('GET', $url);
        self::assertResponseIsSuccessful(\sprintf('%s does not open.', $url));
    }

    public static function pages(): iterable
    {
        foreach (['/', '/jouer', '/jouer/bot/gaspard?cadence=5%2B3', '/problemes', '/problemes?difficulte=harder', '/problemes/entrainement',
            '/problemes/entrainement?difficulte=easiest', '/problemes/themes', '/problemes/themes/rookEndgame', '/problemes/du-jour',
            '/problemes/a-refaire', '/problemes/rush', '/problemes/tableau-de-bord', '/problemes/jmoKJ', '/jouer/en-ligne/recherche?cadence=10%2B0',
            '/jouer/en-ligne/parties', '/erreurs', '/apprendre', '/apprendre/lecon/la-fourchette', '/apprendre/ouverture/italienne',
            '/apprendre/finale/le-carre-du-pion', '/apprendre/finale/le-fou-et-le-cavalier',
            '/regarder', '/regarder/tv/blitz', '/regarder/partie/abcd1234?suivre=Margot_L', '/accueil/suggestions', '/profil', '/joueur/margot_k', '/profil/modifier', '/reglages', '/reglages/theme', '/comptes', '/amis',
            '/amis?q=ma', '/amis/inviter', '/notifications', '/bienvenue', '/parties', '/parties?source=bot&resultat=win', '/analyse', '/analyse?pgn=1.e4%20e5'] as $url) {
            yield $url => [$url];
        }
    }

    /** In the Android app, the profile shows the app's version (a tap looks for an update) and its diagnostic report. */
    public function testTheProfileInTheAppShowsItsVersion(): void
    {
        $this->signIn();
        $this->client->request('GET', '/profil', server: ['HTTP_USER_AGENT' => 'HortusChess; Hotwire Native Android; bridge-components: [haptics diagnostic update]']);
        self::assertResponseIsSuccessful();
        self::assertSelectorExists('[data-controller="app-update"] [data-app-update-target="meta"]');
        self::assertSelectorExists('[data-controller="diagnostic"]');
        self::assertSelectorTextContains('[data-app-update-target="meta"]', 'Version 1.0.70');
    }

    public function testAGameAndItsReview(): void
    {
        $this->signIn();
        $game = self::getContainer()->get(EntityManagerInterface::class)->getRepository(Game::class)->findOneBy([]);
        $this->client->request('GET', '/parties/'.$game->getId());
        self::assertResponseIsSuccessful();
        self::assertSelectorExists('[data-controller="analysis"]');
    }

    public function testAPuzzleIsLichesssAndItsResultGoesBackToIt(): void
    {
        $this->signIn();
        $this->client->request('GET', '/problemes/themes/rookEndgame');
        self::assertSelectorExists('[data-controller="puzzle"][data-puzzle-puzzle-value*="jmoKJ"]');
        // Michel says who has the move, at the top of his bubble (a king of that colour); the themes wait for the end,
        // in his words, each a way to more.
        self::assertSelectorTextContains('.coach-puzzle .coach-title', 'Trait aux Noirs');
        self::assertSelectorExists('.coach-puzzle .coach-title .trait-piece.king.black');
        self::assertSelectorExists('[data-controller="puzzle"][data-puzzle-themes-value*="rookEndgame"]');
        // Each theme with its page, as the server writes it.
        self::assertStringContainsString('"url":"\\/problemes\\/themes\\/rookEndgame"', (string) $this->client->getCrawler()->filter('[data-controller="puzzle"]')->attr('data-puzzle-themes-value'));
        // Under the board, the player's level and the puzzle's rating.
        self::assertSelectorTextContains('.puzzle-panel .puzzle-panel-head', 'Niveau');
        self::assertSelectorExists('.puzzle-panel .mini-bars[aria-label^="Difficulté"]');

        FakeLichess::$solved = [];
        $answer = $this->postJson('/problemes/jmoKJ/resultat', ['solved' => true, 'helped' => false]);
        self::assertSame([['angle' => 'rookEndgame', 'body' => ['solutions' => [['id' => 'jmoKJ', 'win' => true, 'rated' => true]]]]], FakeLichess::$solved);
        self::assertSame(1512, $answer['rating']);
        self::assertSame(12, $answer['ratingDiff']);
        self::assertGreaterThan(0, $answer['reward']['xp']);
        // The gauge under the board fills to where the server says the player stands.
        $level = \App\Progress\Level::fromXp(self::getContainer()->get(UserRepository::class)->findOneByUsername('demo')->getXp());
        self::assertSame(['number' => $level->number, 'into' => $level->xpIntoLevel(), 'need' => $level->xpForLevel()], $answer['reward']['level']);
        self::assertSame(1512, self::getContainer()->get(UserRepository::class)->findOneByUsername('demo')->getLichessPuzzleRating());
    }

    /**
     * The puzzles solved in a row: one more for a clean one, back to nothing after a hint; the level in
     * puzzles comes with the result.
     */
    public function testThePuzzlesSolvedInARowAndTheLevel(): void
    {
        $this->signIn();
        $this->client->request('GET', '/problemes/entrainement');
        $before = self::getContainer()->get(UserRepository::class)->findOneByUsername('demo')->getPuzzleStreak();
        $answer = $this->postJson('/problemes/jmoKJ/resultat', ['solved' => true, 'helped' => false]);
        self::assertSame($before + 1, $answer['streak']['current']);
        self::assertSame(0, $answer['streak']['broken']);
        // 1512 on Lichess: the knight's milestone (1400) reached, the bishop's (1600) 88 points away.
        self::assertSame('Palier du Cavalier', $answer['level']['title']);
        self::assertSame('Palier du Fou', $answer['level']['next']);
        self::assertSame(88, $answer['level']['toGo']);

        $this->client->request('GET', '/problemes/entrainement');
        self::assertSelectorTextContains('[data-puzzle-target="streakCount"]', (string) ($before + 1));
        $answer = $this->postJson('/problemes/jmoKJ/resultat', ['solved' => true, 'helped' => true]);
        self::assertSame(0, $answer['streak']['current']);
        self::assertSame($before + 1, $answer['streak']['broken']);
        self::assertGreaterThanOrEqual($before + 1, $answer['streak']['best']);
    }

    /** One touch starts a puzzle; the difficulty chosen says the level aimed at, and is found again. */
    public function testTheDifficultyOfThePuzzlesIsKept(): void
    {
        $this->signIn();
        // The level aimed at is told from the rating last known: 1500, given again by the frame.
        $this->client->request('GET', '/problemes', server: ['HTTP_TURBO_FRAME' => 'motifs']);
        $crawler = $this->client->request('GET', '/problemes');
        self::assertSelectorTextContains('h1', 'Entraînement');
        self::assertSame('Entraînement', $crawler->filter('.tabbar [aria-current]')->attr('aria-label'));
        $csrf = $crawler->filter('meta[name="csrf-token"]')->attr('content');
        $server = ['HTTP_X_CSRF_TOKEN' => $csrf, 'CONTENT_TYPE' => 'application/json'];
        $this->client->request('POST', '/problemes/difficulte', server: $server, content: '{"difficulty":"harder"}');
        self::assertResponseIsSuccessful();
        $this->client->request('POST', '/problemes/difficulte', server: $server, content: '{"difficulty":"impossible"}');
        self::assertResponseStatusCodeSame(400);

        $this->client->request('GET', '/problemes');
        self::assertSelectorTextContains('.train-difficulty', 'Difficile');
        self::assertSelectorTextContains('.train-difficulty', "autour de 1\u{202F}800");
        self::assertSelectorExists('.difficulty-bar[aria-checked="true"][href="/problemes?difficulte=harder"]');
        // « Résoudre », under the difficulty, at the difficulty chosen.
        self::assertSelectorExists('.page a[data-solve][href="/problemes/entrainement?difficulte=harder"]');
        $this->client->request('GET', '/problemes/themes/rookEndgame');
        self::assertSelectorTextContains('.screen-sub', 'Difficile');
        $this->client->request('GET', '/problemes?difficulte=normal');
        self::assertSelectorTextContains('.train-difficulty', 'Normal');
    }

    /** With a Chess.com account, its puzzle figures beside Lichess's, never mixed with them. */
    public function testChessComPuzzlesAreShownApart(): void
    {
        $this->signIn();
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $user = self::getContainer()->get(UserRepository::class)->findOneByUsername('demo');
        $user->setChesscomUsername('demo_chesscom');
        $em->flush();
        try {
            $this->client->request('GET', '/problemes/tableau-de-bord');
            self::assertSelectorTextContains('main', 'Sur Chess.com');
            self::assertMatchesRegularExpression('/Meilleur classement 1\W873 Record Puzzle Rush 23/u', $this->client->getCrawler()->filter('main')->text());
            $this->client->request('GET', '/problemes/rush?minutes=5');
            self::assertSelectorTextContains('main', 'Ton record Puzzle Rush sur Chess.com');
            $this->client->request('GET', '/problemes/rush?minutes=3');
            self::assertSelectorTextNotContains('main', 'Puzzle Rush sur Chess.com');
        } finally {
            $user = self::getContainer()->get(UserRepository::class)->findOneByUsername('demo');
            $user->setChesscomUsername(null);
            self::getContainer()->get(EntityManagerInterface::class)->flush();
        }
    }

    public function testAHintMakesItAMissAndAReplayIsUnrated(): void
    {
        $this->signIn();
        $this->client->request('GET', '/problemes/a-refaire');
        FakeLichess::$solved = [];
        $answer = $this->postJson('/problemes/jmoKJ/resultat', ['solved' => true, 'helped' => true]);
        self::assertSame(['id' => 'jmoKJ', 'win' => false, 'rated' => false], FakeLichess::$solved[0]['body']['solutions'][0]);
        self::assertNull($answer['ratingDiff']);
    }

    public function testTheExplorerOpensOnThePositionOneWasOnWithTheMovesAfterIt(): void
    {
        $this->signIn();
        // A puzzle's line, the loupe opened after the first move: the moves after it are kept for « Suivant ».
        $this->client->request('GET', '/analyse?'.http_build_query(['pgn' => "[SetUp \"1\"]\n[FEN \"8/p5P1/1pk2Pr1/2b5/4K2P/2P5/P7/8 b - - 0 45\"]\n\n45. ... Kd7 46. h5", 'coup' => 1, 'retour' => '/problemes/du-jour']));
        self::assertResponseIsSuccessful();
        self::assertSelectorExists('main[data-analysis-ply-value="1"]');
        self::assertSelectorExists('a.back[href="/problemes/du-jour"]');
        // Without it, the usual (-1: the end of the moves).
        $this->client->request('GET', '/analyse?pgn=1.e4%20e5');
        self::assertSelectorExists('main[data-analysis-ply-value="-1"]');

        // The puzzle's own board walks its moves too.
        $this->client->request('GET', '/problemes/du-jour');
        self::assertSelectorExists('.puzzle-panel [data-action="puzzle#back"]');
        self::assertSelectorExists('.puzzle-panel [data-action="puzzle#forward"]');
        // No more board to turn: the player's side is always at the bottom.
        self::assertSelectorNotExists('[data-action="puzzle#flip"]');
    }

    public function testOnlyAPuzzleServedHereTakesAResult(): void
    {
        $this->signIn();
        $this->client->request('GET', '/analyse');
        $token = $this->client->getCrawler()->filter('meta[name="csrf-token"]')->attr('content');
        $this->client->request('POST', '/problemes/zzzzz/resultat', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_X_CSRF_TOKEN' => $token], content: '{"solved":true}');
        self::assertResponseStatusCodeSame(400);
    }

    public function testWithoutLichessThePuzzlesAskToLinkIt(): void
    {
        $this->client->loginUser(self::getContainer()->get(UserRepository::class)->findOneByUsername('nadia'));
        $this->client->request('GET', '/problemes');
        self::assertResponseIsSuccessful();
        self::assertSelectorExists('a[href="/comptes?besoin=problemes"]');
        $this->client->request('GET', '/problemes/entrainement');
        self::assertResponseRedirects('/comptes?besoin=problemes');
    }

    public function testARushKeepsOnlyThePuzzlesItServed(): void
    {
        $this->signIn();
        $this->client->request('GET', '/problemes/rush', server: ['HTTP_TURBO_FRAME' => 'course']);
        self::assertSelectorExists('#course [data-action="rush#start"]:not([disabled])');
        $answer = $this->postJson('/problemes/rush/resultat', ['minutes' => 3, 'results' => [['id' => 'jmoKJ', 'solved' => true], ['id' => 'autre', 'solved' => true]]]);
        self::assertSame(1, $answer['score']);
        self::assertSame(1816, $answer['highest']);
    }

    public function testTheGamesUnderWayShowWhoseTurnItIsAndTheDaysLeft(): void
    {
        $this->signIn();
        $this->client->request('GET', '/jouer/en-ligne/parties', server: ['HTTP_TURBO_FRAME' => 'parties-en-cours']);
        self::assertSelectorTextContains('a[href="/jouer/en-ligne/partie/corresp1"]', '2 j 4 h pour jouer');
        self::assertSelectorTextContains('#parties-en-cours', 'Défis envoyés');
        self::assertSelectorTextContains('#parties-en-cours', '3 j/coup');
    }

    /** Lichess is asked for its part alone, in a frame: a page never waits for it. */
    #[DataProvider('framed')]
    public function testAPageDoesNotWaitForLichess(string $url, string $frame): void
    {
        $this->signIn();
        FakeLichess::$asked = [];
        $this->client->request('GET', $url);
        self::assertResponseIsSuccessful();
        self::assertSame([], FakeLichess::$asked, 'The page itself asks nothing of Lichess.');
        self::assertContains('Turbo-Frame', $this->client->getResponse()->getVary(), 'The browser keeps the page and its frame apart.');
        self::assertSelectorExists(\sprintf('turbo-frame#%s[src="%s"]', $frame, $url));

        $this->client->request('GET', $url, server: ['HTTP_TURBO_FRAME' => $frame]);
        self::assertResponseIsSuccessful();
        self::assertSelectorExists(\sprintf('turbo-frame#%s:not([src])', $frame));
        self::assertNotSame([], FakeLichess::$asked);
    }

    public static function framed(): iterable
    {
        yield 'training, the session' => ['/problemes', 'seance'];
        yield 'training, the motifs' => ['/problemes', 'motifs'];
        yield 'themes' => ['/problemes/themes', 'themes'];
        yield 'rush' => ['/problemes/rush?minutes=3', 'course'];
        yield 'dashboard' => ['/problemes/tableau-de-bord', 'tableau-de-bord'];
        yield 'games under way' => ['/jouer/en-ligne/parties', 'parties-en-cours'];
        yield 'notifications' => ['/notifications', 'defis'];
        yield 'a Lichess player' => ['/joueurs/lichess/Margot_L', 'compte-lichess'];
    }

    /** Lichess silent is not « no game »: the games it last gave, and when; without any, it is said. */
    public function testTheGamesUnderWayOutliveASilenceOfLichess(): void
    {
        $this->signIn();
        $this->client->request('GET', '/jouer/en-ligne/parties', server: ['HTTP_TURBO_FRAME' => 'parties-en-cours']);
        FakeLichess::$silent = true;
        try {
            $this->client->request('GET', '/jouer/en-ligne/parties', server: ['HTTP_TURBO_FRAME' => 'parties-en-cours']);
            self::assertSelectorExists('a[href="/jouer/en-ligne/partie/corresp1"]');
            self::assertSelectorTextContains('.notice', 'Lichess ne répond pas : voici tes parties telles qu’à');
            $this->client->request('GET', '/accueil/en-ligne');
            self::assertSelectorExists('a[href="/jouer/en-ligne/partie/corresp1"]');

            self::getContainer()->get('cache.app')->clear();
            $this->client->request('GET', '/jouer/en-ligne/parties', server: ['HTTP_TURBO_FRAME' => 'parties-en-cours']);
            self::assertSelectorTextContains('.empty-title', 'Lichess ne répond pas');
        } finally {
            FakeLichess::$silent = false;
        }
    }

    /** The home page brings the games under way: lit where it is the player's turn. */
    public function testTheHomeShowsTheGamesUnderWayLitWhenItIsThePlayersTurn(): void
    {
        $this->signIn();
        // Loaded at once: a lazy frame, without a box (display: contents), would never load.
        $this->client->request('GET', '/');
        self::assertSelectorExists('turbo-frame#home-online[src="/accueil/en-ligne"]:not([loading="lazy"])');
        // Its links open the whole page (a game), not inside the frame.
        self::assertSelectorExists('turbo-frame#home-online[target="_top"]');
        $this->client->request('GET', '/accueil/en-ligne');
        self::assertSelectorTextContains('#playing-title', 'Parties en cours');
        self::assertSelectorExists('.mini-board.is-your-turn a[href="/jouer/en-ligne/partie/corresp1"]');
        self::assertSelectorNotExists('.mini-board.is-waiting');
    }

    /** The pages that show what changes elsewhere ask to be refreshed on return; the boards being played never do. */
    #[DataProvider('freshness')]
    public function testThePagesSayHowTheyStayFresh(string $url, string $fresh): void
    {
        $this->signIn();
        $this->client->request('GET', $url);
        self::assertSelectorExists(\sprintf('body[data-fresh="%s"]', $fresh));
    }

    public static function freshness(): iterable
    {
        yield 'home' => ['/', 'live'];
        yield 'games under way' => ['/jouer/en-ligne/parties', 'live'];
        yield 'notifications' => ['/notifications', 'live'];
        yield 'friends' => ['/amis', 'return'];
        yield 'play' => ['/jouer', 'return'];
        yield 'an online game' => ['/jouer/en-ligne/partie/corresp1', ''];
        yield 'a bot game' => ['/jouer/bot/gaspard?cadence=5%2B3', ''];
        yield 'a puzzle' => ['/problemes/jmoKJ', ''];
    }

    public function testACorrespondenceSeekWaitsOnLichess(): void
    {
        $this->signIn();
        $form = $this->client->request('GET', '/jouer')->filter('form[action="/jouer/en-ligne/lancer"]')->form();
        $form['contre']->select('niveau');
        $form['cadence']->select('7j');
        $form['classee']->tick();
        FakeLichess::$posted = [];
        $this->client->submit($form);
        self::assertResponseRedirects('/jouer/en-ligne/parties');
        self::assertSame('/api/board/seek', FakeLichess::$posted[0]['path']);
        self::assertSame(['days' => '7', 'rated' => 'true', 'variant' => 'standard', 'color' => 'random'], FakeLichess::$posted[0]['body']);
    }

    /** With a clock, the waiting page looks for the opponent itself, from the browser. */
    public function testASearchWithAClockIsMadeByTheWaitingPage(): void
    {
        $this->signIn();
        $form = $this->client->request('GET', '/jouer')->filter('form[action="/jouer/en-ligne/lancer"]')->form();
        $form['contre']->select('niveau');
        $form['cadence']->select('15+10');
        $form['classee']->tick();
        FakeLichess::$posted = [];
        $this->client->submit($form);
        self::assertSame([], FakeLichess::$posted);
        self::assertResponseRedirects('/jouer/en-ligne/recherche?cadence=15%2B10&classee=1');
        $this->client->followRedirect();
        self::assertSelectorExists('[data-controller="seek"][data-seek-minutes-value="15"][data-seek-increment-value="10"][data-seek-rated-value="true"]');
        self::assertSelectorExists('meta[name="lichess-token"]');

        // The old address of the search leads to the « Jouer » page; a cadence Lichess refuses there too.
        $this->client->request('GET', '/jouer/en-ligne');
        self::assertResponseRedirects('/jouer');
        $this->client->request('GET', '/jouer/en-ligne/recherche?cadence=3%2B2');
        self::assertResponseRedirects('/jouer');
    }

    public function testTheLastGameAskedForIsChosenAgain(): void
    {
        $this->signIn();
        $form = $this->client->request('GET', '/jouer')->filter('form[action="/jouer/en-ligne/lancer"]')->form();
        $form['contre']->select('pseudo');
        $form['pseudo'] = 'Zugzwang77';
        $form['cadence']->select('3+2');
        $form['classee']->tick();
        $form['couleur']->select('black');
        $this->client->submit($form);
        self::assertResponseRedirects('/jouer/en-ligne/defi?adversaire=Zugzwang77&cadence=3%2B2&couleur=black&classee=1');

        $this->client->request('GET', '/jouer');
        $online = 'form[action="/jouer/en-ligne/lancer"] ';
        // Against whom and the rated are the page's keys, tied to the form.
        self::assertSelectorExists('input[form="online-launch"][name="contre"][value="pseudo"][checked]');
        self::assertSelectorExists($online.'input[name="pseudo"][value="Zugzwang77"]');
        self::assertSelectorExists($online.'input[name="cadence"][value="3+2"][checked]');
        self::assertSelectorExists('input[form="online-launch"][name="classee"][checked]');
        self::assertSelectorExists($online.'input[name="couleur"][value="black"][checked]');
        self::assertSelectorTextContains($online.'button [data-situation="pseudo"]:not([hidden])', 'Défier Zugzwang77');
    }

    public function testTheBotsAreAKeyOfThePage(): void
    {
        $this->signIn();
        $crawler = $this->client->request('GET', '/jouer?contre=bot');
        self::assertSelectorExists('input[name="contre"][value="bot"][checked]');
        self::assertSelectorExists('[data-kinds="bot"]:not([hidden]) form[action="/jouer/bot"]');
        self::assertSelectorExists('[data-kinds="niveau ami pseudo"][hidden] form[action="/jouer/en-ligne/lancer"]');

        // A game against a bot asked for: the bots come first the next time; a game online asked for, Lichess.
        $this->client->submit($crawler->filter('form[action="/jouer/bot"]')->form());
        $this->client->request('GET', '/jouer');
        self::assertSelectorExists('input[name="contre"][value="bot"][checked]');
        $this->client->request('GET', '/jouer?contre=ami');
        self::assertSelectorExists('input[name="contre"][value="ami"][checked]');
        self::assertSelectorExists('[data-kinds="bot"][hidden]');
    }

    public function testACorrespondenceChallengeAndAgainstLichesssStockfish(): void
    {
        $this->signIn();
        $crawler = $this->client->request('GET', '/jouer');
        $form = $crawler->filter('form[action="/jouer/en-ligne/lancer"]')->form();
        $form['contre']->select('pseudo');
        $form['pseudo'] = 'Nadia';
        $form['cadence']->select('3j');
        FakeLichess::$posted = [];
        $this->client->submit($form);
        self::assertResponseRedirects('/jouer/en-ligne/parties');
        self::assertSame('/api/challenge/Nadia', FakeLichess::$posted[0]['path']);
        self::assertSame('3', FakeLichess::$posted[0]['body']['days']);
        self::assertArrayNotHasKey('clock.limit', FakeLichess::$posted[0]['body']);

        // Lichess's Stockfish is one of the bots, with its level.
        $form = $crawler->filter('form[action="/jouer/bot"]')->form();
        $form['bot']->select('lichess');
        $form['niveau']->select('5');
        $form['cadence_lichess']->select('1j');
        $this->client->submit($form);
        self::assertResponseRedirects('/jouer/en-ligne/partie/aigame01');
        self::assertSame('/api/challenge/ai', FakeLichess::$posted[1]['path']);
        self::assertSame('1', FakeLichess::$posted[1]['body']['days']);
        self::assertSame('5', FakeLichess::$posted[1]['body']['level']);
        $this->client->request('GET', '/jouer');
        self::assertSelectorExists('input[name="bot"][value="lichess"][checked]');
        self::assertSelectorExists('input[name="niveau"][value="5"][checked]');
    }

    public function testAnEndgameDoneEarnsItsXpOnce(): void
    {
        $this->signIn();
        $crawler = $this->client->request('GET', '/apprendre');
        self::assertSelectorTextContains('#finales', 'La position de Lucena');
        self::assertCount(4, $crawler->filter('#finales a[href^="/problemes/themes/"]'));

        self::assertSame(30, $this->postJson('/apprendre/finale/la-position-de-lucena/reussie', [])['reward']['xp']);
        self::assertSame(0, $this->postJson('/apprendre/finale/la-position-de-lucena/reussie', [])['reward']['xp']);
        $this->client->request('GET', '/apprendre');
        self::assertSelectorTextContains('#finales', '1 / 11');
    }

    public function testJsonEndpointsNeedTheCsrfToken(): void
    {
        $this->signIn();
        $this->client->request('POST', '/jouer/bot/enregistrer', server: ['CONTENT_TYPE' => 'application/json'], content: '{}');
        self::assertResponseStatusCodeSame(403);
    }

    public function testSavingABotGame(): void
    {
        $this->signIn();
        $answer = $this->postJson('/jouer/bot/enregistrer', ['bot' => 'leon', 'color' => 'black', 'pgn' => '1. f3 e5 2. g4 Qh4#', 'result' => '0-1', 'termination' => 'mate', 'fen' => '', 'timeControl' => '']);
        self::assertStringStartsWith('/parties/', $answer['reviewUrl']);
        self::assertSame(30, $answer['reward']['xp']); // a win
    }

    /**
     * A review keeps the engine's lines that explain the moves (only those of the right shape), and the
     * player's fine moves bring a few XP, the first time only.
     */
    public function testSavingAReviewWithItsLinesAndFineMoves(): void
    {
        $this->signIn();
        $answer = $this->postJson('/jouer/bot/enregistrer', ['bot' => 'leon', 'color' => 'black', 'pgn' => '1. f3 e5 2. g4 Qh4#', 'result' => '0-1', 'termination' => 'mate', 'fen' => '', 'timeControl' => '']);
        $id = (int) basename((string) parse_url($answer['reviewUrl'], \PHP_URL_PATH));
        $url = \sprintf('/parties/%d/analyse', $id);
        $ply = static fn (string $fen, string $san, string $uci, array $extra = []): array => ['fen' => $fen, 'san' => $san, 'uci' => $uci, 'cp' => 0, 'mate' => null, 'best' => null, 'bestSan' => null, 'class' => 'good', 'loss' => 0] + $extra;
        $plies = [
            $ply('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'f3', 'f2f3', ['evidence' => [
                'reply' => ['moves' => ['e7e5', 'g2g4', 'd8h4'], 'cp' => -50, 'mate' => null],
                'threat' => ['moves' => ['not a move'], 'cp' => 0, 'mate' => null],
                'second' => ['moves' => ['g1f3', 'g8f6'], 'cp' => 10, 'mate' => null],
                'recaptures' => [['of' => 'played', 'line' => ['moves' => ['f2f3'], 'cp' => 0, 'mate' => null]], ['of' => 'nonsense', 'line' => ['moves' => ['f2f3']]]],
            ]]),
            $ply('rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1', 'e5', 'e7e5'),
        ];
        $saved = $this->postJson($url, ['plies' => $plies, 'accuracy' => ['white' => 20.0, 'black' => 100.0], 'feats' => ['backRankMate', 'fork', 'fork', 'not-a-feat']]);
        self::assertSame(15 + 2 * 5, $saved['reward']['xp']); // the review, and two fine moves
        $game = self::getContainer()->get(EntityManagerInterface::class)->getRepository(Game::class)->find($id);
        $evidence = $game->getAnalysis()[0]['evidence'];
        self::assertSame(['e7e5', 'g2g4', 'd8h4'], $evidence['reply']['moves']);
        self::assertArrayNotHasKey('threat', $evidence);
        self::assertSame(['g1f3', 'g8f6'], $evidence['second']['moves']);
        self::assertSame([['of' => 'played', 'line' => ['moves' => ['f2f3'], 'cp' => 0, 'mate' => null]]], $evidence['recaptures']);
        self::assertArrayNotHasKey('evidence', $game->getAnalysis()[1]);
        // Reviewed again: no more XP.
        self::assertSame(0, $this->postJson($url, ['plies' => $plies, 'accuracy' => [], 'feats' => ['fork']])['reward']['xp']);
    }

    public function testSettingsAreSaved(): void
    {
        $this->signIn();
        // The theme, on its own page: the switches of the settings are left as they are.
        $crawler = $this->client->request('GET', '/reglages/theme');
        $form = $crawler->filter('form[data-controller="autosubmit"]')->form();
        $form['settings[board]']->select('ardoise');
        $this->client->submit($form);
        // The moves' effects: the classic ones by default, the gold dust when chosen.
        $crawler = $this->client->request('GET', '/reglages/theme');
        self::assertSelectorExists('input[name="settings[effects]"][value="classique"][checked]');
        $form = $crawler->filter('form[data-controller="autosubmit"]')->form();
        $form['settings[effects]']->select('poussiere');
        $this->client->submit($form);
        $crawler = $this->client->request('GET', '/reglages');
        $form = $crawler->filter('form[data-controller="autosubmit"]')->form();
        $form['settings[sound]']->untick();
        // The notifications: all of them, then topic by topic.
        self::assertSelectorTextContains('.notify-sheet', 'Amis qui cherchent une partie');
        $form['settings[notifyCalls]']->untick();
        $this->client->submit($form);
        $user = self::getContainer()->get(UserRepository::class)->findOneByUsername('demo');
        self::assertSame('ardoise', $user->getSettings()['board']);
        self::assertSame('poussiere', $user->getSettings()['effects']);
        self::assertFalse($user->getSettings()['sound']);
        self::assertTrue($user->getSettings()['coordinates']);
        self::assertTrue($user->getSettings()['notifications']);
        self::assertFalse($user->getSettings()['notifyCalls']);
        self::assertTrue($user->getSettings()['notifyTurn']);
    }

    public function testWhenLichessRefusesTheAccountThePuzzlePagesSayWhy(): void
    {
        $this->signIn();
        // The session a test before may have had made is kept for a while.
        self::getContainer()->get('cache.app')->clear();
        FakeLichess::$refuses = true;
        try {
            // Each asks Lichess several things at once: the answers left unread must not bring the page down.
            foreach (['seance' => '/problemes', 'tableau-de-bord' => '/problemes/tableau-de-bord', 'course' => '/problemes/rush'] as $frame => $path) {
                $this->client->request('GET', $path, server: ['HTTP_TURBO_FRAME' => $frame]);
                self::assertResponseIsSuccessful($path);
                self::assertStringContainsString('relie-le à nouveau', html_entity_decode((string) $this->client->getResponse()->getContent()), $path);
            }
        } finally {
            FakeLichess::$refuses = false;
        }
    }

    /** The app that draws the tab bar gets the pages without theirs, and is told the badges; an older one keeps it. */
    public function testTheAppWithItsOwnTabBarGetsThePagesWithoutTheirs(): void
    {
        $this->signIn();
        $this->client->request('GET', '/', server: ['HTTP_USER_AGENT' => 'HortusChess/1.0.200; Hotwire Native Android; bridge-components: [haptics navigation tabs]']);
        self::assertResponseIsSuccessful();
        self::assertSelectorNotExists('nav.tabbar');
        self::assertSelectorExists('html.has-native-tabs');
        self::assertSelectorNotExists('meta[name="view-transition"]');
        self::assertSelectorExists('[data-controller="native-tabs"][data-native-tabs-signed-in-value="true"]');
        // What clears the phone's notifications once all is read (phoneNotices.ts) still finds the count.
        self::assertSelectorExists('[data-controller="native-tabs"][data-unread]');

        $this->client->request('GET', '/', server: ['HTTP_USER_AGENT' => 'HortusChess/1.0.181; Hotwire Native Android; bridge-components: [haptics navigation]']);
        self::assertSelectorExists('nav.tabbar');
        self::assertSelectorNotExists('[data-controller="native-tabs"]');
    }

    public function testTheAppWithItsOwnTabBarKnowsWhereItStepsAside(): void
    {
        $this->client->request('GET', '/native/android_v2.json');
        self::assertResponseIsSuccessful();
        $rules = json_decode((string) $this->client->getResponse()->getContent(), true)['rules'];
        self::assertContains('hidden', array_column(array_column($rules, 'properties'), 'tab_bar'));
        self::assertNotContains(true, array_column(array_column($rules, 'properties'), 'pull_to_refresh_enabled'));
        // Back from the sign-in page comes back to the welcome page: the app resets the tabs itself.
        self::assertNotContains('replace_root', array_column(array_column($rules, 'properties'), 'presentation'));
    }

    public function testAndroidsOwnPullToRefreshIsOffThePagesDrawTheirs(): void
    {
        $this->client->request('GET', '/native/android_v1.json');
        self::assertResponseIsSuccessful();
        $rules = json_decode((string) $this->client->getResponse()->getContent(), true)['rules'];
        self::assertContains(false, array_column(array_column($rules, 'properties'), 'pull_to_refresh_enabled'));
        self::assertNotContains(true, array_column(array_column($rules, 'properties'), 'pull_to_refresh_enabled'));
    }

    /** Five tabs, icons alone: the current one says so, « Jouer » counts the games waiting for the player's move. */
    public function testTheTabBarShowsWhereThePlayerIsAndWhatWaits(): void
    {
        $this->signIn();
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $demo = self::getContainer()->get(UserRepository::class)->findOneByUsername('demo');
        $em->createQuery('UPDATE '.SentNotification::class.' s SET s.readAt = CURRENT_TIMESTAMP() WHERE s.player = :player')
            ->setParameter('player', $demo)->execute();
        foreach (['abcd1234', 'efgh5678'] as $game) {
            $em->persist(new SentNotification($demo, 'turn-'.$game, new Notice('À toi de jouer', 'Ton coup', '/jouer/en-ligne/partie/'.$game, 'turn', 'turn-'.$game)));
        }
        $em->flush();

        $crawler = $this->client->request('GET', '/');
        self::assertCount(5, $crawler->filter('.tabbar .tab'));
        self::assertSame('Accueil, notifications non lues', $crawler->filter('.tabbar [aria-current]')->attr('aria-label'));
        self::assertSame('2', $crawler->filter('.tabbar .tab-play .tab-count')->text());
        self::assertStringContainsString('à toi de jouer dans 2 parties', (string) $crawler->filter('.tabbar .tab-play')->attr('aria-label'));
        // What clears the phone's notifications once all is read (phoneNotices.ts): the turns, and the friend requests.
        self::assertGreaterThanOrEqual(2, (int) $crawler->filter('.tabbar')->attr('data-unread'));

        $crawler = $this->client->request('GET', '/jouer');
        self::assertStringStartsWith('Jouer', (string) $crawler->filter('.tabbar [aria-current]')->attr('aria-label'));
        // Each page keeps its own button: nothing is taken from it by the bar any more.
        self::assertSelectorExists('#online-launch button[type="submit"]');
        self::assertSelectorNotExists('[data-dock-action]');
    }

    /** What waits or runs against the clock has no tab to leave by mistake; what one looks for is one tap away. */
    public function testTheWayBetweenTheScreens(): void
    {
        $this->signIn();
        $this->client->request('GET', '/jouer');
        self::assertSelectorExists('.page-header a[href="/jouer/en-ligne/parties"]');
        self::assertSelectorTextContains('.against[data-kind="niveau"]', 'Mon niveau');
        $this->client->request('GET', '/jouer/en-ligne/recherche?cadence=10%2B0');
        self::assertResponseIsSuccessful();
        self::assertSelectorNotExists('.tabbar');
        $this->client->request('GET', '/regarder');
        self::assertSelectorExists('.back[href="/apprendre"]');

        // Signing out is with the account, in the settings, and nowhere else.
        $this->client->request('GET', '/reglages');
        self::assertSelectorCount(1, 'a[href="/deconnexion"]');
        $this->client->request('GET', '/profil');
        self::assertSelectorNotExists('a[href="/deconnexion"]');

        // The end of a game: its review, another one. Reporting and blocking are in the game's options.
        $this->client->request('GET', '/jouer/en-ligne/partie/corresp1');
        self::assertSelectorCount(2, '.end-sheet a');
        self::assertSelectorExists('.options-sheet [data-action~="player-sheet#block"]');
    }

    private function signIn(): void
    {
        $this->client->loginUser(self::getContainer()->get(UserRepository::class)->findOneByUsername('demo'));
    }

    /** @return array<string, mixed> */
    private function postJson(string $url, array $body): array
    {
        $this->client->request('GET', '/analyse');
        $token = $this->client->getCrawler()->filter('meta[name="csrf-token"]')->attr('content');
        $this->client->request('POST', $url, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_X_CSRF_TOKEN' => $token], content: json_encode($body));
        self::assertResponseIsSuccessful();

        return json_decode($this->client->getResponse()->getContent(), true);
    }
}
