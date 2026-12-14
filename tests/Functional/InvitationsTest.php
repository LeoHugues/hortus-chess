<?php

namespace App\Tests\Functional;

use App\Entity\Invitation;
use App\Entity\User;
use App\Invitation\Invitations;
use App\Repository\FriendshipRepository;
use App\Repository\InvitationRepository;
use App\Sso\PocketId;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\JsonMockResponse;

/** Inviting friends, and a friend joining with a link (against a fake Pocket ID). */
final class InvitationsTest extends WebTestCase
{
    private const ISSUER = 'https://id.example.test';
    private const GROUP = 'groupe-hortus';

    private KernelBrowser $client;

    /** @var list<array{method: string, url: string, body: mixed}> what the fake Pocket ID was asked */
    private array $calls = [];

    /** Whether the fake Pocket ID says the e-mail is taken. */
    private bool $emailTaken = false;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        $this->client->disableReboot();
        $this->usePocketId('testWithoutPocketIdTheLinkWaits' === $this->name() ? '' : 'cle-api');
        DemoDatabase::ensure(self::getContainer());
    }

    public function testAPlayerMakesSharesAndRevokesTheirLinks(): void
    {
        $inviter = $this->player();
        $this->client->loginUser($inviter);
        $crawler = $this->client->request('GET', '/amis');
        self::assertSelectorExists('a[href="/amis/inviter"]');
        $crawler = $this->client->request('GET', '/amis/inviter');
        self::assertSelectorTextContains('.section-head', 'Encore 3 liens');

        for ($n = 1; $n <= Invitation::QUOTA; ++$n) {
            $this->client->submit($crawler->selectButton('Créer un lien')->form(['note' => 'Ami '.$n]));
            $crawler = $this->client->followRedirect();
        }
        $links = $this->invitations()->findBy(['inviter' => $inviter]);
        self::assertCount(3, $links);
        self::assertSelectorTextContains('.invite-link', 'http://localhost/invitation/');
        self::assertSelectorExists('[data-controller="share"][data-share-url-value^="http://localhost/invitation/"]');
        // The quota is reached: no more links until one is used or revoked.
        self::assertSelectorNotExists('button:contains("Créer un lien")');
        $this->client->request('POST', '/amis/inviter', ['_token' => $this->token($crawler), 'note' => 'De trop']);
        self::assertCount(3, $this->invitations()->findBy(['inviter' => $inviter]));

        $this->client->submit($crawler->filter('form[action="/amis/inviter/'.$links[0]->getId().'/annuler"]')->form());
        self::assertTrue($this->invitations()->find($links[0]->getId())->isRevoked());
        $crawler = $this->client->request('GET', '/amis/inviter');
        self::assertSelectorTextContains('.section-head', 'Encore 1 lien');
    }

    public function testOnlyTheInviterRevokesTheirLink(): void
    {
        $invitation = $this->invitation();
        $this->client->loginUser($this->player());
        $crawler = $this->client->request('GET', '/amis/inviter');
        $this->client->request('POST', '/amis/inviter/'.$invitation->getId().'/annuler', ['_token' => $this->token($crawler)]);
        self::assertResponseStatusCodeSame(403);
        self::assertFalse($this->invitations()->find($invitation->getId())->isRevoked());
    }

    public function testTheAdminsHaveNoLimit(): void
    {
        $chef = $this->player();
        $container = self::getContainer();
        $rules = new Invitations($container->get(InvitationRepository::class), $container->get(FriendshipRepository::class), $container->get(EntityManagerInterface::class), ' autre , '.strtoupper($chef->getUsername()));
        self::assertTrue($rules->isAdmin($chef));
        for ($n = 0; $n < Invitation::QUOTA + 2; ++$n) {
            $rules->create($chef, null);
        }
        self::assertNull($rules->left($chef));
        self::assertSame(0, (new Invitations($container->get(InvitationRepository::class), $container->get(FriendshipRepository::class), $container->get(EntityManagerInterface::class), ''))->left($chef));
    }

    public function testAFriendJoinsWithALink(): void
    {
        $invitation = $this->invitation();
        $inviter = $invitation->getInviter();
        $suffix = substr(bin2hex(random_bytes(3)), 0, 5);
        $pseudo = 'Célia_'.$suffix;

        $crawler = $this->client->request('GET', '/invitation/'.$invitation->getCode());
        self::assertResponseIsSuccessful();
        self::assertSelectorTextContains('h1', $inviter->getUsername().' t’invite sur Hortus Chess');
        $this->client->submit($crawler->selectButton('Créer mon joueur')->form([
            'guest[username]' => $pseudo,
            'guest[email]' => 'celia_'.$suffix.'@example.org',
            'guest[avatarColor]' => '#93C06E',
            'guest[avatarPiece]' => 'Q',
        ]));
        self::assertResponseRedirects('/invitation/'.$invitation->getCode(), 303);

        // Her account at Pocket ID: a username it accepts, in the players' group.
        self::assertSame('POST', $this->calls[0]['method']);
        self::assertSame(self::ISSUER.'/api/users', $this->calls[0]['url']);
        self::assertSame(strtolower(PocketId::username($pseudo)), $this->calls[0]['body']['username']);
        self::assertStringStartsWith('celia_', $this->calls[0]['body']['username']);
        self::assertSame([self::GROUP], $this->calls[0]['body']['userGroupIds']);

        // Her player here: signed in with that account, everyone's friend, the link used.
        $guest = $this->em()->getRepository(User::class)->findOneBy(['username' => $pseudo]);
        self::assertSame('id-'.$this->calls[0]['body']['username'], $guest->getSsoSubject());
        self::assertSame('Q', $guest->getAvatarPiece());
        self::assertFalse($guest->isOnboarded());
        self::assertCount($this->em()->getRepository(User::class)->count() - 1, self::getContainer()->get(FriendshipRepository::class)->friendsOf($guest));
        $used = $this->invitations()->find($invitation->getId());
        self::assertSame($guest->getId(), $used->getGuest()?->getId());
        self::assertFalse($used->isOpen());

        // Her next steps, in her browser: the passkey, then the app.
        $this->client->followRedirect();
        self::assertSelectorTextContains('h1', 'Bienvenue, '.$pseudo);
        self::assertSelectorExists('a[href="/invitation/'.$invitation->getCode().'/cle"]');
        self::assertSelectorExists('a[href$="/releases/latest/download/hortus-chess.apk"]');
        $this->client->request('GET', '/invitation/'.$invitation->getCode().'/cle');
        self::assertResponseRedirects(self::ISSUER.'/lc/code-unique?redirect=%2Fsettings%2Faccount');
        // While Pocket ID's page is open, hers asks whether the passkey is there yet.
        $this->client->request('GET', '/invitation/'.$invitation->getCode().'/cle/etat');
        self::assertResponseIsSuccessful();
        self::assertSame(['passkey' => false], json_decode((string) $this->client->getResponse()->getContent(), true));

        // Anyone else finds the link used, and no way into her account.
        $this->client->getCookieJar()->clear();
        $this->client->request('GET', '/invitation/'.$invitation->getCode());
        self::assertResponseStatusCodeSame(410);
        self::assertSelectorTextContains('h1', 'Ce lien a déjà servi');
        $this->client->request('GET', '/invitation/'.$invitation->getCode().'/cle');
        self::assertResponseStatusCodeSame(404);
        $this->client->request('GET', '/invitation/'.$invitation->getCode().'/cle/etat');
        self::assertResponseStatusCodeSame(404);
    }

    public function testAnAddressTakenAtPocketIdIsSaidOnTheForm(): void
    {
        $this->emailTaken = true;
        $invitation = $this->invitation();
        $crawler = $this->client->request('GET', '/invitation/'.$invitation->getCode());
        $this->client->submit($crawler->selectButton('Créer mon joueur')->form([
            'guest[username]' => 'pris_'.substr(bin2hex(random_bytes(3)), 0, 5),
            'guest[email]' => 'deja@example.org',
        ]));
        self::assertResponseStatusCodeSame(422);
        self::assertAnySelectorTextContains('.field-error', 'Cette adresse a déjà un compte');
        self::assertTrue($this->invitations()->find($invitation->getId())->isOpen());
    }

    public function testAPseudoTakenHereIsSaidBeforeAskingPocketId(): void
    {
        $invitation = $this->invitation();
        $crawler = $this->client->request('GET', '/invitation/'.$invitation->getCode());
        $this->client->submit($crawler->selectButton('Créer mon joueur')->form(['guest[username]' => 'demo', 'guest[email]' => 'autre-demo@example.org']));
        self::assertResponseStatusCodeSame(422);
        self::assertAnySelectorTextContains('.field-error', 'Ce pseudo est déjà pris.');
        self::assertSame([], $this->calls);
    }

    public function testALinkRevokedOrOutOfDateOrUnknownTakesNoOne(): void
    {
        $revoked = $this->invitation();
        $revoked->revoke();
        $old = new Invitation($this->player(), null, new \DateTimeImmutable('-8 days'));
        $this->em()->persist($old);
        $this->em()->flush();

        foreach ([$revoked, $old] as $invitation) {
            $this->client->request('GET', '/invitation/'.$invitation->getCode());
            self::assertResponseStatusCodeSame(410);
            self::assertSelectorTextContains('h1', 'Ce lien n’est plus valable');
        }
        $this->client->request('GET', '/invitation/zzzzzzzzzzzz');
        self::assertResponseStatusCodeSame(404);
        self::assertSelectorTextContains('h1', 'Ce lien n’existe pas');
    }

    public function testWithoutPocketIdTheLinkWaits(): void
    {
        $invitation = $this->invitation();
        $this->client->request('GET', '/invitation/'.$invitation->getCode());
        self::assertSelectorTextContains('.notice', 'pas encore tout à fait prêtes');
        self::assertSelectorExists('button[type="submit"][disabled]');
    }

    public function testAPlayerOpeningALinkIsToldItIsForAFriend(): void
    {
        $invitation = $this->invitation();
        $this->client->loginUser($this->player());
        $this->client->request('GET', '/invitation/'.$invitation->getCode());
        self::assertSelectorTextContains('h1', 'Ce lien est pour un nouvel ami');
        self::assertTrue($this->invitations()->find($invitation->getId())->isOpen());
    }

    public function testANewPlayerIsWelcomedOnceThenGoesHome(): void
    {
        $newcomer = $this->player(onboarded: false);
        $this->client->loginUser($newcomer);
        $this->client->request('GET', '/');
        self::assertResponseRedirects('/bienvenue');
        $this->client->followRedirect();
        self::assertSelectorTextContains('.coach-text', 'Bienvenue '.$newcomer->getUsername());
        $this->client->request('GET', '/bienvenue?etape=lichess');
        self::assertSelectorTextContains('h1', 'Ton compte Lichess');
        self::assertSelectorExists('form[action="/lichess/connexion"] input[name="back"][value="/bienvenue?etape=chesscom"]');
        // Only the app has a step for the notifications.
        $this->client->request('GET', '/bienvenue?etape=notifications');
        self::assertResponseRedirects('/bienvenue');
        $this->client->request('GET', '/bienvenue?etape=notifications', server: ['HTTP_USER_AGENT' => 'HortusChess; Hotwire Native Android; bridge-components: [notifications]']);
        self::assertSelectorExists('[data-controller="notifications"][data-action="notifications#tap"]');

        $crawler = $this->client->request('GET', '/bienvenue?etape=chesscom');
        $this->client->submit($crawler->selectButton('Pas de compte Chess.com')->form());
        self::assertResponseRedirects('/');
        $this->client->followRedirect();
        self::assertResponseIsSuccessful();
        self::assertSelectorTextContains('h1', 'Bonjour, '.$newcomer->getUsername());
    }

    /** The fake Pocket ID, with this API key ('' : not configured). */
    private function usePocketId(string $apiKey): void
    {
        $http = new MockHttpClient(function (string $method, string $url, array $options) {
            $body = isset($options['body']) && '' !== $options['body'] ? json_decode($options['body'], true) : null;
            $this->calls[] = ['method' => $method, 'url' => $url, 'body' => $body];
            self::assertContains('X-API-Key: cle-api', $options['headers']);

            return match (true) {
                'POST' === $method && str_ends_with($url, '/api/users') => $this->emailTaken
                    ? new JsonMockResponse(['error' => 'Email is already in use', 'code' => 'already_in_use'], ['http_code' => 409])
                    : new JsonMockResponse(['id' => 'id-'.$body['username'], 'username' => $body['username']], ['http_code' => 201]),
                str_ends_with($url, '/one-time-access-token') => new JsonMockResponse(['token' => 'code-unique'], ['http_code' => 201]),
                str_ends_with($url, '/webauthn-credentials') => new JsonMockResponse([]),
            };
        });
        self::getContainer()->set(PocketId::class, new PocketId($http, self::ISSUER, $apiKey, self::GROUP));
    }

    private function player(bool $onboarded = true): User
    {
        $name = 'joueur_'.bin2hex(random_bytes(4));
        $user = (new User())->setUsername($name)->setEmail($name.'@example.org');
        if ($onboarded) {
            $user->finishOnboarding();
        }
        $this->em()->persist($user);
        $this->em()->flush();

        return $user;
    }

    private function invitation(): Invitation
    {
        $invitation = new Invitation($this->player(), 'Pour Célia');
        $this->em()->persist($invitation);
        $this->em()->flush();

        return $invitation;
    }

    private function token(\Symfony\Component\DomCrawler\Crawler $crawler): string
    {
        return (string) $crawler->filter('input[name="_token"]')->attr('value');
    }

    private function invitations(): InvitationRepository
    {
        $this->em()->clear();

        return self::getContainer()->get(InvitationRepository::class);
    }

    private function em(): EntityManagerInterface
    {
        return self::getContainer()->get(EntityManagerInterface::class);
    }
}
