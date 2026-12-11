<?php

namespace App\DataFixtures;

use App\Chess\PgnReader;
use App\Entity\Friendship;
use App\Entity\Game;
use App\Entity\Puzzle;
use App\Entity\PuzzleAttempt;
use App\Entity\RushRun;
use App\Entity\User;
use App\Entity\XpEntry;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\PuzzleMode;
use App\Enum\Speed;
use Doctrine\Bundle\FixturesBundle\Fixture;
use Doctrine\Persistence\ObjectManager;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

/**
 * A demo world: the account demo@hortus.chess (password "hortus-demo"), three friends, a few games
 * against the bots, some puzzles solved, and the seed puzzles of data/puzzles/seed.csv.
 * All the names are invented.
 */
final class AppFixtures extends Fixture
{
    public const PASSWORD = 'hortus-demo';

    /** Short games, as one plays them against bots: [bot, colour, result, termination, pgn moves, days ago]. */
    private const GAMES = [
        ['Gaspard', 'white', '1-0', 'mate', '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#', 1],
        ['Margaux', 'black', '0-1', 'resign', '1. d4 Nf6 2. Bg5 Ne4 3. Bf4 c5 4. f3 Qa5+ 5. c3 Nf6 6. d5 Qb6 7. Qd2 Qxb2 8. Qxb2', 2],
        ['Basile', 'white', '1/2-1/2', 'repetition', '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Bg5 e6 7. f4 Qb6 8. Qd2 Qxb2 9. Rb1 Qa3 10. Rb3 Qa5 11. Rb1 Qa3 12. Rb3 Qa5 13. Rb1 Qa3', 3],
        ['Capucine', 'black', '0-1', 'mate', '1. f3 e5 2. g4 Qh4#', 4],
        ['Basile', 'white', '0-1', 'resign', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3#', 6],
        ['Léon', 'white', '1-0', 'mate', '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#', 8],
    ];

    public function __construct(
        private readonly UserPasswordHasherInterface $hasher,
        #[Autowire('%kernel.project_dir%/data/puzzles/seed.csv')]
        private readonly string $seedPuzzles,
    ) {
    }

    public function load(ObjectManager $manager): void
    {
        $puzzles = $this->loadPuzzles($manager);

        $demo = $this->player('demo', 'demo@hortus.chess', '#E8692C', 'N', 'FR', 'Joueuse du dimanche, fan des fourchettes.');
        $demo->setPath(6, 4)->setPuzzleRating(1240, 140, 0.09);
        $friends = [
            $this->player('margot_k', 'margot@example.org', '#93C06E', 'Q', 'FR', 'Club de Lyon, 1 600 en rapide.'),
            $this->player('theo.b', 'theo@example.org', '#CDB8F2', 'B', 'BE', null),
            $this->player('nadia', 'nadia@example.org', '#F6C453', 'R', 'CH', 'Je reprends les échecs après dix ans.'),
        ];
        $stranger = $this->player('jules_fou', 'jules@example.org', '#8FC1E3', 'P', 'CA', null);
        foreach ([$demo, ...$friends, $stranger] as $user) {
            $manager->persist($user);
        }
        foreach ($friends as $i => $friend) {
            $friendship = 0 === $i % 2 ? new Friendship($demo, $friend) : new Friendship($friend, $demo);
            $friendship->accept();
            $manager->persist($friendship);
        }
        $manager->persist(new Friendship($stranger, $demo)); // a request waiting

        // The week's league and the streak.
        foreach ([[$demo, [40, 12, 12, 30, 20]], [$friends[0], [80, 60]], [$friends[1], [25]], [$friends[2], [12, 12, 4]]] as [$user, $amounts]) {
            foreach ($amounts as $amount) {
                $manager->persist(new XpEntry($user, $amount, 'puzzle_clean'));
                $user->addXp($amount);
            }
        }
        $demo->addXp(860);
        $demo->setStreak(5, new \DateTimeImmutable('yesterday'));
        $friends[0]->addXp(2400);
        $friends[0]->setStreak(23, new \DateTimeImmutable('today'));

        foreach (self::GAMES as $i => [$bot, $color, $result, $termination, $moves, $daysAgo]) {
            $manager->persist($this->game($demo, "Partie contre $bot", $bot, $color, $result, $termination, $moves, $daysAgo, 'demo-'.$i));
        }
        $manager->persist($this->game($friends[0], 'Partie contre Victor', 'Victor', 'white', '1-0', 'mate', self::GAMES[5][4], 0, 'margot-1'));

        // Some puzzles already done, and rush runs.
        foreach (\array_slice($puzzles, 0, 12) as $i => $puzzle) {
            $solved = 0 !== $i % 4;
            $manager->persist(new PuzzleAttempt($demo, $puzzle, PuzzleMode::Rated, $solved, 1 === $i % 5, 20 + 7 * $i, 1180 + 5 * $i, 1180 + 5 * $i + ($solved ? 6 : -9)));
        }
        $manager->persist(new RushRun($demo, 3, 14, 1180));
        $demo->recordRush(14);
        $manager->persist(new RushRun($friends[0], 3, 22, 1520));
        $friends[0]->recordRush(22);

        $manager->flush();
    }

    private function player(string $username, string $email, string $color, string $piece, ?string $country, ?string $bio): User
    {
        $user = (new User())->setUsername($username)->setEmail($email)->setAvatarColor($color)->setAvatarPiece($piece)->setCountry($country)->setBio($bio);

        return $user->setPassword($this->hasher->hashPassword($user, self::PASSWORD));
    }

    private function game(User $player, string $event, string $bot, string $color, string $result, string $termination, string $moves, int $daysAgo, string $id): Game
    {
        $date = new \DateTimeImmutable("-$daysAgo days 18:30");
        $white = 'white' === $color ? $player->getUsername() : $bot;
        $black = 'black' === $color ? $player->getUsername() : $bot;
        $pgn = \sprintf("[Event \"%s\"]\n[Site \"Hortus Chess\"]\n[Date \"%s\"]\n[White \"%s\"]\n[Black \"%s\"]\n[Result \"%s\"]\n\n%s %s\n", $event, $date->format('Y.m.d'), $white, $black, $result, $moves, $result);
        $game = new Game($player, GameSource::Bot, $id, $color, $bot, GameResult::fromPgn($result, $color), $termination, Speed::Rapid, '600+0', false, $pgn, '', \count(PgnReader::read($pgn)['moves']), $date);

        return $game->setBot(mb_strtolower(strtr($bot, ['é' => 'e'])));
    }

    /** @return list<Puzzle> */
    private function loadPuzzles(ObjectManager $manager): array
    {
        $puzzles = [];
        $file = new \SplFileObject($this->seedPuzzles);
        $file->setFlags(\SplFileObject::READ_CSV | \SplFileObject::SKIP_EMPTY | \SplFileObject::READ_AHEAD);
        foreach ($file as $i => $row) {
            if (0 === $i || \count($row) < 8) {
                continue;
            }
            $puzzle = new Puzzle($row[0], $row[1], explode(' ', $row[2]), (int) $row[3], (int) $row[4], (int) $row[5], (int) $row[6], explode(' ', $row[7]), $row[8] ?: null, $row[9] ?? null ?: null);
            $manager->persist($puzzle);
            $puzzles[] = $puzzle;
        }

        return $puzzles;
    }
}
