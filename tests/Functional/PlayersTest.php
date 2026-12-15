<?php

namespace App\Tests\Functional;

use App\Entity\EarnedBadge;
use App\Entity\Friendship;
use App\Entity\Game;
use App\Entity\Invitation;
use App\Entity\User;
use App\Entity\XpEntry;
use App\Repository\UserRepository;
use App\Security\PlayerRemover;
use App\Sso\PocketId;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** The admins' pages: every player, and deleting those left behind (against a fake Pocket ID). */
final class PlayersTest extends WebTestCase
{
    private KernelBrowser $client;
    private FakePocketId $pocketId;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        $this->client->disableReboot();
        $this->pocketId = new FakePocketId();
        self::getContainer()->set(PocketId::class, $this->pocketId->client());
        DemoDatabase::ensure(self::getContainer());
    }

    public function testThePagesAreForTheAdminsOnly(): void
    {
        $player = $this->player('curieux_'.bin2hex(random_bytes(3)));
        $this->client->loginUser($player);
        $this->client->request('GET', '/profil');
        self::assertSelectorNotExists('a[href="/admin/joueurs"]');
        foreach ([['GET', ''], ['GET', '/'.$player->getId()], ['POST', '/'.$player->getId().'/supprimer']] as [$method, $path]) {
            $this->client->request($method, '/admin/joueurs'.$path);
            self::assertResponseStatusCodeSame(404);
        }
        self::assertNotNull($this->find($player));
    }

    public function testAnAbandonedPlayerIsFoundAndDeleted(): void
    {
        $ghost = $this->player('fantome_'.bin2hex(random_bytes(3)), 'sub-'.bin2hex(random_bytes(4)));
        $this->client->loginUser($this->admin());
        $this->client->request('GET', '/profil');
        self::assertSelectorExists('a[href="/admin/joueurs"]');
        $crawler = $this->client->request('GET', '/admin/joueurs');
        self::assertStringContainsString('Abandonné', $crawler->filter('a[href="/admin/joueurs/'.$ghost->getId().'"]')->text());

        $crawler = $this->client->request('GET', '/admin/joueurs/'.$ghost->getId());
        self::assertSelectorNotExists('input[name="account"]');
        $this->client->submit($crawler->selectButton('Supprimer '.$ghost->getUsername())->form());
        self::assertResponseRedirects('/admin/joueurs');
        $this->client->followRedirect();
        self::assertSelectorTextContains('.flash', $ghost->getUsername().' est supprimé.');
        self::assertNull($this->find($ghost));
    }

    public function testTheAccountAtPocketIdGoesOnlyWhenAsked(): void
    {
        $this->client->loginUser($this->admin());
        foreach ([[false, false], [true, true]] as [$passkey, $asked]) {
            $player = $this->player('parti_'.bin2hex(random_bytes(3)), $subject = 'sub-'.bin2hex(random_bytes(4)));
            $this->pocketId->accounts[$subject] = $passkey;
            $crawler = $this->client->request('GET', '/admin/joueurs/'.$player->getId());
            // Useless without a passkey: ticked from the start.
            self::assertCount($passkey ? 0 : 1, $crawler->filter('input[name="account"][checked]'));
            $form = $crawler->selectButton('Supprimer '.$player->getUsername())->form();
            $asked ? $form['account']->tick() : $form['account']->untick();
            $this->client->submit($form);
            self::assertNull($this->find($player));
            self::assertSame(!$asked, isset($this->pocketId->accounts[$subject]));
        }
    }

    public function testNothingIsDeletedWhenPocketIdDoesNotAnswer(): void
    {
        $this->client->loginUser($this->admin());
        $player = $this->player('reste_'.bin2hex(random_bytes(3)), 'sub-reste-'.bin2hex(random_bytes(4)));
        $this->pocketId->accounts[(string) $player->getSsoSubject()] = false;
        $crawler = $this->client->request('GET', '/admin/joueurs/'.$player->getId());
        $this->pocketId->down = true;
        $this->client->submit($crawler->selectButton('Supprimer '.$player->getUsername())->form());
        self::assertResponseRedirects('/admin/joueurs/'.$player->getId());
        self::assertNotNull($this->find($player));
        $this->client->request('GET', '/admin/joueurs');
        self::assertSelectorTextContains('.notice', 'ne répond pas');
    }

    public function testAnAdminIsNotDeleted(): void
    {
        $admin = $this->admin();
        $this->client->loginUser($admin);
        $this->client->request('GET', '/admin/joueurs/'.$admin->getId());
        self::assertSelectorNotExists('form[action$="/supprimer"]');
    }

    /** SQLite does not cascade here: every row of the player must go, and no one else's. */
    public function testAllThatIsThePlayersGoes(): void
    {
        $em = $this->em();
        $player = $this->player('complet_'.bin2hex(random_bytes(3)));
        $demo = self::getContainer()->get(UserRepository::class)->findOneByUsername('demo');
        $invitation = new Invitation($demo);
        $invitation->reserveFor($player);
        $em->persist($invitation);
        $em->persist(new Friendship($player, $demo));
        $em->flush();
        // The demo player's games and progress, given to them.
        $before = [];
        foreach ([Game::class, XpEntry::class, EarnedBadge::class] as $entity) {
            $row = $em->getRepository($entity)->findOneBy(['player' => $demo]);
            self::assertNotNull($row, $entity);
            $em->createQuery("UPDATE $entity e SET e.player = :player WHERE e = :row")->execute(['player' => $player, 'row' => $row]);
            $before[$entity] = $em->getRepository($entity)->count([]);
        }
        $em->clear();

        self::getContainer()->get(PlayerRemover::class)->remove($em->find(User::class, $player->getId()));

        foreach ($before as $entity => $count) {
            self::assertSame($count - 1, $em->getRepository($entity)->count([]), $entity);
        }
        $em->clear();
        self::assertNull($em->find(Invitation::class, $invitation->getId())?->getGuest());
        self::assertNotNull($em->find(Invitation::class, $invitation->getId()));
        foreach ($em->getMetadataFactory()->getAllMetadata() as $meta) {
            foreach ($meta->associationMappings as $field => $mapping) {
                if (User::class === $mapping->targetEntity) {
                    self::assertSame(0, (int) $em->createQuery("SELECT COUNT(e.id) FROM {$meta->name} e WHERE IDENTITY(e.$field) = :id")->setParameter('id', $player->getId())->getSingleScalarResult(), $meta->name);
                }
            }
        }
    }

    private function admin(): User
    {
        return self::getContainer()->get(UserRepository::class)->findOneByUsername('chef_hortus') ?? $this->player('chef_hortus');
    }

    private function player(string $name, ?string $subject = null): User
    {
        $user = (new User())->setUsername($name)->setEmail($name.'@example.org')->finishOnboarding();
        if ($subject) {
            $user->linkSso($subject);
        }
        $this->em()->persist($user);
        $this->em()->flush();

        return $user;
    }

    private function find(User $player): ?User
    {
        $id = $player->getId();
        $this->em()->clear();

        return $this->em()->find(User::class, $id);
    }

    private function em(): EntityManagerInterface
    {
        return self::getContainer()->get(EntityManagerInterface::class);
    }
}
