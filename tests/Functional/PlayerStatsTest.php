<?php

namespace App\Tests\Functional;

use App\Entity\Game;
use App\Entity\GameHistory;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;
use App\Lichess\RatingHistory;
use App\Repository\GameRepository;
use App\Stats\Period;
use App\Stats\PlayerStatsReader;
use App\Tests\Lichess\FakeLichess;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/** The figures of a player: each site its own, over each span, whole or by cadence. */
final class PlayerStatsTest extends KernelTestCase
{
    private static int $count = 0;
    private static int $games = 0;

    private \DateTimeImmutable $now;
    private User $player;
    private EntityManagerInterface $em;
    private PlayerStatsReader $reader;

    protected function setUp(): void
    {
        self::bootKernel();
        DemoDatabase::ensure(self::getContainer());
        $this->now = new \DateTimeImmutable('today 20:00');
        $this->em = self::getContainer()->get(EntityManagerInterface::class);
        $this->reader = self::getContainer()->get(PlayerStatsReader::class);
        $name = 'chiffres'.++self::$count;
        $this->player = (new User())->setUsername($name)->setEmail($name.'@example.org')->setPassword('x');
        $this->player->linkLichess('Chiffres'.self::$count, 'jeton', [])->setChesscomUsername('Chiffres'.self::$count);
        $this->em->persist($this->player);
        $this->em->flush();
        FakeLichess::$blitzHistory = [];
        // Kept from one run of the tests to the next.
        self::getContainer()->get(RatingHistory::class)->forget('Chiffres'.self::$count);
    }

    protected function tearDown(): void
    {
        FakeLichess::$blitzHistory = [];
        self::getContainer()->get(\App\Security\PlayerRemover::class)->remove($this->player);
        parent::tearDown();
    }

    public function testEachSiteIsCountedOnItsOwnOverEachSpan(): void
    {
        $this->played(GameSource::Lichess, '2 hours', GameResult::Win, 1510);
        $this->played(GameSource::Lichess, '3 days', GameResult::Loss, 1500);
        $this->played(GameSource::Lichess, '20 days', GameResult::Draw, 1490);
        $this->played(GameSource::Lichess, '70 days', GameResult::Win, 1480);
        $this->played(GameSource::Lichess, '200 days', GameResult::Win, 1450);
        $this->played(GameSource::Lichess, '500 days', GameResult::Win, 1300);
        $this->played(GameSource::ChessCom, '1 day', GameResult::Loss, 900, Speed::Rapid);

        $expected = ['semaine' => [1, 0, 1], 'mois' => [1, 1, 1], '3-mois' => [2, 1, 1], 'annee' => [3, 1, 1]];
        foreach (Period::cases() as $period) {
            $stats = $this->reader->read($this->player, GameSource::Lichess, $period, '', $this->now);
            self::assertSame($expected[$period->value], array_values($stats->record), $period->value);
            self::assertSame($stats->total(), array_sum(array_map(static fn ($bucket): int => $bucket->total(), $stats->buckets)), 'The columns add up to the record.');
        }

        $chesscom = $this->reader->read($this->player, GameSource::ChessCom, Period::Week, '', $this->now);
        self::assertSame([0, 0, 1], array_values($chesscom->record));
        self::assertSame(Speed::Rapid, $chesscom->speed?->speed);
        self::assertSame(900, $chesscom->speed->rating());

        $games = self::getContainer()->get(GameRepository::class);
        self::assertSame(['blitz' => 1510], $games->latestRatings($this->player, GameSource::Lichess));
        self::assertSame(['rapid' => 900], $games->latestRatings($this->player, GameSource::ChessCom));
    }

