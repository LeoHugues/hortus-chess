<?php

namespace App\Tests\Functional;

use App\Entity\Friendship;
use App\Entity\GameCall;
use App\Entity\SentNotification;
use App\Entity\User;
use App\Lichess\LichessOAuth;
use App\Play\GameCalls;
use App\Repository\GameCallRepository;
use App\Repository\SentNotificationRepository;
use App\Repository\UserRepository;
use App\Tests\Lichess\FakeLichess;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** « 3 + 2, qui vient ? » : a player calls their friends, and the first who accepts plays. */
final class CallsTest extends WebTestCase
{
    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        DemoDatabase::ensure(self::getContainer());
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $em->createQuery('DELETE FROM '.SentNotification::class.' s')->execute();
        $em->createQuery('DELETE FROM '.GameCall::class.' c')->execute();
        foreach (['nadia' => 'Nadia', 'margot_k' => 'Margot'] as $username => $lichess) {
            $this->player($username)->linkLichess($lichess, 'jeton-'.$username, LichessOAuth::SCOPES);
        }
        $em->flush();
        FakeLichess::$posted = [];
    }

    protected function tearDown(): void
    {
        FakeLichess::$refuses = false;
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $em->createQuery('DELETE FROM '.GameCall::class.' c')->execute();
        // The other tests know Nadia and Margot without Lichess.
        foreach (['nadia', 'margot_k'] as $username) {
            $this->player($username)->forgetLichess();
        }
        $em->flush();
        parent::tearDown();
    }

    public function testTheFirstFriendWhoAcceptsPlays(): void
    {
        $call = $this->callAsDemo(['couleur' => 'white', 'classee' => '1']);
        self::assertSelectorTextContains('[data-controller="call"]', '3 + 2, qui vient ?');
        self::assertSelectorTextContains('[data-controller="call"]', 'tu as les blancs');
        self::assertSelectorExists('[data-call-target="part"][data-state="open"]:not([hidden])');
        // Nothing goes to Lichess before someone comes.
        self::assertSame([], FakeLichess::$posted);

        foreach (['nadia', 'margot_k'] as $friend) {
            $inbox = $this->inbox($friend);
            self::assertCount(1, $inbox);
            self::assertSame('demo cherche une partie', $inbox[0]->getTitle());
            self::assertSame('Blitz 3 + 2, classée : le premier qui accepte joue.', $inbox[0]->getBody());
            self::assertSame(GameCalls::path($call), $inbox[0]->getPath());
        }

        $this->signIn('nadia');
        // On their home page too, among what waits.
        $this->client->request('GET', '/accueil/en-ligne');
        self::assertSelectorExists('form[action="'.GameCalls::path($call).'/prendre"]');
        $this->client->request('GET', GameCalls::path($call));
        self::assertSelectorTextContains('[data-controller="call"]', 'demo cherche une partie');
        self::assertSelectorTextContains('[data-controller="call"]', 'tu as les noirs');
        self::assertTrue($this->inbox('nadia')[0]->isRead());
        $this->client->submitForm('J’y vais');
        self::assertResponseRedirects('/jouer/en-ligne/partie/chal0001');

        // The challenge, sent by the one who accepts and accepted by the one who called.
        self::assertSame(['/api/challenge/demo_lichess', '/api/challenge/chal0001/accept'], array_column(FakeLichess::$posted, 'path'));
        self::assertEquals(['rated' => 'true', 'color' => 'black', 'variant' => 'standard', 'clock_limit' => '180', 'clock_increment' => '2'], FakeLichess::$posted[0]['body']);

        // Margot is too late, and her notice is gone.
        self::assertTrue($this->inbox('margot_k')[0]->isRead());
        $this->signIn('margot_k');
        $this->client->request('GET', GameCalls::path($call));
        self::assertSelectorTextContains('[data-state="taken"]:not([hidden])', 'Trop tard : nadia a pris la partie.');
        self::assertNull($this->state($call)['gameUrl']);
        $this->client->request('GET', '/accueil/en-ligne');
        self::assertSelectorNotExists('form[action="'.GameCalls::path($call).'/prendre"]');
        $this->client->request('POST', GameCalls::path($call).'/prendre', ['_token' => $this->token()]);
        self::assertResponseRedirects(GameCalls::path($call));
        self::assertCount(2, FakeLichess::$posted);

        // The one who called is led to the game, by their page or by the notice.
        $this->signIn('demo');
        self::assertSame('/jouer/en-ligne/partie/chal0001', $this->state($call)['gameUrl']);
        self::assertSame('nadia répond à ton appel (3 + 2) : à vous de jouer !', $this->inbox('demo')[0]->getBody());
        $this->client->request('GET', GameCalls::path($call));
        self::assertResponseRedirects('/jouer/en-ligne/partie/chal0001');
    }

    public function testACallIsWithdrawnReplacedAndEndsByItself(): void
    {
        $first = $this->callAsDemo();
        $second = $this->callAsDemo(['cadence' => '5+0']);
        self::assertSame('over', $this->state($first)['state']);
        self::assertSame('open', $this->state($second)['state']);
        // Kept for the next time: « Tous » is chosen, the same cadence too.
        $this->client->request('GET', '/jouer');
        self::assertSelectorExists('input[name="contre"][value="ami"][checked]');
        self::assertSelectorExists('input[name="ami"][value="*"][checked]');
        self::assertSelectorExists('input[name="cadence"][value="5+0"][checked]');
        self::assertSelectorTextContains('form[action="/jouer/en-ligne/lancer"] button [data-situation="amis"]:not([hidden])', 'Appeler mes amis');

        // A friend cannot withdraw it, its player can.
        $this->signIn('nadia');
        $this->withdraw($second);
        self::assertResponseStatusCodeSame(404);
        $this->signIn('demo');
        $this->withdraw($second);
        self::assertResponseIsSuccessful();
        self::assertSame('over', $this->state($second)['state']);
        self::assertSame([], array_filter($this->inbox('nadia'), static fn (SentNotification $notice) => !$notice->isRead()));

        // Nobody came in time: the notice goes with the call.
        $third = $this->callAsDemo();
        self::assertCount(1, array_filter($this->inbox('nadia'), static fn (SentNotification $notice) => !$notice->isRead()));
        self::getContainer()->get(EntityManagerInterface::class)->getConnection()->executeStatement("UPDATE game_call SET expires_at = '2020-01-01 00:00:00' WHERE id = ?", [$third->getId()]);
        $this->client->request('GET', GameCalls::path($third));
        self::assertSelectorTextContains('[data-state="over"]:not([hidden])', 'Personne n’était disponible');
        self::assertSame('over', $this->state($third)['state']);
        self::assertSame([], array_filter($this->inbox('nadia'), static fn (SentNotification $notice) => !$notice->isRead()));
        $this->signIn('nadia');
        $this->client->request('POST', GameCalls::path($third).'/prendre', ['_token' => $this->token()]);
        self::assertSame([], FakeLichess::$posted);
    }

    public function testACallLichessRefusesWaitsAgain(): void
    {
        $call = $this->callAsDemo();
        $this->signIn('nadia');
        $token = $this->token();
        FakeLichess::$refuses = true;
        $this->client->request('POST', GameCalls::path($call).'/prendre', ['_token' => $token]);
        self::assertResponseRedirects(GameCalls::path($call));
        FakeLichess::$refuses = false;
        $state = $this->state($call);
        self::assertSame(['open', null], [$state['state'], $state['taker']]);
    }

    public function testOnlyFriendsSeeACall(): void
    {
        $call = $this->callAsDemo();
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $friendship = $em->getRepository(Friendship::class)->findOneBy(['requester' => $this->player('demo'), 'addressee' => $this->player('nadia')])
            ?? $em->getRepository(Friendship::class)->findOneBy(['requester' => $this->player('nadia'), 'addressee' => $this->player('demo')]);
        $pair = [$friendship->getRequester()->getUsername(), $friendship->getAddressee()->getUsername()];
        $em->remove($friendship);
        $em->flush();
        try {
            $this->signIn('nadia');
            foreach (['', '/etat'] as $page) {
                $this->client->request('GET', GameCalls::path($call).$page);
                self::assertResponseStatusCodeSame(404);
            }
        } finally {
            $em = self::getContainer()->get(EntityManagerInterface::class);
            $again = new Friendship($this->player($pair[0]), $this->player($pair[1]));
            $again->accept();
            $em->persist($again);
            $em->flush();
        }
    }

    public function testTheHomePageLeadsToTheFriends(): void
    {
        $this->signIn('demo');
        $crawler = $this->client->request('GET', '/');
        // At the top: their faces and how many they are, leading to the page of the friends.
        $friends = $crawler->filter('.home-top a.home-friends[href="/amis"]');
        self::assertCount(1, $friends);
        self::assertGreaterThan(0, $friends->filter('.avatar')->count());
        self::assertMatchesRegularExpression('/^Mes amis : \d+$/', (string) $friends->attr('aria-label'));
    }

    public function testBlitzAgainstAStrangerIsNotPlayedHere(): void
    {
        $this->signIn('demo');
        $crawler = $this->client->request('GET', '/jouer');
        $this->client->request('POST', '/jouer/en-ligne/lancer', ['_token' => $this->token(), 'contre' => 'niveau', 'cadence' => '3+0']);
        self::assertResponseRedirects('/jouer');
        // Nor is the bullet, whoever comes.
        $this->client->request('POST', '/jouer/en-ligne/lancer', ['_token' => $this->token(), 'contre' => 'ami', 'ami' => '*', 'cadence' => '1+0']);
        self::assertResponseRedirects('/jouer');
        self::assertSame([], FakeLichess::$posted);
        self::assertCount(1, $crawler->filter('a[data-launch-target="elsewhere"][target="_blank"]'));
    }

    /** @param array<string, string> $choices */
    private function callAsDemo(array $choices = []): GameCall
    {
        $this->signIn('demo');
        $this->client->request('POST', '/jouer/en-ligne/lancer', $choices + ['_token' => $this->token(), 'contre' => 'ami', 'ami' => '*', 'cadence' => '3+2']);
        $calls = self::getContainer()->get(GameCallRepository::class)->openOf([$this->player('demo')]);
        self::assertCount(1, $calls);
        self::assertResponseRedirects(GameCalls::path($calls[0]));
        $this->client->followRedirect();
        self::assertResponseIsSuccessful();

        return $calls[0];
    }

    /** @return array{state: string, seconds: int, taker: ?string, gameUrl: ?string} */
    private function state(GameCall $call): array
    {
        $this->client->request('GET', GameCalls::path($call).'/etat');
        self::assertResponseIsSuccessful();

        return json_decode((string) $this->client->getResponse()->getContent(), true);
    }

    private function withdraw(GameCall $call): void
    {
        $csrf = $this->client->request('GET', '/jouer')->filter('meta[name="csrf-token"]')->attr('content');
        $this->client->request('POST', GameCalls::path($call).'/retirer', server: ['HTTP_X_CSRF_TOKEN' => $csrf, 'CONTENT_TYPE' => 'application/json'], content: '{}');
    }

    private function token(): string
    {
        return (string) $this->client->request('GET', '/jouer')->filter('form[action="/jouer/en-ligne/lancer"] input[name="_token"]')->attr('value');
    }

    private function player(string $username): User
    {
        return self::getContainer()->get(UserRepository::class)->findOneByUsername($username);
    }

    /** @return list<SentNotification> the latest first */
    private function inbox(string $username): array
    {
        self::getContainer()->get(EntityManagerInterface::class)->clear();

        return self::getContainer()->get(SentNotificationRepository::class)->inbox($this->player($username));
    }

    private function signIn(string $username): void
    {
        $this->client->loginUser($this->player($username));
    }
}
