<?php

namespace App\Controller;

use App\Entity\User;
use App\Home\Advisor;
use App\Learn\LessonCatalog;
use App\Lichess\LichessApi;
use App\Lichess\LichessPuzzles;
use App\Play\BotRoster;
use App\Play\GameCalls;
use App\Player\People;
use App\Player\Presence;
use App\Repository\DailyResultRepository;
use App\Repository\FriendshipRepository;
use App\Repository\GameRepository;
use App\Repository\LessonProgressRepository;
use App\Repository\MistakeRepository;
use App\Settings\Habits;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

final class HomeController extends AbstractController
{
    /** The player's home; for a visitor, the portal (what the app is, how to join, the Android app). */
    #[Route('/', name: 'app_home')]
    public function index(
        #[CurrentUser] ?User $user,
        GameRepository $games,
        MistakeRepository $mistakes,
        LichessPuzzles $puzzles,
        DailyResultRepository $dailies,
        LessonProgressRepository $progress,
        Advisor $advisor,
        LessonCatalog $catalog,
        People $people,
        FriendshipRepository $friendships,
    ): Response {
        if (!$user) {
            return $this->render('home/portal.html.twig');
        }
        if (!$user->isOnboarded()) {
            return $this->redirectToRoute('onboarding');
        }
        $today = new \DateTimeImmutable('today');
        // A bot at their measure: from the site they follow, the two are not on the same scale.
        $platform = Habits::platform($user, $user);
        $ratings = null === $platform ? [] : $games->latestRatings($user, $platform);
        // Without asking Lichess, which would hold up the whole page.
        $daily = $puzzles->dailyIfKnown();
        $recent = $games->findRecent($user, 6);
        $people->knowOpponents($recent);
        // The last game, while it waits for its review (within two days).
        $toReview = array_find($recent, static fn ($game): bool => null === $game->getAccuracy() && $game->getPlayedAt() > $today->modify('-2 days'));
        // Those who can be challenged first, in their order.
        $friends = $friendships->friendsOf($user);
        usort($friends, static fn (User $a, User $b): int => (null === $a->getLichessUsername()) <=> (null === $b->getLichessUsername()));

        return $this->render('home/index.html.twig', [
            'today' => $today,
            'bot' => BotRoster::closestTo($ratings['rapid'] ?? $ratings['blitz'] ?? ($user->getLichessPuzzleRating() ?? 1400) - 200),
            'advice' => $advisor->for($user, $toReview),
            'lesson' => $catalog->lessonToDo($progress->bySlug($user)),
            'mistakes' => $mistakes->countDue($user),
            'daily' => $daily,
            'daily_solved' => null !== $daily && null !== $dailies->of($user, $daily->id),
            'recent' => \array_slice($recent, 0, 3),
            'friends' => $friends,
            'to_review' => $toReview,
            'meet_vera' => Habits::hasToMeetVera($user),
        ]);
    }

    /**
     * The suggestions that depend on the friends, loaded apart (Lichess is asked where they are): a friend's game to
     * watch live, a friend to challenge (one who is here first, else the last seen). Cards of the « Envie de… » row.
     */
    #[Route('/accueil/suggestions', name: 'app_home_suggest')]
    public function suggest(#[CurrentUser] User $user, FriendshipRepository $friendships, Presence $presence): Response
    {
        $friends = array_values(array_filter($friendships->friendsOf($user), static fn (User $f): bool => null !== $f->getLichessUsername()));
        $statuses = $presence->of($friends);
        $watch = array_values(array_filter($friends, static fn (User $f): bool => null !== $statuses[(int) $f->getId()]->playing));
        $free = array_values(array_filter($friends, static fn (User $f): bool => null === $statuses[(int) $f->getId()]->playing));
        usort($free, static fn (User $a, User $b): int => [(int) !$statuses[(int) $a->getId()]->online, -($a->getSeenAt()?->getTimestamp() ?? 0)]
            <=> [(int) !$statuses[(int) $b->getId()]->online, -($b->getSeenAt()?->getTimestamp() ?? 0)]);

        return $this->render('home/_suggest.html.twig', [
            'watch' => \array_slice($watch, 0, 2),
            'challenge' => $user->canPlayOnline() ? ($free[0] ?? null) : null,
            'statuses' => $statuses,
        ]);
    }

    /** The live part of the home page (the friends who look for a game, the challenges received, the games in progress on Lichess), loaded apart. */
    #[Route('/accueil/en-ligne', name: 'app_home_online')]
    public function online(#[CurrentUser] User $user, LichessApi $lichess, People $people, GameCalls $calls): Response
    {
        // The games where it is the player's turn first: lit, they lead; the others wait, dimmed.
        $online = $lichess->underWay($user);
        $playing = $online['playing'] ?? [];
        usort($playing, static fn (array $a, array $b): int => (int) ($b['isMyTurn'] ?? false) <=> (int) ($a['isMyTurn'] ?? false));

        $challenges = $online['challenges']['in'] ?? [];
        $people->knowSides([...array_column($playing, 'opponent'), ...array_column($challenges, 'challenger')]);

        return $this->render('home/_online.html.twig', [
            'calls' => $calls->waitingFor($user),
            'playing' => $playing,
            'since' => $online['since'],
            'silent' => $user->canPlayOnline() && null === $online['playing'],
            'my_turn' => \count(array_filter($playing, static fn (array $game): bool => (bool) ($game['isMyTurn'] ?? false))),
            'challenges' => $challenges,
        ]);
    }
}
