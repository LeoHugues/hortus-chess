<?php

namespace App\Tests\Functional;

use App\Entity\Friendship;
use App\Entity\Game;
use App\Entity\Mistake;
use App\Entity\PositionChallenge;
use App\Entity\TrainingSession;
use App\Entity\User;
use App\Lichess\LichessOAuth;
use App\Repository\MistakeRepository;
use App\Repository\UserRepository;
use App\Tests\Lichess\FakeLichess;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** « Ta séance », the mistakes, the race of the day, and the positions sent to a friend. */
final class TrainingTest extends WebTestCase
{
    /** Black mates in one: Qh4. */
    private const FEN = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2';

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        DemoDatabase::ensure(self::getContainer());
        self::getContainer()->get('cache.app')->clear();
        $em = $this->em();
        foreach ([TrainingSession::class, PositionChallenge::class, Mistake::class, \App\Entity\DailyResult::class, \App\Entity\RushRun::class] as $class) {
            $em->createQuery('DELETE FROM '.$class)->execute();
        }
    }

    public function testASessionFromItsCardToItsReview(): void
    {
        $this->mistake(1);
        $this->mistake(3);
        $this->signIn();
        $crawler = $this->client->request('GET', '/problemes', server: ['HTTP_TURBO_FRAME' => 'seance']);
        self::assertResponseIsSuccessful();
        self::assertSelectorCount(10, '.session-pips > i');
        self::assertSelectorTextContains('.session-parts', '2 de tes parties');
        self::assertSelectorTextContains('.session-parts', '1 à refaire');
        // The weakest on Lichess: pins, one of four.
        self::assertSelectorTextContains('.session-parts', 'clouages');
        $this->client->submit($crawler->selectButton('Commencer')->form());
        self::assertResponseRedirects('/problemes/seance');

        // The mistakes first, then the puzzles, at the same address.
        $sheet = $this->step()->filter('[data-controller="mistake"]');
        self::assertCount(1, $sheet);
        $mistake = json_decode((string) $sheet->attr('data-mistake-mistakes-value'), true)[0];
        $answer = $this->postJson($mistake['resultUrl'], ['found' => true]);
        self::assertGreaterThan(0, $answer['reward']['xp']);
        self::assertSame(2, $answer['rest']);
        $mistake = json_decode((string) $this->step()->filter('[data-controller="mistake"]')->attr('data-mistake-mistakes-value'), true)[0];
        $this->postJson($mistake['resultUrl'], ['found' => false]);
        $last = [];
        for ($i = 2; $i < 10; ++$i) {
            $this->step();
            self::assertSelectorExists('[data-controller="puzzle"]', 'step '.$i);
            self::assertSelectorExists('.session-pips > .is-current');
            $last = $this->postJson('/problemes/jmoKJ/resultat', ['solved' => 3 !== $i, 'helped' => 2 === $i]);
        }
        self::assertGreaterThan(0, $last['reward']['xp']);

        $this->client->request('GET', '/problemes/seance');
        $this->client->followRedirect();
        self::assertResponseIsSuccessful();
        self::assertSelectorTextContains('main', '7');
        $session = $this->em()->getRepository(TrainingSession::class)->findOneBy([]);
        self::assertNotNull($session->getFinishedAt());
        self::assertSame([7, 1, 2], [$session->count('clean'), $session->count('helped'), $session->count('missed')]);

        // Another one can follow; nobody else reads the review.
        $this->client->request('GET', '/problemes', server: ['HTTP_TURBO_FRAME' => 'seance']);
        self::assertSelectorTextContains('#seance', 'Une autre séance');
        $this->signIn('nadia');
        $this->client->request('GET', '/problemes/seance/'.$session->getId().'/bilan');
        self::assertResponseStatusCodeSame(404);
    }

    public function testASessionLeftIsTakenUpAgain(): void
    {
        $this->mistake(1);
        $this->signIn();
        $crawler = $this->client->request('GET', '/problemes', server: ['HTTP_TURBO_FRAME' => 'seance']);
        $this->client->submit($crawler->selectButton('Commencer')->form());
        // Its game deleted meanwhile: the step is left out, the session goes on.
        $this->em()->createQuery('DELETE FROM '.Mistake::class)->execute();
        $this->step();
        self::assertSelectorExists('[data-controller="puzzle"]');
        $this->client->request('GET', '/problemes');
        self::assertSelectorTextContains('#seance', 'Reprendre');
        $this->client->request('GET', '/');
        self::assertSelectorTextContains('.home-michel', 'On n’a pas fini ta séance : encore 9 positions.');
        self::assertSelectorExists('.home-michel a[href="/problemes/seance"]');
    }

    public function testWithoutLichessTheSessionIsMadeOfOnesOwnMistakes(): void
    {
        $this->mistake(1);
        $this->signIn();
        FakeLichess::$refuses = true;
        try {
            $this->client->request('GET', '/problemes', server: ['HTTP_TURBO_FRAME' => 'seance']);
            self::assertSelectorTextContains('.notice', 'relie-le à nouveau');
            self::assertSelectorCount(1, '.session-pips > i');
        } finally {
            FakeLichess::$refuses = false;
        }
    }

    public function testAMistakeIsServedAgainAfterItsRest(): void
    {
        $mistake = $this->mistake(1);
        $url = '/erreurs/'.$mistake->getId().'/resultat';
        $this->signIn();
        $this->client->request('GET', '/erreurs');
        self::assertSelectorExists('a[href="/erreurs/entrainement?position='.$mistake->getId().'"]');
        // With a hint, nothing moves.
        self::assertSame([null, false], $this->only($this->postJson($url, ['found' => true, 'helped' => true]), 'rest', 'mastered'));
        self::assertSame(2, $this->postJson($url, ['found' => true, 'motif' => 'mateIn1'])['rest']);
        // Again at once: good practice, no XP.
        self::assertSame(0, $this->postJson($url, ['found' => true])['reward']['xp']);
        $kept = self::getContainer()->get(MistakeRepository::class)->find($mistake->getId());
        self::assertSame(1, $kept->getStreak());
        self::assertSame('mateIn1', $kept->getMotif());
        $this->client->request('GET', '/erreurs');
        self::assertSelectorTextContains('main', 'revient le');
        $this->client->request('GET', '/erreurs/entrainement');
        self::assertResponseRedirects('/erreurs');
        // Touched in the list, it opens all the same.
        $this->client->request('GET', '/erreurs/entrainement?position='.$mistake->getId());
        self::assertResponseIsSuccessful();
    }

    public function testTheRaceOfTheDayIsTheSameForAllAndRunOnce(): void
    {
        [$demo, $friend] = [$this->user('demo'), $this->friend()];
        $friend->linkLichess('nadia_lichess', 'jeton-de-nadia', LichessOAuth::SCOPES);
        $this->em()->flush();
        $puzzles = [];
        foreach ([$demo, $friend] as $i => $player) {
            $this->client->loginUser($player);
            $crawler = $this->client->request('GET', '/problemes/rush', server: ['HTTP_TURBO_FRAME' => 'course']);
            $puzzles[] = $crawler->filter('#course')->html();
            $this->postJson('/problemes/rush/resultat', ['minutes' => 3, 'results' => [['id' => 'jmoKJ', 'solved' => 0 === $i]]]);
        }
        self::assertStringContainsString('jmoKJ', $puzzles[0]);
        self::assertSame($puzzles[0], $puzzles[1]);
        $this->client->request('GET', '/problemes/rush');
        self::assertSelectorTextContains('main', 'demo a fait 1');
        $this->client->request('GET', '/problemes');
        self::assertSelectorTextContains('a[href="/problemes/rush"]', 'demo mène avec 1');
    }

    public function testThePuzzleOfTheDaySaysWhoFoundIt(): void
    {
        $this->friend();
        $this->signIn();
        $this->client->request('GET', '/problemes/du-jour');
        FakeLichess::$solved = [];
        $this->postJson('/problemes/jmoKJ/resultat', ['solved' => true, 'helped' => false]);
        self::assertFalse(FakeLichess::$solved[0]['body']['solutions'][0]['rated'], 'It is the same for all, whatever their level: it moves no rating.');
        $this->signIn('nadia');
        $nadia = $this->user('nadia');
        $nadia->linkLichess('nadia_lichess', 'jeton-de-nadia', LichessOAuth::SCOPES);
        $this->em()->flush();
        $this->client->request('GET', '/problemes', server: ['HTTP_TURBO_FRAME' => 'du-jour']);
        // Who found it is only said to who has played it.
        self::assertSelectorTextContains('.daily-friends', '1 ami y a joué');
        $this->client->request('GET', '/problemes/du-jour');
        $this->postJson('/problemes/jmoKJ/resultat', ['solved' => false]);
        $this->client->request('GET', '/problemes', server: ['HTTP_TURBO_FRAME' => 'du-jour']);
        self::assertSelectorTextContains('.daily-friends', 'demo l’a trouvé');
    }

    public function testAPositionSentToAFriendAndTheirAnswer(): void
    {
        $mistake = $this->mistake(1);
        $friend = $this->friend();
        $this->signIn();
        self::assertSame('nadia', $this->postJson('/positions/envoyer', ['mistake' => $mistake->getId(), 'friend' => $friend->getId()])['sent']);
        $challenge = $this->em()->getRepository(PositionChallenge::class)->findOneBy([]);
        // Not to a stranger, not twice, and only the friend opens it.
        $this->postJson('/positions/envoyer', ['mistake' => $mistake->getId(), 'friend' => $friend->getId()], 400);
        $this->postJson('/positions/envoyer', ['mistake' => $mistake->getId(), 'friend' => 999999], 400);
        $this->client->request('GET', '/positions/'.$challenge->getId());
        self::assertResponseStatusCodeSame(404);

        $this->signIn('nadia');
        $this->client->request('GET', '/');
        self::assertSelectorTextContains('.home-michel', 'demo te met au défi');
        $this->client->request('GET', '/positions/'.$challenge->getId());
        self::assertResponseIsSuccessful();
        self::assertGreaterThan(0, $this->postJson('/positions/'.$challenge->getId().'/resultat', ['found' => true])['reward']['xp']);
        self::assertSame(0, $this->postJson('/positions/'.$challenge->getId().'/resultat', ['found' => true])['reward']['xp']);
        $this->signIn();
        $this->client->request('GET', '/problemes');
        self::assertSelectorTextContains('main', 'nadia a trouvé');
    }

    /** Opened by its address, a puzzle is only looked at. */
    public function testAPuzzleOpenedByItsLinkCountsForNothing(): void
    {
        $this->signIn();
        $before = $this->user('demo')->getPuzzleStreak();
        $this->client->request('GET', '/problemes/jmoKJ');
        $answer = $this->postJson('/problemes/jmoKJ/resultat', ['solved' => true, 'helped' => false]);
        self::assertSame(0, $answer['reward']['xp']);
        self::assertFalse($answer['streak']['counted']);
        self::assertSame($before, $this->user('demo')->getPuzzleStreak());
    }

    private function step(): \Symfony\Component\DomCrawler\Crawler
    {
        $crawler = $this->client->request('GET', '/problemes/seance');
        self::assertResponseIsSuccessful();

        return $crawler;
    }

    private function mistake(int $ply): Mistake
    {
        $demo = $this->user('demo');
        $game = $this->em()->getRepository(Game::class)->findOneBy(['player' => $demo]);
        $mistake = new Mistake($demo, $game, $ply, self::FEN, 'a6', 'd8h4', 'blunder', 40.0);
        $this->em()->persist($mistake);
        $this->em()->flush();

        return $mistake;
    }

    /** nadia, a friend of demo. */
    private function friend(): User
    {
        [$demo, $nadia] = [$this->user('demo'), $this->user('nadia')];
        if (!self::getContainer()->get(\App\Repository\FriendshipRepository::class)->areFriends($demo, $nadia)) {
            $friendship = new Friendship($demo, $nadia);
            $friendship->accept();
            $this->em()->persist($friendship);
            $this->em()->flush();
        }

        return $nadia;
    }

    private function user(string $name): User
    {
        return self::getContainer()->get(UserRepository::class)->findOneByUsername($name);
    }

    private function em(): EntityManagerInterface
    {
        return self::getContainer()->get(EntityManagerInterface::class);
    }

    private function signIn(string $name = 'demo'): void
    {
        $this->client->loginUser($this->user($name));
    }

    /** @return list<mixed> */
    private function only(array $answer, string ...$keys): array
    {
        return array_map(static fn (string $key): mixed => $answer[$key], array_values($keys));
    }

    /** @return array<string, mixed> */
    private function postJson(string $url, array $body, int $status = 200): array
    {
        $this->client->request('GET', '/analyse');
        $token = $this->client->getCrawler()->filter('meta[name="csrf-token"]')->attr('content');
        $this->client->request('POST', $url, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_X_CSRF_TOKEN' => $token], content: json_encode($body));
        self::assertResponseStatusCodeSame($status);

        return json_decode((string) $this->client->getResponse()->getContent(), true);
    }
}
