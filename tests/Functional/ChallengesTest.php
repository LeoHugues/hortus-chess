<?php

namespace App\Tests\Functional;

use App\Entity\Friendship;
use App\Entity\SentNotification;
use App\Lichess\LichessOAuth;
use App\Repository\FriendshipRepository;
use App\Repository\SentNotificationRepository;
use App\Repository\UserRepository;
use App\Tests\Lichess\FakeLichess;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\DomCrawler\Crawler;
use Symfony\Component\DomCrawler\Form;

/** Challenging a friend, and what the friends are told: the challenges, their answers, the friend requests. */
final class ChallengesTest extends WebTestCase
{
    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        DemoDatabase::ensure(self::getContainer());
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $em->createQuery('DELETE FROM '.SentNotification::class.' s')->execute();
        // Nadia and Margot play on Lichess too (FakeLichess: a challenge sent to Nadia, one received from Margot).
        $users = self::getContainer()->get(UserRepository::class);
        foreach (['nadia' => 'Nadia', 'margot_k' => 'Margot'] as $username => $lichess) {
            $user = $users->findOneByUsername($username);
            if (null === $user->getLichessUsername()) {
                $user->linkLichess($lichess, 'jeton-'.$username, LichessOAuth::SCOPES);
            }
        }
        $em->flush();
    }

    protected function tearDown(): void
    {
        // The other tests know Nadia and Margot without Lichess.
        $users = self::getContainer()->get(UserRepository::class);
        foreach (['nadia', 'margot_k'] as $username) {
            $users->findOneByUsername($username)?->forgetLichess();
        }
        self::getContainer()->get(EntityManagerInterface::class)->flush();
        parent::tearDown();
    }

    public function testAChallengeWithAClockIsSentByTheWaitingPage(): void
    {
        $this->signIn('demo');
        $crawler = $this->client->request('GET', '/jouer?defi=nadia');
        self::assertSelectorExists('input[name="contre"][value="ami"][checked]');
        self::assertSelectorExists('input[name="ami"][value="Nadia"][checked]');
        self::assertSelectorTextContains('form[action="/jouer/en-ligne/lancer"] button [data-situation="ami"]:not([hidden])', 'Défier nadia');
        $form = $this->launch($crawler);
        $form['cadence']->select('10+5');
        $form['couleur']->select('white');
        FakeLichess::$posted = [];
        $this->client->submit($form);
        // Not sent from the server: it would expire after 20 seconds.
        self::assertSame([], FakeLichess::$posted);
        self::assertResponseRedirects('/jouer/en-ligne/defi?adversaire=Nadia&cadence=10%2B5&couleur=white');

        $this->client->followRedirect();
        self::assertResponseIsSuccessful();
        self::assertSelectorExists('[data-controller="challenge-wait"][data-challenge-wait-username-value="Nadia"][data-challenge-wait-limit-value="600"][data-challenge-wait-increment-value="5"][data-challenge-wait-rated-value="false"]');
        self::assertSelectorTextContains('[data-challenge-wait-target="hint"]', 'nadia reçoit une notification');

        // Once Lichess has it, the page says so: Nadia is told, once.
        $this->postJson('/jouer/en-ligne/defi/chal0001/envoye', []);
        self::assertTrue(json_decode((string) $this->client->getResponse()->getContent(), true)['told']);
        $this->postJson('/jouer/en-ligne/defi/chal0001/envoye', []);
        self::assertFalse(json_decode((string) $this->client->getResponse()->getContent(), true)['told']);
        // A challenge Lichess does not know: no one is told.
        $this->postJson('/jouer/en-ligne/defi/inconnu1/envoye', []);
        self::assertFalse(json_decode((string) $this->client->getResponse()->getContent(), true)['told']);

        $inbox = $this->inbox('nadia');
        self::assertCount(1, $inbox);
        self::assertSame('Nouveau défi', $inbox[0]->getTitle());
        // By the name Nadia knows the challenger by here.
        self::assertSame('demo te défie : 3 j par coup, partie classée.', $inbox[0]->getBody());
    }

    public function testACorrespondenceChallengeToAFriendTellsThemAtOnce(): void
    {
        $this->signIn('demo');
        $crawler = $this->client->request('GET', '/jouer');
        $form = $this->launch($crawler);
        $form['contre']->select('pseudo');
        $form['pseudo'] = 'Nadia';
        $form['cadence']->select('3j');
        $this->client->submit($form);
        self::assertResponseRedirects('/jouer/en-ligne/parties');
        $this->client->followRedirect();
        self::assertSelectorTextContains('body', 'qui vient d’être prévenu');
        self::assertSame('Nouveau défi', $this->inbox('nadia')[0]->getTitle());
    }

    public function testOneCannotChallengeOneself(): void
    {
        $this->signIn('demo');
        $crawler = $this->client->request('GET', '/jouer');
        $form = $this->launch($crawler);
        $form['contre']->select('pseudo');
        $form['pseudo'] = 'demo_lichess';
        FakeLichess::$posted = [];
        $this->client->submit($form);
        self::assertResponseRedirects('/jouer');
        self::assertSame([], FakeLichess::$posted);
    }

    public function testDecliningAChallengeTellsTheOneWhoSentIt(): void
    {
        $this->signIn('demo');
        $crawler = $this->client->request('GET', '/notifications', server: ['HTTP_TURBO_FRAME' => 'defis']);
        $form = $crawler->filter('form[action="/jouer/en-ligne/defi/chalin01/refuser"]')->form();
        FakeLichess::$posted = [];
        $this->client->submit($form);
        self::assertResponseRedirects('/notifications');
        self::assertSame('/api/challenge/chalin01/decline', FakeLichess::$posted[0]['path']);

        $inbox = $this->inbox('margot_k');
        self::assertCount(1, $inbox);
        self::assertSame('Défi refusé', $inbox[0]->getTitle());
        self::assertSame('demo a refusé ton défi (3 j par coup).', $inbox[0]->getBody());
    }

    public function testAcceptingAChallengeOpensTheGameAndTellsTheOneWhoSentIt(): void
    {
        $this->signIn('demo');
        $crawler = $this->client->request('GET', '/notifications', server: ['HTTP_TURBO_FRAME' => 'defis']);
        $this->client->submit($crawler->filter('form[action="/jouer/en-ligne/defi/chalin01/accepter"]')->form());
        self::assertResponseRedirects('/jouer/en-ligne/partie/chalin01');
        self::assertSame('/jouer/en-ligne/partie/chalin01', $this->inbox('margot_k')[0]->getPath());
    }

    public function testAnAnswerToAChallengeGoneSaysSo(): void
    {
        $this->signIn('demo');
        $crawler = $this->client->request('GET', '/notifications', server: ['HTTP_TURBO_FRAME' => 'defis']);
        $token = $crawler->filter('form[action="/jouer/en-ligne/defi/chalin01/accepter"] input[name="_token"]')->attr('value');
        $this->client->request('POST', '/jouer/en-ligne/defi/disparu1/accepter', ['_token' => $token, 'retour' => 'notifications']);
        self::assertResponseRedirects('/notifications');
        $this->client->followRedirect();
        self::assertSelectorTextContains('body', 'Ce défi n’est plus valable');
    }

    public function testAFriendRequestAndItsAnswerAreTold(): void
    {
        $this->signIn('jules_fou');
        $crawler = $this->client->request('GET', '/joueur/nadia');
        $this->client->submit($crawler->selectButton('Ajouter en ami')->form());
        $request = $this->inbox('nadia');
        self::assertSame('Demande d’ami', $request[0]->getTitle());
        self::assertSame('jules_fou veut être ton ami.', $request[0]->getBody());

        // Nadia sees it on the notifications page, counted once, and accepts.
        $this->signIn('nadia');
        $this->client->request('GET', '/');
        self::assertSelectorTextContains('a[href="/notifications"] .dot-count', '1');
        $crawler = $this->client->request('GET', '/notifications');
        $this->client->submit($crawler->filter('form[action^="/amis/"][action$="/accepter"]')->form());
        self::assertResponseRedirects('/notifications');
        self::assertSame('Nouvel ami', $this->inbox('jules_fou')[0]->getTitle());

        $users = self::getContainer()->get(UserRepository::class);
        $friendship = self::getContainer()->get(FriendshipRepository::class)->between($users->findOneByUsername('jules_fou'), $users->findOneByUsername('nadia'));
        self::assertInstanceOf(Friendship::class, $friendship);
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $em->remove($friendship);
        $em->flush();
    }

    public function testAFriendsProfileOffersAChallenge(): void
    {
        $this->signIn('demo');
        $this->client->request('GET', '/joueur/nadia');
        self::assertSelectorExists('a[href="/jouer?defi=Nadia"]');
    }

    /** The form of the « En ligne » tab. */
    private function launch(Crawler $page): Form
    {
        return $page->filter('form[action="/jouer/en-ligne/lancer"]')->form();
    }

    /** @return list<SentNotification> */
    private function inbox(string $username): array
    {
        $container = self::getContainer();
        $container->get(EntityManagerInterface::class)->clear();

        return $container->get(SentNotificationRepository::class)->inbox($container->get(UserRepository::class)->findOneByUsername($username));
    }

    private function signIn(string $username): void
    {
        $this->client->loginUser(self::getContainer()->get(UserRepository::class)->findOneByUsername($username));
    }

    /** @param array<string, mixed> $body */
    private function postJson(string $url, array $body): void
    {
        $this->client->request('GET', '/analyse');
        $token = $this->client->getCrawler()->filter('meta[name="csrf-token"]')->attr('content');
        $this->client->request('POST', $url, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_X_CSRF_TOKEN' => $token], content: json_encode($body));
    }
}
