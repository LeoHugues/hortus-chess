<?php

namespace App\Tests\Functional;

use App\Entity\Game;
use App\Entity\GameHistory;
use App\Entity\User;
use App\Enum\GameSource;
use App\Import\GameImporter;
use App\Import\ImportReport;
use App\Play\OnlineGameRecorder;
use App\Repository\GameHistoryRepository;
use App\Repository\GameRepository;
use App\Tests\Lichess\FakeLichess;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Console\Tester\CommandTester;

/** The games brought from Lichess and Chess.com: the new ones, and a year of history little by little. */
final class ImportTest extends KernelTestCase
{
    private static int $count = 0;

    private User $player;
    private EntityManagerInterface $em;
    private GameImporter $importer;

    protected function setUp(): void
    {
        self::bootKernel();
        DemoDatabase::ensure(self::getContainer());
        $this->em = self::getContainer()->get(EntityManagerInterface::class);
        $this->importer = self::getContainer()->get(GameImporter::class);
        $name = 'import'.++self::$count;
        $this->player = (new User())->setUsername($name)->setEmail($name.'@example.org')->setPassword('x');
        $this->player->linkLichess('Lili'.self::$count, 'jeton', []);
        $this->player->setChesscomUsername('Coco'.self::$count);
        $this->em->persist($this->player);
        $this->em->flush();
        self::forget();
    }

    protected function tearDown(): void
    {
        self::forget();
        // The command visits every linked player: none of these must stay.
        $player = $this->em->find(User::class, $this->player->getId());
        self::getContainer()->get(\App\Security\PlayerRemover::class)->remove($player);
        parent::tearDown();
    }

    public function testEachSiteKeepsItsOwnHistorySoThatOneOutOfReachLosesNothing(): void
    {
        FakeLichess::$games = [FakeLichess::game('lichess1', $this->lichess(), self::ago('2 days'))];
        FakeLichess::$chesscomGames = self::archives(FakeLichess::chesscomGame('c1', $this->chesscom(), self::ago('2 days')));
        FakeLichess::$chesscomDown = true;

        $report = $this->importer->import($this->player);
        self::assertSame(['lichess' => 1, 'chesscom' => 0], $report->imported);
        self::assertSame(['Chess.com n’a pas pu être lu.'], $report->errors);
        self::assertNotNull($this->history(GameSource::Lichess));
        self::assertNull($this->history(GameSource::ChessCom));

        // Back: the game of two days ago is found, as if nothing had happened.
        FakeLichess::$chesscomDown = false;
        $report = $this->importer->import($this->player);
        self::assertSame(['lichess' => 0, 'chesscom' => 1], $report->imported);
        self::assertSame([], $report->errors);
    }

    public function testTheHistoryGoesBackAMonthAtATimeUpToAYear(): void
    {
        FakeLichess::$games = [
            FakeLichess::game('recent01', $this->lichess(), self::ago('10 days')),
            FakeLichess::game('spring01', $this->lichess(), self::ago('7 months')),
            FakeLichess::game('tooold01', $this->lichess(), self::ago('3 years')),
        ];
        FakeLichess::$chesscomGames = self::archives(
            FakeLichess::chesscomGame('old', $this->chesscom(), self::ago('3 years')),
            FakeLichess::chesscomGame('spring', $this->chesscom(), self::ago('7 months')),
            FakeLichess::chesscomGame('recent', $this->chesscom(), self::ago('10 days')),
        );
        self::assertSame(2, $this->importer->import($this->player)->total());

        $steps = 0;
        foreach ([GameSource::Lichess, GameSource::ChessCom] as $source) {
            $before = $this->history($source)->getKnownFrom();
            while ($this->importer->extend($this->player, $source)) {
                self::assertLessThan($before, $before = $this->history($source)->getKnownFrom());
                self::assertLessThan(40, ++$steps);
            }
            self::assertLessThanOrEqual(new \DateTimeImmutable('-1 year'), $this->history($source)->getKnownFrom());
        }
        self::assertSame(['recent', 'recent01', 'spring', 'spring01'], $this->ids());
        // Nothing twice.
        self::assertSame(0, $this->importer->import($this->player)->total());
    }

