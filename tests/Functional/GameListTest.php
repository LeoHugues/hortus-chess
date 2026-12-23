<?php

namespace App\Tests\Functional;

use App\Entity\Game;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\DomCrawler\Crawler;

/** « Parties jouées »: one site at a time, filtered, and a list that goes on as it is read. */
final class GameListTest extends WebTestCase
{
    private static int $count = 0;

    private KernelBrowser $client;
    private User $player;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        DemoDatabase::ensure(self::getContainer());
        $name = 'liste'.++self::$count;
        $this->player = (new User())->setUsername($name)->setEmail($name.'@example.org')->setPassword('x')->finishOnboarding();
        $this->player->linkLichess('Liste'.self::$count, 'jeton', []);
        $em = $this->em();
        $em->persist($this->player);
        // 45 games, two by two at the same second: 30 won, 15 lost.
        for ($i = 0; $i < 45; ++$i) {
            $em->persist($this->game(GameSource::Lichess, \sprintf('partie%02d', $i), intdiv($i, 2), 2 === $i % 3 ? GameResult::Loss : GameResult::Win));
        }
        $em->persist($this->game(GameSource::Lichess, 'stockfish', 100, GameResult::Loss)->setBot('stockfish'));
        $em->flush();
        $this->client->loginUser($this->player);
    }

    protected function tearDown(): void
    {
        self::getContainer()->get(\App\Security\PlayerRemover::class)->remove($this->em()->find(User::class, $this->player->getId()));
        parent::tearDown();
    }

    public function testTheListGoesOnToItsEndWithoutMissingNorRepeatingAGame(): void
    {
        $crawler = $this->client->request('GET', '/parties');
        self::assertSelectorTextContains('.page', '45 parties sur Lichess');
        $seen = self::opponents($crawler);
        self::assertCount(20, $seen);

        // A game ends meanwhile: the list does not shift.
        $em = $this->em();
        $new = $this->game(GameSource::Lichess, 'nouvelle', -1, GameResult::Win, $em->find(User::class, $this->player->getId()));
        $em->persist($new);
        $em->flush();

        for ($pages = 1; $crawler->filter('a.list-more')->count() > 0; ++$pages) {
            $crawler = $this->client->request('GET', (string) $crawler->filter('a.list-more')->attr('data-url'));
            self::assertSelectorNotExists('.page');
            $seen = [...$seen, ...self::opponents($crawler)];
        }
        self::assertSame(3, $pages);
        self::assertCount(45, $seen);
        self::assertCount(45, array_unique($seen));
        self::assertNotContains('stockfish', $seen);
        self::assertSelectorTextContains('p.list-more', '45 parties');

        // Read again as far as it was shown: the 45, and the new one on top.
        $crawler = $this->client->request('GET', (string) $crawler->filter('p.list-more')->attr('data-refresh-address'));
        self::assertSame(['nouvelle', ...$seen], self::opponents($crawler));
        self::assertSelectorNotExists('a.list-more');
    }

    public function testAListReadInPartKeepsItsPlaceWhenReadAgain(): void
    {
        $crawler = $this->client->request('GET', '/parties?resultat=win');
        $seen = self::opponents($crawler);
        $again = $this->client->request('GET', (string) $crawler->filter('a.list-more')->attr('data-refresh-address'));
        self::assertSame($seen, self::opponents($again));
        self::assertSame($crawler->filter('a.list-more')->attr('data-url'), $again->filter('a.list-more')->attr('data-url'));
    }

    public function testTheBarFollowsTheSiteAndTheCadenceAndPointsAtTheResult(): void
    {
        $this->client->request('GET', '/parties?resultat=win');
        self::assertSelectorTextContains('.page', '30 parties sur Lichess');
        self::assertSelectorTextContains('.record-legend', '30 victoires 0 nulle 15 défaites');
        self::assertSelectorCount(2, '.record-legend .is-off');
        $this->client->request('GET', '/parties?cadence=rapid');
        self::assertSelectorNotExists('.record-legend');
        self::assertSelectorTextContains('.empty', 'Aucune partie avec ces filtres');
        $this->client->request('GET', '/parties?source=bot');
        self::assertSelectorTextContains('.record-legend', '0 victoire 0 nulle 1 défaite');
    }

    public function testAPlaceThatMakesNoSenseShowsTheBeginning(): void
    {
        foreach (['avant=abc', 'jusqua=1', 'avant=-1-2', 'avant[]=1-2'] as $place) {
            $crawler = $this->client->request('GET', '/parties?'.$place);
            if (400 === $this->client->getResponse()->getStatusCode()) {
                continue;
            }
            self::assertResponseIsSuccessful();
            self::assertCount(20, self::opponents($crawler));
        }
    }

    /** @return list<string> */
    private static function opponents(Crawler $crawler): array
    {
        return $crawler->filter('.game-row .row-main .sr-only')->each(static fn (Crawler $row): string => trim(str_replace(['Partie contre', ':'], '', $row->text())));
    }

    private function game(GameSource $source, string $opponent, int $hoursAgo, GameResult $result, ?User $player = null): Game
    {
        return (new Game($player ?? $this->player, $source, $opponent.'-'.self::$count, 'white', $opponent, $result, 'mate', Speed::Blitz, '180+2', true, '1. e4 e5 *', '', 2, new \DateTimeImmutable(\sprintf('2026-12-01 12:00 -%d hours', $hoursAgo))))->setRatings(1500, 1500);
    }

    private function em(): EntityManagerInterface
    {
        return self::getContainer()->get(EntityManagerInterface::class);
    }
}
