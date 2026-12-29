<?php

namespace App\Tests\Functional;

use App\Entity\Game;
use App\Entity\User;
use App\Repository\UserRepository;
use App\Settings\Settings;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** The coach the player chose is the only one they see and hear; Véra introduces herself once to those who were here before her. */
final class CoachTest extends WebTestCase
{
    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        DemoDatabase::ensure(self::getContainer());
    }

    protected function tearDown(): void
    {
        $this->choose([]);
        parent::tearDown();
    }

    /** Neither the name of the other coach, nor their face, nor (a few of) their words. */
    #[DataProvider('screens')]
    public function testNoScreenShowsTheOtherCoach(string $url, string $michel = '', string $vera = ''): void
    {
        $url = str_replace('{partie}', (string) $this->em()->getRepository(Game::class)->findOneBy([])?->getId(), $url);
        foreach (['michel' => ['Véra', $michel, $vera], 'vera' => ['Michel', $vera, $michel]] as $coach => [$other, $said, $unsaid]) {
            // Véra has been introduced already: her card on the home page has its own test.
            $this->choose(['coach' => $coach, 'habits' => ['coach-met' => 'vera']]);
            $crawler = $this->client->request('GET', $url);
            self::assertResponseIsSuccessful();
            $html = $this->shown();
            self::assertStringNotContainsString($other, $html, \sprintf('%s, with %s.', $url, $coach));
            foreach ($crawler->filter('svg.michel') as $face) {
                self::assertSame('vera' === $coach, str_contains($face->getAttribute('class'), 'vera'), $url);
            }
            if ('' !== $said) {
                self::assertStringContainsString($said, $html);
                self::assertStringNotContainsString($unsaid, $html);
            }
        }
    }

    public static function screens(): iterable
    {
        yield 'home' => ['/'];
        yield 'the live part of the home' => ['/accueil/en-ligne'];
        yield 'the review of a game' => ['/parties/{partie}'];
        yield 'the analysis board' => ['/analyse?pgn=1.e4%20e5'];
        yield 'the training' => ['/problemes'];
        yield 'a puzzle' => ['/problemes/entrainement'];
        yield 'the race of the day' => ['/problemes/rush'];
        yield 'a race of one’s own' => ['/problemes/rush?minutes=3', 'Moi, je dis qu’on peut faire mieux', 'Combien, cette fois ?'];
        yield 'the mistakes' => ['/erreurs'];
        yield 'the lessons' => ['/apprendre'];
        yield 'a lesson' => ['/apprendre/lecon/la-piece-en-prise', 'Une pièce noire n’est gardée par personne.', 'Quelle pièce noire n’est gardée par personne ?'];
        yield 'an opening' => ['/apprendre/ouverture/petrov', 'Plutôt que défendre, on attaque e4 !', 'Faut-il défendre ? Non : on attaque e4.'];
        yield 'an endgame' => ['/apprendre/finale/le-carre-du-pion', 'Le pion blanc file vers h8.', 'Ton roi peut-il rattraper le pion ?'];
        yield 'a bot' => ['/jouer/bot/gaspard?cadence=5%2B3'];
        yield 'the profile' => ['/profil'];
        yield 'the settings' => ['/reglages'];
        yield 'the notifications' => ['/notifications'];
        yield 'the friends' => ['/amis'];
    }

    public function testTheCoachIsChosenInTheTheme(): void
    {
        $this->choose(['notifyTurn' => false, 'habits' => ['clock-bot' => '5+3']]);
        $crawler = $this->client->request('GET', '/reglages/theme');
        self::assertSelectorExists('.coach-card input[value="michel"][checked]');
        $form = $crawler->filter('form[data-controller="autosubmit"]')->form();
        $form['settings[coach]']->select('vera');
        $this->client->submit($form);
        self::assertResponseRedirects('/reglages/theme');

        $player = $this->demo();
        self::assertSame('vera', Settings::coachOf($player)['id']);
        // The rest of what is kept with the settings is still there.
        self::assertFalse(Settings::of($player)['notifyTurn']);
        self::assertSame('5+3', $player->getSettings()['habits']['clock-bot']);
        // Chosen here, the coaches are known: no introduction on the home page, even back with Michel.
        $this->client->request('GET', '/');
        self::assertSelectorTextContains('.coach-home .coach-name', 'Véra · ta coach');
        self::assertSelectorNotExists('#meet-vera');
        $form['settings[coach]']->select('michel');
        $this->client->submit($form);
        $this->client->request('GET', '/');
        self::assertSelectorTextContains('.coach-home .coach-name', 'Michel · ton coach');
        self::assertSelectorNotExists('#meet-vera');
    }

    #[DataProvider('answers')]
    public function testVeraIntroducesHerselfOnce(string $button, string $coach): void
    {
        $this->choose([]);
        $crawler = $this->client->request('GET', '/');
        // Michel is still the coach; she says it herself, and stays until the player answers.
        self::assertSelectorTextContains('.coach-home .coach-name', 'Michel');
        self::assertSelectorTextContains('#meet-vera', 'Véra');
        self::assertCount(1, $crawler->filter('.sheet svg.michel.vera'));
        self::assertCount(1, $crawler->filter('.page .btn-primary'), 'One clay button on the page, the coach’s.');
        $this->client->request('GET', '/');
        self::assertSelectorExists('#meet-vera');

        $this->client->submit($crawler->selectButton($button)->form());
        self::assertResponseRedirects('/');
        $this->client->followRedirect();
        self::assertSelectorNotExists('#meet-vera');
        self::assertSelectorTextContains('.coach-home .coach-name', $coach);
        self::assertSelectorTextContains('.flash', $coach.' t’accompagne');
    }

    public static function answers(): iterable
    {
        yield 'yes' => ['Essayer Véra', 'Véra'];
        yield 'no' => ['Garder Michel', 'Michel'];
    }

    public function testANewPlayerChoosesTheirCoachThenTheirTable(): void
    {
        $name = 'nouveau_'.bin2hex(random_bytes(4));
        $this->em()->persist($player = (new User())->setUsername($name)->setEmail($name.'@example.org'));
        $this->em()->flush();
        $this->client->loginUser($player);

        $crawler = $this->client->request('GET', '/bienvenue');
        // Michel is proposed, the choice is open.
        self::assertSelectorExists('.coach-card input[value="michel"][checked]');
        $form = $crawler->filter('form[action="/bienvenue/coach"]')->form();
        $form['settings[coach]']->select('vera');
        $this->client->submit($form);
        self::assertResponseRedirects('/bienvenue?etape=lichess');

        $crawler = $this->client->request('GET', '/bienvenue?etape=table');
        self::assertCount(\count(Settings::TABLES), $crawler->filter('.table-grid .table-card'));
        self::assertSelectorExists('.table-card input[value="hortus"][checked]');
        $form = $crawler->selectButton('C’est parti !')->form();
        $form['settings[table]']->select('club');
        $this->client->submit($form);
        self::assertResponseRedirects('/');
        $this->client->followRedirect();
        self::assertSelectorTextContains('.coach-home .coach-name', 'Véra · ta coach');
        self::assertSelectorNotExists('#meet-vera');
        self::assertSelectorExists('body[data-table="club"][data-pieces="merida"]');

        $this->em()->clear();
        $settings = Settings::of(self::getContainer()->get(UserRepository::class)->findOneByUsername($name));
        self::assertSame(['vera', 'club', 'tournoi', 'merida'], [$settings['coach'], $settings['table'], $settings['board'], $settings['pieces']]);
    }

    /** In the app, the notifications come right after the coach; a new player who keeps Michel hears nothing of Véra either. */
    public function testMichelIsKeptInTheApp(): void
    {
        $name = 'nouveau_'.bin2hex(random_bytes(4));
        $this->em()->persist($player = (new User())->setUsername($name)->setEmail($name.'@example.org'));
        $this->em()->flush();
        $this->client->loginUser($player);
        $app = ['HTTP_USER_AGENT' => 'HortusChess; Hotwire Native Android; bridge-components: [notifications]'];
        $crawler = $this->client->request('GET', '/bienvenue', server: $app);
        $this->client->submit($crawler->filter('form[action="/bienvenue/coach"]')->form(), [], $app);
        self::assertResponseRedirects('/bienvenue?etape=notifications');
        $crawler = $this->client->request('GET', '/bienvenue?etape=table', server: $app);
        $this->client->submit($crawler->selectButton('C’est parti !')->form(), [], $app);
        $this->client->request('GET', '/');
        self::assertSelectorTextContains('.coach-home .coach-name', 'Michel');
        self::assertSelectorNotExists('#meet-vera');
    }

    public function testAVisitorMeetsMichel(): void
    {
        $crawler = $this->client->request('GET', '/');
        self::assertSelectorTextContains('.coach-name', 'Michel');
        self::assertCount(0, $crawler->filter('svg.vera'));
    }

    /**
     * The page as it is read, what its controllers are given (JSON) included. Without the head, which names the files of the
     * code, Michel.ts among them. A space is a space, breaking or not.
     */
    private function shown(): string
    {
        $page = (string) $this->client->getResponse()->getContent();
        $body = str_replace("\u{A0}", ' ', html_entity_decode(strstr($page, '<body') ?: $page));

        return (string) preg_replace_callback('/\\\\u([0-9a-f]{4})/', static fn (array $m): string => mb_chr((int) hexdec($m[1])), $body);
    }

    /** @param array<string, mixed> $settings the only ones the demo player has chosen */
    private function choose(array $settings): void
    {
        $this->demo()->setSettings($settings);
        $this->em()->flush();
        $this->client->loginUser($this->demo());
    }

    private function demo(): User
    {
        $demo = self::getContainer()->get(UserRepository::class)->findOneByUsername('demo');
        $this->em()->refresh($demo);

        return $demo;
    }

    private function em(): EntityManagerInterface
    {
        return self::getContainer()->get(EntityManagerInterface::class);
    }
}
