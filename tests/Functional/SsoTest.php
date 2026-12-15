<?php

namespace App\Tests\Functional;

use App\Entity\Invitation;
use App\Entity\User;
use App\Repository\UserRepository;
use App\Sso\PocketId;
use App\Sso\SsoClient;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\JsonMockResponse;

/** Signing in with the server's shared account, against a fake provider. */
final class SsoTest extends WebTestCase
{
    private const ISSUER = 'https://id.example.test';
    /** The Android app, as Symfony UX Native recognises it. */
    private const APP = ['HTTP_USER_AGENT' => 'HortusChess; Hotwire Native Android; Turbo Native Android'];

    private KernelBrowser $client;

    /** What the fake provider says of the account signing in: a new one for each test (nothing is rolled back). */
    private array $account;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        $this->client->disableReboot();
        $id = bin2hex(random_bytes(4));
        $this->account = ['sub' => 'sub-'.$id, 'email' => 'margaux-'.$id.'@example.org', 'preferred_username' => 'margaux_'.$id];
        $provider = new MockHttpClient(function (string $method, string $url, array $options) {
            return match (true) {
                str_ends_with($url, '/.well-known/openid-configuration') => new JsonMockResponse([
                    'issuer' => self::ISSUER,
                    'authorization_endpoint' => self::ISSUER.'/authorize',
                    'token_endpoint' => self::ISSUER.'/api/oidc/token',
                    'userinfo_endpoint' => self::ISSUER.'/api/oidc/userinfo',
                ]),
                str_ends_with($url, '/api/oidc/token') => str_contains($options['body'], 'code=bon-code')
                    ? new JsonMockResponse(['access_token' => 'jeton', 'token_type' => 'Bearer'])
                    : new JsonMockResponse(['error' => 'invalid_grant'], ['http_code' => 400]),
                str_ends_with($url, '/api/oidc/userinfo') => new JsonMockResponse($this->account),
            };
        });
        self::getContainer()->set(SsoClient::class, new SsoClient($provider, new ArrayAdapter(), self::ISSUER, 'hortus-chess', 'The Sweet Spot'));
        DemoDatabase::ensure(self::getContainer());
    }

    public function testTheLoginPageOffersTheSharedAccount(): void
    {
        $this->client->request('GET', '/connexion');
        self::assertSelectorTextContains('a[href="/connexion/sso"]', 'Se connecter avec ma clé d’accès');
        self::assertSelectorNotExists('input[type="password"]');
    }

    public function testAnInvitedPlayerSignsInWithTheirAccount(): void
    {
        $this->invited();
        $count = $this->users()->count();
        $this->signInThroughTheProvider();
        self::assertResponseRedirects('/');
        $this->client->followRedirect();
        self::assertResponseIsSuccessful();
        self::assertSame($count, $this->users()->count());
    }

    /** The one-time link to add the passkey signs the browser in at Pocket ID: not enough to come in. */
    public function testAPlayerWithoutAPasskeyIsSentBackToMakeIt(): void
    {
        $pocketId = new FakePocketId();
        $pocketId->accounts[$this->account['sub']] = false;
        self::getContainer()->set(PocketId::class, $pocketId->client());
        $this->invited();
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $players = $em->getRepository(User::class);
        $invitation = new Invitation($players->findOneByUsername('demo'));
        $invitation->reserveFor($players->findOneBy(['ssoSubject' => $this->account['sub']]));
        $em->persist($invitation);
        $em->flush();

        $this->signInThroughTheProvider();
        self::assertResponseRedirects('/invitation/'.$invitation->getCode());
        $this->client->followRedirect();
        self::assertSelectorTextContains('h1', 'Presque fini');

        $pocketId->accounts[$this->account['sub']] = true;
        $this->signInThroughTheProvider();
        self::assertResponseRedirects('/');
        self::assertTrue($em->find(Invitation::class, $invitation->getId())->isUsed());
    }

    public function testTheSignInOutlivesTheSession(): void
    {
        $this->invited();
        $this->signInThroughTheProvider();
        self::assertResponseRedirects('/');
        $this->assertStaysSignedInWithoutItsSession();
    }

    /** Only an invitation makes a player (InvitationController): an account of the provider alone is turned away. */
    public function testAnAccountWithoutAPlayerIsRefused(): void
    {
        $count = $this->users()->count();
        $this->signInThroughTheProvider();
        self::assertResponseRedirects('/connexion');
        $this->client->followRedirect();
        self::assertSelectorTextContains('.flash-error', 'lien d’invitation');
        self::assertSame($count, $this->users()->count());
        self::assertNull($this->users()->findOneBy(['ssoSubject' => $this->account['sub']]));
    }

    public function testAnAccountWithAPasswordIsNotTakenOverByItsEmail(): void
    {
        $this->account['email'] = 'demo@hortus.chess';
        $this->signInThroughTheProvider();
        self::assertResponseRedirects('/connexion');
        self::assertNull($this->users()->findOneBy(['ssoSubject' => $this->account['sub']]));
        self::assertNull($this->users()->findOneByUsername('demo')->getSsoSubject());
    }

    public function testATamperedStateIsRefused(): void
    {
        $this->client->request('GET', '/connexion/sso');
        $this->client->request('GET', '/connexion/sso/retour?code=bon-code&state=autre-chose');
        self::assertResponseRedirects('/connexion');
        self::assertNull($this->users()->findOneBy(['ssoSubject' => $this->account['sub']]));
    }

    public function testARefusedCodeIsRefused(): void
    {
        $this->signInThroughTheProvider('mauvais-code');
        self::assertResponseRedirects('/connexion');
        self::assertNull($this->users()->findOneBy(['ssoSubject' => $this->account['sub']]));
    }

    public function testAPlayerLinksTheSharedAccountFromTheirAccounts(): void
    {
        $this->client->loginUser($this->users()->findOneByUsername('margot_k'));
        $crawler = $this->client->request('GET', '/comptes');
        $this->client->submit($crawler->selectButton('Relier mon compte The Sweet Spot')->form());
        $state = $this->stateFromTheRedirect();
        $this->client->request('GET', '/connexion/sso/retour?code=bon-code&state='.$state);
        self::assertResponseRedirects('/comptes');
        self::assertSame($this->account['sub'], $this->users()->findOneByUsername('margot_k')->getSsoSubject());

        // Signing in with it now opens the same account: no new player.
        $this->client->request('GET', '/deconnexion');
        $count = $this->users()->count();
        $this->signInThroughTheProvider();
        self::assertResponseRedirects('/');
        self::assertSame($count, $this->users()->count());
    }

    public function testInTheAppTheButtonsPrepareTheSignInForTheBrowser(): void
    {
        $this->invited();
        $this->client->request('GET', '/connexion', server: self::APP);
        self::assertSelectorExists('a[href="/connexion/sso/appli/preparer"]');
        $this->client->request('GET', '/connexion/sso/appli/preparer', server: self::APP);
        self::assertResponseIsSuccessful();
        $start = (string) $this->client->getCrawler()->filter('#open-browser')->attr('href');
        self::assertMatchesRegularExpression('#^/connexion/sso/appli\?state=[A-Za-z0-9_-]{16,64}$#', $start);

        $ticket = $this->inThePhoneBrowser(substr($start, \strlen('/connexion/sso/appli?state=')));
        $this->client->request('GET', '/connexion/sso/appli/retour?ticket='.$ticket, server: self::APP);
        self::assertResponseRedirects('/');
        self::assertNotNull($this->users()->findOneBy(['ssoSubject' => $this->account['sub']]));
        $this->assertStaysSignedInWithoutItsSession();
    }

    public function testInTheAppLinkingIsPreparedTheSameWay(): void
    {
        $this->client->loginUser($this->users()->findOneByUsername('theo.b'));
        $this->client->request('GET', '/comptes', server: self::APP);
        self::assertSelectorExists('a[href="/connexion/sso/appli/preparer"]');
        $this->client->request('GET', '/connexion/sso/appli/preparer', server: self::APP);
        $start = (string) $this->client->getCrawler()->filter('#open-browser')->attr('href');

        $ticket = $this->inThePhoneBrowser(substr($start, \strlen('/connexion/sso/appli?state=')));
        $this->client->request('GET', '/connexion/sso/appli/retour?ticket='.$ticket, server: self::APP);
        self::assertResponseRedirects('/comptes');
        self::assertSame($this->account['sub'], $this->users()->findOneByUsername('theo.b')->getSsoSubject());
    }

    public function testOutsideTheAppThePreparingPageIsTheUsualSignIn(): void
    {
        $this->client->request('GET', '/connexion/sso/appli/preparer');
        self::assertResponseRedirects('/connexion/sso');
    }

    public function testTheAppSignsInThroughThePhoneBrowser(): void
    {
        $this->invited();
        $this->client->request('GET', '/connexion/sso');
        $ticket = $this->inThePhoneBrowser($this->stateFromTheRedirect());

        $this->client->request('GET', '/connexion/sso/appli/retour?ticket='.$ticket);
        self::assertResponseRedirects('/');
        self::assertNotNull($this->users()->findOneBy(['ssoSubject' => $this->account['sub']]));
    }

    public function testTheAppLinksTheSharedAccountThroughThePhoneBrowser(): void
    {
        $this->client->loginUser($this->users()->findOneByUsername('nadia'));
        $crawler = $this->client->request('GET', '/comptes');
        $this->client->submit($crawler->selectButton('Relier mon compte The Sweet Spot')->form());
        $ticket = $this->inThePhoneBrowser($this->stateFromTheRedirect());

        $this->client->request('GET', '/connexion/sso/appli/retour?ticket='.$ticket);
        self::assertResponseRedirects('/comptes');
        self::assertSame($this->account['sub'], $this->users()->findOneByUsername('nadia')->getSsoSubject());
    }

    public function testATicketOpensOnlyTheSessionThatAskedForItAndOnlyOnce(): void
    {
        $this->client->request('GET', '/connexion/sso');
        $appCookies = $this->client->getCookieJar()->all();
        $ticket = $this->inThePhoneBrowser($this->stateFromTheRedirect());

        // Another session (a link crafted with the ticket, a ticket caught on the way): nothing.
        $this->client->getCookieJar()->clear();
        $this->client->request('GET', '/connexion/sso/appli/retour?ticket='.$ticket);
        self::assertResponseRedirects('/connexion');
        self::assertNull($this->users()->findOneBy(['ssoSubject' => $this->account['sub']]));

        // The ticket is spent, even for the app that asked for it.
        foreach ($appCookies as $cookie) {
            $this->client->getCookieJar()->set($cookie);
        }
        $this->client->request('GET', '/connexion/sso/appli/retour?ticket='.$ticket);
        self::assertResponseRedirects('/connexion');
        self::assertNull($this->users()->findOneBy(['ssoSubject' => $this->account['sub']]));
    }

    public function testACancelledSignInInThePhoneBrowserGoesBackToTheAppEmptyHanded(): void
    {
        $this->client->request('GET', '/connexion/sso');
        $state = $this->stateFromTheRedirect();
        $this->client->getCookieJar()->clear();
        $this->client->request('GET', '/connexion/sso/appli?state='.$state);
        $this->client->request('GET', '/connexion/sso/retour?error=access_denied&state='.$this->stateFromTheRedirect());
        self::assertResponseIsSuccessful();
        self::assertSame('hortuschess://connexion', $this->client->getCrawler()->filter('#back-to-app')->attr('href'));
    }

    /**
     * The phone's browser, which has none of the app's cookies: signs in for the app's sign-in (its state)
     * and comes back with the ticket for the app. The app's cookies are put back afterwards.
     */
    private function inThePhoneBrowser(string $appState): string
    {
        $jar = $this->client->getCookieJar();
        $appCookies = $jar->all();
        $jar->clear();

        $this->client->request('GET', '/connexion/sso/appli?state='.$appState);
        $this->client->request('GET', '/connexion/sso/retour?code=bon-code&state='.$this->stateFromTheRedirect());
        self::assertResponseIsSuccessful();
        $href = (string) $this->client->getCrawler()->filter('#back-to-app')->attr('href');
        self::assertStringStartsWith('hortuschess://connexion?ticket=', $href);
        // The browser signed no one in.
        $this->client->request('GET', '/profil');
        self::assertResponseRedirects('/connexion');

        $jar->clear();
        foreach ($appCookies as $cookie) {
            $jar->set($cookie);
        }

        return substr($href, \strlen('hortuschess://connexion?ticket='));
    }

    /**
     * The session cookie gone (the app closed, the session cleaned up on the server): the remember-me
     * cookie, kept a year, signs the player in again.
     */
    private function assertStaysSignedInWithoutItsSession(): void
    {
        $jar = $this->client->getCookieJar();
        $remembered = $jar->get('REMEMBERME');
        self::assertNotNull($remembered, 'The sign-in leaves no remember-me cookie.');
        self::assertGreaterThan(time() + 300 * 86400, (int) $remembered->getExpiresTime());
        $jar->clear();
        $jar->set($remembered);

        $this->client->request('GET', '/profil');
        self::assertResponseIsSuccessful();
    }

    /** The player an invitation made for the account (InvitationsTest goes through the invitation itself). */
    private function invited(): void
    {
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $em->persist((new User())->linkSso($this->account['sub'])->setEmail($this->account['email'])->setUsername(substr($this->account['preferred_username'], 0, 24))->finishOnboarding());
        $em->flush();
    }

    private function signInThroughTheProvider(string $code = 'bon-code'): void
    {
        $this->client->request('GET', '/connexion/sso');
        $state = $this->stateFromTheRedirect();
        $this->client->request('GET', '/connexion/sso/retour?code='.$code.'&state='.$state);
    }

    private function stateFromTheRedirect(): string
    {
        $location = (string) $this->client->getResponse()->headers->get('Location');
        self::assertStringStartsWith(self::ISSUER.'/authorize?', $location);
        parse_str((string) parse_url($location, \PHP_URL_QUERY), $query);
        self::assertSame('S256', $query['code_challenge_method']);
        self::assertSame('hortus-chess', $query['client_id']);

        return $query['state'];
    }

    private function users(): UserRepository
    {
        $em = self::getContainer()->get(EntityManagerInterface::class);
        $em->clear();

        return $em->getRepository(User::class);
    }
}
