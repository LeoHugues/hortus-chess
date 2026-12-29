<?php

namespace App\Tests\Functional;

use App\Entity\Friendship;
use App\Entity\Game;
use App\Entity\Mistake;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;
use App\Repository\MistakeRepository;
use App\Security\PlayerRemover;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\DomCrawler\Crawler;

/** The review of a game, and what it knows of its reader: their level, and the mistakes that come back. */
final class ReviewTest extends WebTestCase
{
    private const FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    private static int $count = 0;

    private KernelBrowser $client;
    private User $player;
    private User $friend;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        DemoDatabase::ensure(self::getContainer());
        ++self::$count;
        [$this->player, $this->friend] = [$this->user('bilan'), $this->user('lectrice')];
        $friendship = new Friendship($this->player, $this->friend);
        $friendship->accept();
        $this->em()->persist($friendship);
        $this->em()->flush();
        $this->client->loginUser($this->player);
    }

    protected function tearDown(): void
    {
        foreach ([$this->player, $this->friend] as $player) {
            // What was read of the first one still names their friendship.
            $this->em()->clear();
            self::getContainer()->get(PlayerRemover::class)->remove($this->em()->find(User::class, $player->getId()));
        }
        parent::tearDown();
    }

    public function testAMistakeKeepsWhatItTeaches(): void
    {
        $game = $this->game();
        $this->review($game, ['threat', 'chance:fork', '<script>', null]);
        self::assertSame([1 => 'threat', 3 => 'chance:fork', 5 => null, 7 => null], $this->lessons($game));

        // Reviewed again: what a mistake teaches may change; it is not lost when nothing can be said of it any more.
        $this->review($game, ['guard', null, null, 'king']);
        self::assertSame([1 => 'guard', 3 => 'chance:fork', 5 => null, 7 => 'king'], $this->lessons($game));
    }

    public function testTheListPutsTogetherTheMistakesThatTeachTheSame(): void
    {
        $this->review($this->game(), ['king', 'chance:loose', 'threat', 'chance:counted', 'subtle']);
        $page = $this->client->request('GET', '/erreurs');
        self::assertSame(['Prises manquées', 'Et aussi'], $page->filter('.section-title')->each(static fn (Crawler $title): string => $title->text()));
        $rows = $page->filter('.sheet-list')->each(static fn (Crawler $sheet): array => $sheet->filter('a.row .meta.truncate')->each(static fn (Crawler $row): string => $row->text()));
        // Said once, over them; the others say it themselves.
        self::assertSame(['Contre adversaire', 'Contre adversaire'], $rows[0]);
        self::assertEqualsCanonicalizing(['Roi à découvert · Contre adversaire', 'Menace pas vue · Contre adversaire', 'Contre adversaire'], $rows[1]);
    }

    public function testTheMistakesKeptBeforeWhatTheyTeachAreNamedOnce(): void
    {
        $game = $this->game();
        $this->review($game, ['threat', null, null], lines: true);
        // Its review kept no lines to read it with.
        $older = $this->game('-1 day');
        $this->review($older, [null]);
        [1 => $named, 3 => $first, 5 => $second] = $ids = $this->ids($game);

        self::assertCount(1, $this->client->request('GET', '/erreurs')->filter('[data-controller="mistake-lessons"]'));
        $this->client->request('GET', '/erreurs/lecons');
        $unnamed = json_decode((string) $this->client->getResponse()->getContent(), true)['mistakes'];
        self::assertEqualsCanonicalizing([$first, $second], array_column($unnamed, 'id'));
        // The opponent's move before it, the mistake, the answer: what the coach reads it with.
        $sheet = array_column($unnamed, null, 'id')[$first];
        self::assertSame([3, 2, ['e5', 'a3', 'e5']], [$sheet['ply'], $sheet['around']['from'], array_column($sheet['around']['plies'], 'san')]);

        $this->client->loginUser($this->friend);
        self::assertSame(['named' => 0], $this->postJson('/erreurs/lecons', ['lessons' => array_fill_keys($ids, 'king')]));
        $this->client->loginUser($this->player);
        self::assertSame(['named' => 0], $this->postJson('/erreurs/lecons', ['lessons' => [$first => '<script>', $this->ids($older)[1] => 'king']]));
        self::assertSame(['named' => 0], $this->postJson('/erreurs/lecons', ['lessons' => 'king']));
        self::assertSame(['named' => 2], $this->postJson('/erreurs/lecons', ['lessons' => [$named => 'king', $first => 'guard', $second => 'subtle']]));
        self::assertSame([1 => 'threat', 3 => 'guard', 5 => 'subtle'], $this->lessons($game));
        self::assertSame([1 => null], $this->lessons($older));
        self::assertCount(0, $this->client->request('GET', '/erreurs')->filter('[data-controller="mistake-lessons"]'));

        $this->client->request('POST', '/erreurs/lecons', server: ['CONTENT_TYPE' => 'application/json'], content: '{"lessons": {}}');
        self::assertResponseStatusCodeSame(403);
    }

    public function testAnExerciseNamesItsMistakeWhenNobodyHas(): void
    {
        $game = $this->game();
        $this->review($game, [null]);
        $url = '/erreurs/'.$this->ids($game)[1].'/resultat';
        foreach (['<script>' => null, 'guard' => 'guard', 'king' => 'guard'] as $said => $kept) {
            $this->postJson($url, ['found' => false, 'lesson' => $said]);
            self::assertSame([1 => $kept], $this->lessons($game));
        }
    }

    public function testAMistakeThatComesBackIsCountedOverTheMonthBeforeTheGame(): void
    {
        foreach (['-31 days' => ['threat'], '-29 days' => ['threat', 'king'], '-2 days' => ['threat'], '+1 day' => ['threat']] as $when => $lessons) {
            $this->review($this->game($when), $lessons);
        }
        $game = $this->game();
        $this->review($game, ['threat', 'time']);
        // Its own mistakes are left out: the page has them.
        $habits = $this->shown($game)['habits'];
        ksort($habits);
        self::assertSame(['king' => 1, 'threat' => 2], $habits);

        // A friend reads the game, not the habits of the player.
        $this->client->loginUser($this->friend);
        self::assertSame([], $this->shown($game)['habits']);
    }

    public function testThePlayerCorrectsTheLevelMichelTookThemFor(): void
    {
        $game = $this->game(rating: 1240);
        self::assertSame(['level' => '', 'rating' => 1240, 'habits' => []], $this->shown($game));

        $this->postJson('/reglages/niveau', ['level' => 'confirme']);
        self::assertSame('confirme', $this->shown($game)['level']);
        foreach (['grand-maitre', '', null, ['confirme']] as $unknown) {
            $this->postJson('/reglages/niveau', ['level' => $unknown], 400);
        }
        // The settings, saved on their own page, leave it as it is.
        $crawler = $this->client->request('GET', '/reglages');
        $this->client->submit($crawler->filter('input[name="settings[sound]"]')->closest('form')->form());
        self::assertResponseRedirects('/reglages');
        self::assertSame('confirme', $this->shown($game)['level']);

        // The reader's own, on a friend's game too.
        $this->client->loginUser($this->friend);
        self::assertSame('', $this->shown($game)['level']);
        // Not without the token of the page.
        $this->client->request('POST', '/reglages/niveau', server: ['CONTENT_TYPE' => 'application/json'], content: '{"level":"debutant"}');
        self::assertResponseStatusCodeSame(403);
    }

    public function testAgainstABotThePlayersOwnRatingSpeaks(): void
    {
        $game = $this->game(source: GameSource::Bot, rating: null);
        self::assertSame(0, $this->shown($game)['rating']);

        // Failing that of a game, the puzzles', which runs higher.
        $player = $this->em()->find(User::class, $this->player->getId());
        $player->linkLichess('Bilan'.self::$count, 'jeton', []);
        $player->setLichessPuzzleRating(1700);
        $this->em()->flush();
        self::assertSame(1500, $this->shown($game)['rating']);
        $this->game('-1 hour', rating: 1385);
        self::assertSame(1385, $this->shown($game)['rating']);
    }

    /** @return array{level: string, rating: int, habits: array<string, int>} what the page of a game knows of its reader */
    private function shown(Game $game): array
    {
        $page = $this->client->request('GET', '/parties/'.$game->getId())->filter('[data-controller="analysis"]');
        self::assertResponseIsSuccessful();

        return [
            'level' => (string) $page->attr('data-analysis-level-value'),
            'rating' => (int) $page->attr('data-analysis-rating-value'),
            'habits' => json_decode((string) $page->attr('data-analysis-habits-value'), true, flags: \JSON_THROW_ON_ERROR),
        ];
    }

    /**
     * @param list<string|null> $lessons what each of the player's moves, all of them mistakes, teaches
     * @param bool              $lines   the engine's lines that explain them are kept as well
     */
    private function review(Game $game, array $lessons, bool $lines = false): void
    {
        $evidence = $lines ? ['evidence' => ['best' => ['moves' => ['e2e4', 'e7e5'], 'cp' => 30, 'mate' => null], 'reply' => ['moves' => ['e7e5'], 'cp' => -150, 'mate' => null]]] : [];
        $plies = [];
        foreach ($lessons as $lesson) {
            $plies[] = ['fen' => self::FEN, 'san' => 'a3', 'uci' => 'a2a3', 'cp' => -150, 'best' => 'e2e4', 'bestSan' => 'e4', 'class' => 'mistake', 'loss' => 14.2, 'lesson' => $lesson] + $evidence;
            $plies[] = ['fen' => self::FEN, 'san' => 'e5', 'uci' => 'e7e5', 'cp' => -150, 'best' => 'e7e5', 'bestSan' => 'e5', 'class' => 'best', 'loss' => 0];
        }
        $this->postJson('/parties/'.$game->getId().'/analyse', ['plies' => $plies, 'accuracy' => ['white' => 50, 'black' => 90], 'feats' => []]);
    }

    /** @return array<int, string|null> ply => what its mistake teaches */
    private function lessons(Game $game): array
    {
        return array_map(static fn (Mistake $mistake): ?string => $mistake->getLesson(), $this->mistakes($game));
    }

    /** @return array<int, int> ply => its mistake */
    private function ids(Game $game): array
    {
        return array_map(static fn (Mistake $mistake): int => $mistake->getId(), $this->mistakes($game));
    }

    /** @return array<int, Mistake> by ply */
    private function mistakes(Game $game): array
    {
        $this->em()->clear();
        $kept = self::getContainer()->get(MistakeRepository::class)->ofGame($this->em()->find(Game::class, $game->getId()));
        ksort($kept);

        return $kept;
    }

    private function game(string $when = 'now', GameSource $source = GameSource::Lichess, ?int $rating = 1240): Game
    {
        $em = $this->em();
        $game = new Game($em->find(User::class, $this->player->getId()), $source, uniqid('bilan'), 'white', 'adversaire', GameResult::Loss, 'resign', Speed::Rapid, '10+0', null !== $rating, '1. a3 e5 *', self::FEN, 2, new \DateTimeImmutable($when));
        $em->persist($game->setRatings($rating, null));
        $em->flush();

        return $game;
    }

    private function user(string $name): User
    {
        $name .= self::$count;
        $user = (new User())->setUsername($name)->setEmail($name.'@example.org')->setPassword('x')->finishOnboarding();
        $this->em()->persist($user);

        return $user;
    }

    private function em(): EntityManagerInterface
    {
        return self::getContainer()->get(EntityManagerInterface::class);
    }

    /** @param array<string, mixed> $body */
    private function postJson(string $url, array $body, int $status = 200): mixed
    {
        $token = $this->client->request('GET', '/analyse')->filter('meta[name="csrf-token"]')->attr('content');
        $this->client->request('POST', $url, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_X_CSRF_TOKEN' => $token], content: json_encode($body, \JSON_THROW_ON_ERROR));
        self::assertResponseStatusCodeSame($status);

        return json_decode((string) $this->client->getResponse()->getContent(), true);
    }
}
