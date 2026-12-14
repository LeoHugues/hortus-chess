<?php

namespace App\Progress;

use App\Entity\EarnedBadge;
use App\Entity\Game;
use App\Entity\Mistake;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Learn\LessonCatalog;
use App\Play\BotRoster;
use App\Repository\EarnedBadgeRepository;
use App\Repository\FriendshipRepository;
use App\Repository\LessonProgressRepository;
use App\Repository\XpEntryRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Checks, after an action, which badges the player has just deserved. Each condition is only
 * looked at while its badge is still to earn.
 */
final readonly class BadgeAwarder
{
    public function __construct(
        private EntityManagerInterface $em,
        private EarnedBadgeRepository $earned,
        private FriendshipRepository $friendships,
        private LessonProgressRepository $lessons,
        private LessonCatalog $catalog,
        private XpEntryRepository $xp,
    ) {
    }

    /** @return list<Badge> the badges earned just now */
    public function check(User $player): array
    {
        // What the action changed must be counted.
        $this->em->flush();
        $owned = $this->earned->byCode($player);
        $new = [];
        foreach (Badge::cases() as $badge) {
            if (isset($owned[$badge->value]) || !$this->deserves($player, $badge)) {
                continue;
            }
            $this->em->persist(new EarnedBadge($player, $badge->value));
            $new[] = $badge;
        }

        return $new;
    }

    private function deserves(User $player, Badge $badge): bool
    {
        return match ($badge) {
            Badge::Streak7 => $player->getBestStreak() >= 7,
            Badge::Streak30 => $player->getBestStreak() >= 30,
            Badge::Streak100 => $player->getBestStreak() >= 100,
            Badge::Puzzles10 => $this->solvedPuzzles($player) >= 10,
            Badge::Puzzles100 => $this->solvedPuzzles($player) >= 100,
            Badge::Puzzles1000 => $this->solvedPuzzles($player) >= 1000,
            Badge::Path5, Badge::Path10, Badge::Path15, Badge::Path20, Badge::Path25, Badge::Path30 => ($player->getLichessPuzzleRating() ?? 0) >= (int) $badge->puzzleRating(),
            Badge::Rush15 => $player->getBestRush() >= 15,
            Badge::Rush25 => $player->getBestRush() >= 25,
            Badge::Rush35 => $player->getBestRush() >= 35,
            Badge::PuzzleStreak10 => $player->getBestPuzzleStreak() >= 10,
            Badge::PuzzleStreak25 => $player->getBestPuzzleStreak() >= 25,
            Badge::PuzzleStreak50 => $player->getBestPuzzleStreak() >= 50,
            Badge::FirstWin => $this->botWins($player) > 0,
            Badge::BotSlayer => $this->botWins($player, BotRoster::strongest()->id) > 0,
            Badge::FirstReview => $this->count(Game::class, 'e.player = :player AND e.analysis IS NOT NULL', $player) > 0,
            Badge::Accuracy90 => $this->count(Game::class, 'e.player = :player AND e.accuracy >= 90', $player) > 0,
            Badge::FirstLesson => $this->lessons->countCompleted($player, 'lesson:') > 0,
            Badge::AllLessons => $this->lessons->countCompleted($player, 'lesson:') >= \count($this->catalog->lessons()),
            Badge::Repertoire => $this->lessons->countCompleted($player, 'opening:') >= 5,
            Badge::FirstFriend => [] !== $this->friendships->friendsOf($player),
            Badge::Mistakes10 => $this->count(Mistake::class, 'e.player = :player AND e.streak >= '.Mistake::MASTERED_AFTER, $player) >= 10,
            Badge::Daily7 => $this->xp->countFor($player, ['daily_puzzle']) >= 7,
        };
    }

    /** The puzzles solved, as the XP counts them (the puzzles themselves are Lichess's). */
    private function solvedPuzzles(User $player): int
    {
        return $this->xp->countFor($player, ['puzzle_clean', 'puzzle_helped']);
    }

    private function botWins(User $player, ?string $bot = null): int
    {
        $where = \sprintf("e.player = :player AND e.source = '%s' AND e.result = '%s'", GameSource::Bot->value, GameResult::Win->value);
        if (null !== $bot) {
            $where .= ' AND e.bot = '.$this->em->getConnection()->quote($bot);
        }

        return $this->count(Game::class, $where, $player);
    }

    /** @param class-string $entity */
    private function count(string $entity, string $where, User $player): int
    {
        return (int) $this->em->createQuery(\sprintf('SELECT COUNT(e.id) FROM %s e WHERE %s', $entity, $where))
            ->setParameter('player', $player)->getSingleScalarResult();
    }
}
