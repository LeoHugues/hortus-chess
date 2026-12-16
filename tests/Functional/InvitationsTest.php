<?php

namespace App\Tests\Functional;

use App\Entity\Invitation;
use App\Entity\User;
use App\Invitation\Invitations;
use App\Repository\FriendshipRepository;
use App\Repository\InvitationRepository;
use App\Security\PlayerRemover;
use App\Sso\PocketId;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Inviting friends, and a friend joining with a link (against a fake Pocket ID). */
final class InvitationsTest extends WebTestCase
{
    private KernelBrowser $client;

    private FakePocketId $pocketId;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        $this->client->disableReboot();
        $this->pocketId = new FakePocketId();
        self::getContainer()->set(PocketId::class, $this->pocketId->client('testWithoutPocketIdTheLinkWaits' === $this->name() ? '' : 'cle-api'));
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
        $rules = new Invitations($container->get(InvitationRepository::class), $container->get(FriendshipRepository::class), $container->get(EntityManagerInterface::class), $container->get(PocketId::class), $container->get(PlayerRemover::class), ' autre , '.strtoupper($chef->getUsername()));
        self::assertTrue($rules->isAdmin($chef));
        for ($n = 0; $n < Invitation::QUOTA + 2; ++$n) {
            $rules->create($chef, null);
        }
        self::assertNull($rules->left($chef));
        self::assertSame(0, (new Invitations($container->get(InvitationRepository::class), $container->get(FriendshipRepository::class), $container->get(EntityManagerInterface::class), $container->get(PocketId::class), $container->get(PlayerRemover::class), ''))->left($chef));
    }

    public function testAFriendJoinsWithALink(): void
    {
        $invitation = $this->invitation();
        $inviter = $invitation->getInviter();
        $suffix = substr(bin2hex(random_bytes(3)), 0, 5);
        $pseudo = 'Célia_'.$suffix;
        $url = '/invitation/'.$invitation->getCode();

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
        self::assertSame('POST', $this->pocketId->calls[0]['method']);
        self::assertSame(FakePocketId::ISSUER.'/api/users', $this->pocketId->calls[0]['url']);
        self::assertSame(strtolower(PocketId::username($pseudo)), $this->pocketId->calls[0]['body']['username']);
        self::assertStringStartsWith('celia_', $this->pocketId->calls[0]['body']['username']);
        self::assertSame([FakePocketId::GROUP], $this->pocketId->calls[0]['body']['userGroupIds']);

        // Her player is there, but does not count yet: no passkey, no friends, nor the app to install.
        $guest = $this->guest($pseudo);
        self::assertSame('id-'.$this->pocketId->calls[0]['body']['username'], $guest->getSsoSubject());
        self::assertSame('Q', $guest->getAvatarPiece());
        self::assertFalse($guest->isOnboarded());
        self::assertTrue($this->invitations()->find($invitation->getId())->isPending());
        self::assertSame([], $this->friendsOf($pseudo));
        self::assertNotContains($pseudo, array_map(static fn (User $u) => $u->getUsername(), $this->em()->getRepository(User::class)->search($suffix, $this->player())));
        $this->client->followRedirect();
        self::assertSelectorTextContains('h1', 'Presque fini, '.$pseudo);
        self::assertSelectorExists('a[href="'.$url.'/cle"]');
        self::assertSelectorNotExists('a[href$="/hortus-chess.apk"]');
        self::assertSelectorNotExists('a[href="/connexion/sso"]');
        $this->client->request('GET', $url.'/cle');
        self::assertResponseRedirects(FakePocketId::ISSUER.'/lc/code-unique?redirect=%2Fsignup%2Fadd-passkey');
        self::assertSame(['passkey' => false], $this->passkeyStatus($url));

        // The passkey made, she has joined: everyone's friend (once), the link used, the app to install.
        $this->pocketId->accounts[(string) $guest->getSsoSubject()] = true;
        self::assertSame(['passkey' => true], $this->passkeyStatus($url));
        self::assertSame(['passkey' => true], $this->passkeyStatus($url));
        $used = $this->invitations()->find($invitation->getId());
        self::assertTrue($used->isUsed());
        self::assertSame($guest->getId(), $used->getGuest()?->getId());
        self::assertCount(\count($this->em()->getRepository(User::class)->joined()) - 1, $this->friendsOf($pseudo));
        $this->client->request('GET', $url);
        self::assertSelectorTextContains('h1', 'Bienvenue, '.$pseudo);
        self::assertSelectorExists('a[href$="/releases/latest/download/hortus-chess.apk"]');
        // No more links into her account, even for her browser.
        $this->client->request('GET', $url.'/cle');
        self::assertResponseRedirects($url);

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

    public function testTheLinkGoesOnInAnotherBrowserUntilThePasskeyIsThere(): void
    {
        [$invitation, $pseudo] = $this->joining();
        $url = '/invitation/'.$invitation->getCode();

        // Another browser (the first was a messaging app's): the same step, not "this link has been used".
        $this->client->getCookieJar()->clear();
        $this->client->request('GET', $url);
        self::assertResponseIsSuccessful();
        self::assertSelectorTextContains('h1', 'Presque fini, '.$pseudo);
        $this->client->request('GET', $url.'/cle');
        self::assertStringStartsWith(FakePocketId::ISSUER.'/lc/', (string) $this->client->getResponse()->headers->get('Location'));

        // Pocket ID down for a moment: nothing is lost, nor decided.
        $this->pocketId->down = true;
        self::assertSame(['passkey' => null], $this->passkeyStatus($url));
        $this->client->request('GET', $url);
        self::assertSelectorTextContains('h1', 'Presque fini');
        $this->client->submit($this->client->getCrawler()->selectButton('Recommencer')->form());
        self::assertNotNull($this->guest($pseudo));
    }

    public function testOnAComputerTheFriendIsToldToUseTheirPhone(): void
    {
        $url = '/invitation/'.$this->invitation()->getCode();
        $this->client->request('GET', $url, server: ['HTTP_USER_AGENT' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0 Safari/537.36']);
        self::assertAnySelectorTextContains('.notice', 'Continue sur ton téléphone');
        $this->client->request('GET', $url, server: ['HTTP_USER_AGENT' => 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/143.0.0.0 Mobile Safari/537.36']);
        self::assertAnySelectorTextNotContains('.notice', 'Continue sur ton téléphone');
        self::assertAnySelectorTextContains('.notice', 'ordinateur n’est pas prévue');
    }

    public function testAFriendStartsOver(): void
    {
        [$invitation, $pseudo] = $this->joining();
        $crawler = $this->client->request('GET', '/invitation/'.$invitation->getCode());
        $this->client->submit($crawler->selectButton('Recommencer')->form());
        self::assertResponseRedirects('/invitation/'.$invitation->getCode(), 303);
        self::assertNull($this->guest($pseudo));
        self::assertSame([], $this->pocketId->accounts);
        $this->client->followRedirect();
        self::assertSelectorExists('input[name="guest[username]"]');
        self::assertTrue($this->invitations()->find($invitation->getId())->isOpen());
    }

    public function testASignUpDeletedAtPocketIdGoesBackToTheForm(): void
    {
        [$invitation, $pseudo] = $this->joining();
        $this->pocketId->accounts = [];
        $this->client->request('GET', '/invitation/'.$invitation->getCode());
        self::assertSelectorExists('input[name="guest[username]"]');
        self::assertNull($this->guest($pseudo));
    }

    public function testANewLinkTakesTheSameAddressAgain(): void
    {
        [, $pseudo] = $this->joining();
        $this->client->getCookieJar()->clear();
        $again = $this->invitation();
        $crawler = $this->client->request('GET', '/invitation/'.$again->getCode());
        $this->client->submit($crawler->selectButton('Créer mon joueur')->form([
            'guest[username]' => $pseudo,
            'guest[email]' => strtoupper($pseudo).'@example.org',
        ]));
        self::assertResponseRedirects('/invitation/'.$again->getCode(), 303);
        self::assertSame($this->guest($pseudo)?->getId(), $this->invitations()->find($again->getId())->getGuest()?->getId());
        self::assertCount(1, $this->pocketId->accounts);
    }

    public function testARevokedLinkTakesTheUnfinishedSignUpWithIt(): void
    {
        [$invitation, $pseudo] = $this->joining();
        $this->client->loginUser($this->em()->find(User::class, $invitation->getInviter()->getId()));
        $crawler = $this->client->request('GET', '/amis/inviter');
        self::assertAnySelectorTextContains('.meta', 'Sans clé d’accès encore');
        $this->client->submit($crawler->filter('form[action$="/annuler"]')->form());
        self::assertNull($this->guest($pseudo));
        self::assertSame([], $this->pocketId->accounts);
    }

    public function testTheSweepFinishesOrDeletesWhatIsLeft(): void
    {
        [$late, $gone] = $this->joining();
        $this->client->getCookieJar()->clear();
        [, $waiting] = $this->joining();
        $this->client->getCookieJar()->clear();
        [$done, $joined] = $this->joining();
        $this->pocketId->accounts[(string) $this->guest($joined)->getSsoSubject()] = true;
        $this->em()->getConnection()->executeStatement('UPDATE invitation SET expires_at = ? WHERE id = ?', ['2026-01-01 00:00:00', $late->getId()]);
        $this->em()->clear();

        $rules = self::getContainer()->get(Invitations::class);
        $this->pocketId->down = true;
        $rules->sweep();
        self::assertNotNull($this->guest($gone), 'Nothing is deleted when Pocket ID does not answer.');
        $this->pocketId->down = false;
        $rules->sweep();
        self::assertNull($this->guest($gone));
        self::assertNotNull($this->guest($waiting));
        self::assertCount(2, $this->pocketId->accounts);
        self::assertTrue($this->invitations()->find($done->getId())->isUsed());
        self::assertNotSame([], $this->friendsOf($joined));
    }

    public function testNoOneTakesAnAdminsPseudo(): void
    {
        $invitation = $this->invitation();
        $crawler = $this->client->request('GET', '/invitation/'.$invitation->getCode());
        $this->client->submit($crawler->selectButton('Créer mon joueur')->form(['guest[username]' => 'CHEF_Hortus', 'guest[email]' => 'faux-chef@example.org']));
        self::assertResponseStatusCodeSame(422);
        self::assertAnySelectorTextContains('.field-error', 'Ce pseudo est déjà pris.');

        $player = $this->player();
        $this->client->loginUser($player);
        $crawler = $this->client->request('GET', '/profil/modifier');
        $this->client->submit($crawler->selectButton('Enregistrer')->form(['profile[username]' => 'Chef_hortus']));
        self::assertResponseStatusCodeSame(422);
        $this->em()->clear();
        self::assertSame($player->getUsername(), $this->em()->find(User::class, $player->getId())->getUsername());
    }

    public function testAnAddressTakenAtPocketIdIsSaidOnTheForm(): void
    {
        $this->pocketId->emailTaken = true;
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
        self::assertSame([], $this->pocketId->calls);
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
        self::assertSelectorTextContains('h1', 'Accueil');
        self::assertSelectorExists('.home-top .home-me');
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

    /** A friend who filled the form in, in this browser, and has no passkey yet. @return array{Invitation, string} */
    private function joining(): array
    {
        $invitation = $this->invitation();
        $pseudo = 'ami_'.bin2hex(random_bytes(4));
        $crawler = $this->client->request('GET', '/invitation/'.$invitation->getCode());
        $this->client->submit($crawler->selectButton('Créer mon joueur')->form(['guest[username]' => $pseudo, 'guest[email]' => $pseudo.'@example.org']));
        self::assertResponseRedirects('/invitation/'.$invitation->getCode(), 303);

        return [$invitation, $pseudo];
    }

    private function guest(string $pseudo): ?User
    {
        $this->em()->clear();

        return $this->em()->getRepository(User::class)->findOneBy(['username' => $pseudo]);
    }

    /** @return list<User> */
    private function friendsOf(string $pseudo): array
    {
        return self::getContainer()->get(FriendshipRepository::class)->friendsOf($this->guest($pseudo));
    }

    /** @return array{passkey: ?bool} */
    private function passkeyStatus(string $url): array
    {
        $this->client->request('GET', $url.'/cle/etat');
        self::assertResponseIsSuccessful();

        return json_decode((string) $this->client->getResponse()->getContent(), true);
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
