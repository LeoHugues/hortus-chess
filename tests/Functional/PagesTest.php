<?php

namespace App\Tests\Functional;

use App\DataFixtures\AppFixtures;
use App\Entity\Game;
use App\Entity\Puzzle;
use App\Repository\UserRepository;
use Doctrine\Common\DataFixtures\Executor\ORMExecutor;
use Doctrine\Common\DataFixtures\Loader;
use Doctrine\Common\DataFixtures\Purger\ORMPurger;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Tools\SchemaTool;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Every page opens for a signed-in player, and the JSON endpoints answer. */
final class PagesTest extends WebTestCase
{
    private static bool $loaded = false;

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        $em = self::getContainer()->get(EntityManagerInterface::class);
        if (!self::$loaded) {
            // The schema and the demo data, once (DAMA rolls each test back to this state).
            \DAMA\DoctrineTestBundle\Doctrine\DBAL\StaticDriver::setKeepStaticConnections(false);
            // Doctrine ORM 3.8 deprecates building the schema without the schema editor API.
            $em->getConfiguration()->setUseSchemaEditorApi(true);
            $tool = new SchemaTool($em);
            $tool->dropDatabase();
            $tool->createSchema($em->getMetadataFactory()->getAllMetadata());
            $loader = new Loader();
            $loader->addFixture(self::getContainer()->get(AppFixtures::class));
            (new ORMExecutor($em, new ORMPurger()))->execute($loader->getFixtures());
            \DAMA\DoctrineTestBundle\Doctrine\DBAL\StaticDriver::setKeepStaticConnections(true);
            self::$loaded = true;
        }
    }

    public function testAnonymousVisitorsAreSentToTheLoginPage(): void
    {
        $this->client->request('GET', '/');
        self::assertResponseRedirects('/connexion');
        $this->client->request('GET', '/connexion');
        self::assertResponseIsSuccessful();
        $this->client->request('GET', '/inscription');
        self::assertResponseIsSuccessful();
    }

    public function testSigningUp(): void
    {
        $crawler = $this->client->request('GET', '/inscription');
        $form = $crawler->selectButton('C’est parti')->form([
            'registration[username]' => 'nouvelle',
            'registration[email]' => 'nouvelle@example.org',
            'registration[plainPassword]' => 'un-mot-de-passe',
            'registration[start]' => 'confirme',
        ]);
        $this->client->submit($form);
        self::assertResponseRedirects('/');
        $user = self::getContainer()->get(UserRepository::class)->findOneByUsername('nouvelle');
        self::assertSame(16, $user->getPathLevel());
        self::assertSame(1600.0, $user->getPuzzleRating());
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
        foreach (['/', '/jouer', '/jouer/bot/gaspard?cadence=5%2B3', '/problemes', '/problemes/parcours', '/problemes/entrainement',
            '/problemes/themes', '/problemes/themes/mate', '/problemes/du-jour', '/problemes/a-refaire', '/problemes/rush',
            '/problemes/tableau-de-bord', '/erreurs', '/apprendre', '/apprendre/lecon/la-fourchette', '/apprendre/ouverture/italienne',
            '/regarder', '/regarder/tv/blitz', '/profil', '/joueur/margot_k', '/profil/modifier', '/reglages', '/comptes', '/amis',
            '/amis?q=ma', '/parties', '/parties?source=bot&resultat=win', '/analyse', '/analyse?pgn=1.e4%20e5'] as $url) {
            yield $url => [$url];
        }
    }

    public function testAGameAndItsReview(): void
    {
        $this->signIn();
        $game = self::getContainer()->get(EntityManagerInterface::class)->getRepository(Game::class)->findOneBy([]);
        $this->client->request('GET', '/parties/'.$game->getId());
        self::assertResponseIsSuccessful();
        self::assertSelectorExists('[data-controller="analysis"]');
    }

    public function testAPuzzleResultMovesTheRating(): void
    {
        $this->signIn();
        $puzzle = self::getContainer()->get(EntityManagerInterface::class)->getRepository(Puzzle::class)->findOneBy([], ['rating' => 'DESC']);
        $answer = $this->postJson('/problemes/'.$puzzle->getId().'/resultat?mode=rated', ['solved' => true, 'helped' => false, 'seconds' => 10]);
        self::assertTrue($answer['solved']);
        self::assertGreaterThan(0, $answer['ratingDiff']);
        self::assertGreaterThan(0, $answer['reward']['xp']);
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

    public function testSettingsAreSaved(): void
    {
        $this->signIn();
        $crawler = $this->client->request('GET', '/reglages');
        $form = $crawler->filter('form[data-controller="autosubmit"]')->form();
        $form['settings[board]']->select('ardoise');
        $form['settings[sound]']->untick();
        $this->client->submit($form);
        $user = self::getContainer()->get(UserRepository::class)->findOneByUsername('demo');
        self::assertSame('ardoise', $user->getSettings()['board']);
        self::assertFalse($user->getSettings()['sound']);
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