    public function testMoreNewGamesThanAskedForLeaveNoHole(): void
    {
        for ($i = 0; $i < 320; ++$i) {
            FakeLichess::$games[] = FakeLichess::game(\sprintf('many%04d', $i), $this->lichess(), self::ago("$i hours"));
        }
        self::assertSame(300, $this->importer->import($this->player)->imported['lichess']);
        $from = $this->history(GameSource::Lichess)->getKnownFrom();
        self::assertEqualsWithDelta(self::ago('299 hours')->getTimestamp(), $from->getTimestamp(), 5);
        $this->importer->extend($this->player, GameSource::Lichess);
        $this->importer->extend($this->player, GameSource::Lichess);
        self::assertCount(320, $this->ids());
    }

    /** Lichess files a game under the day it was created: one that lasted for weeks is not among the new ones. */
    public function testACorrespondenceGameBegunLongAgoIsBroughtWhenItEnds(): void
    {
        $this->importer->import($this->player);
        FakeLichess::$games = [FakeLichess::game('longgame', $this->lichess(), self::ago('5 weeks'), 'correspondence', ended: self::ago('1 hour'))];
        self::assertSame(1, $this->importer->import($this->player)->imported['lichess']);
    }

    public function testAnotherAccountLinkedIsReadFromTheStart(): void
    {
        FakeLichess::$games = [FakeLichess::game('first001', $this->lichess(), self::ago('40 days'))];
        $this->importer->import($this->player);
        $this->player->linkLichess('Nouveau', 'jeton', []);
        self::assertNull($this->history(GameSource::Lichess));
        FakeLichess::$games = [FakeLichess::game('second01', 'Nouveau', self::ago('40 days'))];
        self::assertSame(1, $this->importer->import($this->player)->imported['lichess']);
        self::assertCount(1, $this->em->getRepository(GameHistory::class)->findBy(['player' => $this->player, 'source' => GameSource::Lichess]));
    }

    public function testTheBackgroundCommandBringsEverythingThenStops(): void
    {
        FakeLichess::$games = [FakeLichess::game('bg000001', $this->lichess(), self::ago('1 day')), FakeLichess::game('bg000002', $this->lichess(), self::ago('9 months'))];
        $tester = new CommandTester((new Application(self::$kernel))->find('app:games:import'));
        self::assertSame(0, $tester->execute(['--once' => true]));
        self::assertSame(['bg000001', 'bg000002'], $this->ids());
        self::assertFalse(GameImporter::canExtend($this->history(GameSource::Lichess)));
        self::assertFalse(GameImporter::canExtend($this->history(GameSource::ChessCom)));
    }

    /** An import in the background must not take away the XP of a game ended while the player was away. */
    public function testAGameBroughtByAnImportStillGivesItsXpOnceOpened(): void
    {
        FakeLichess::$games = [FakeLichess::game('xpgame01', $this->lichess(), self::ago('3 hours'))];
        $this->importer->refresh($this->player, GameSource::Lichess, new ImportReport());
        $recorder = self::getContainer()->get(OnlineGameRecorder::class);
        self::assertSame(30, $recorder->record($this->player, 'xpgame01')['reward']->xp);
        self::assertSame(0, $recorder->record($this->player, 'xpgame01')['reward']->xp);
    }

    private static function forget(): void
    {
        FakeLichess::$games = FakeLichess::$chesscomGames = FakeLichess::$gamesAsked = [];
        FakeLichess::$chesscomDown = false;
    }

    private static function ago(string $time): \DateTimeImmutable
    {
        return new \DateTimeImmutable('-'.$time);
    }

    /**
     * @param array<string, mixed> ...$games oldest first
     *
     * @return array<string, list<array<string, mixed>>>
     */
    private static function archives(array ...$games): array
    {
        $months = [];
        foreach ($games as $game) {
            $months[gmdate('Y/m', $game['end_time'])][] = $game;
        }

        return $months;
    }

    private function lichess(): string
    {
        return (string) $this->player->getLichessUsername();
    }

    private function chesscom(): string
    {
        return (string) $this->player->getChesscomUsername();
    }

    private function history(GameSource $source): ?GameHistory
    {
        return self::getContainer()->get(GameHistoryRepository::class)->of($this->em->find(User::class, $this->player->getId()), $source);
    }

    /** @return list<string> */
    private function ids(): array
    {
        $games = self::getContainer()->get(GameRepository::class)->findRecent($this->em->find(User::class, $this->player->getId()), 1000);
        $ids = array_map(static fn (Game $game): string => $game->getExternalId(), $games);
        sort($ids);

        return $ids;
    }
}