    public function testTheUsualCadenceFirstThenTheOneAskedOrAll(): void
    {
        $this->played(GameSource::Lichess, '1 day', GameResult::Win, 1500);
        $this->played(GameSource::Lichess, '2 days', GameResult::Win, 1490);
        $this->played(GameSource::Lichess, '3 days', GameResult::Loss, 1700, Speed::Rapid);

        $read = fn (string $choice) => $this->reader->read($this->player, GameSource::Lichess, Period::Month, $choice, $this->now);
        self::assertSame(Speed::Blitz, $read('')->speed?->speed);
        self::assertSame(Speed::Blitz, $read('bullet')->speed?->speed, 'Never played there: the usual one.');
        self::assertSame(1, $read('rapid')->total());
        self::assertNull($read(PlayerStatsReader::ALL)->speed);
        self::assertNull($read(PlayerStatsReader::ALL)->curve, 'Two cadences have no rating in common.');
        self::assertSame(3, $read(PlayerStatsReader::ALL)->total());
        self::assertSame(['blitz' => 2, 'rapid' => 1], array_combine(
            array_map(static fn ($s): string => $s->speed->value, $read('')->speeds),
            array_map(static fn ($s): int => $s->total(), $read('')->speeds),
        ), 'The figures of every cadence, whichever is shown.');
    }

    public function testTheCurveIsLichesssOwnWhenItAnswers(): void
    {
        $this->played(GameSource::Lichess, '2 days', GameResult::Win, 1500);
        $day = fn (string $ago): array => array_map('intval', [$this->now->modify("-$ago")->format('Y'), (int) $this->now->modify("-$ago")->format('n') - 1, $this->now->modify("-$ago")->format('j')]);
        FakeLichess::$blitzHistory = [[...$day('60 days'), 1400], [...$day('10 days'), 1470], [...$day('2 days'), 1508]];

        $stats = $this->reader->read($this->player, GameSource::Lichess, Period::Month, '', $this->now);

        self::assertSame(1508, $stats->speed?->rating());
        self::assertSame([1400, 1470, 1508], \array_slice(array_column($stats->curve->points ?? [], 'rating'), 0, 3));
        self::assertSame(108, $stats->curve?->change());
    }

    public function testGamesAgainstStockfishAreWithTheBots(): void
    {
        $this->played(GameSource::Lichess, '1 day', GameResult::Win, 1500);
        $this->played(GameSource::Lichess, '1 day', GameResult::Loss, null, Speed::Rapid, 'Stockfish');
        $this->played(GameSource::Bot, '1 day', GameResult::Draw, null, Speed::Rapid, 'Léon');

        self::assertSame([1, 0, 0], array_values($this->reader->read($this->player, GameSource::Lichess, Period::Week, PlayerStatsReader::ALL, $this->now)->record));
        self::assertSame([0, 1, 1], array_values($this->reader->read($this->player, GameSource::Bot, Period::Week, PlayerStatsReader::ALL, $this->now)->record));
    }

    public function testItSaysSinceWhenItCounts(): void
    {
        $known = $this->now->modify('-40 days');
        $this->em->persist(new GameHistory($this->player, GameSource::Lichess, (string) $this->player->getLichessUsername(), $known, $this->now));
        $this->em->flush();

        self::assertNull($this->reader->read($this->player, GameSource::Lichess, Period::Month, '', $this->now)->countedFrom);
        $year = $this->reader->read($this->player, GameSource::Lichess, Period::Year, '', $this->now);
        self::assertEquals($known, $year->countedFrom);
        self::assertTrue($year->coming);
    }

    private function played(GameSource $source, string $ago, GameResult $result, ?int $rating, Speed $speed = Speed::Blitz, ?string $bot = null): void
    {
        $game = (new Game($this->player, $source, 'chiffres'.++self::$games, 'white', $bot ?? 'Autre', $result, 'mate', $speed, '5+0', null !== $rating, '1. e4 e5 *', '', 2, $this->now->modify('-'.$ago)))
            ->setRatings($rating, 1500)->setBot($bot);
        $this->em->persist($game);
        $this->em->flush();
    }
}
