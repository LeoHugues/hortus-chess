<?php

namespace App\Controller;

use App\Entity\User;
use App\Learn\LessonCatalog;
use App\Lichess\LichessApi;
use App\Lichess\LichessPuzzles;
use App\Play\BotRoster;
use App\Play\GameCalls;
use App\Player\People;
use App\Repository\FriendshipRepository;
use App\Repository\GameRepository;
use App\Repository\MistakeRepository;
use App\Repository\XpEntryRepository;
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
        XpEntryRepository $xp,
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
        $daily = $puzzles->daily();
        $recent = $games->findRecent($user, 6);
        $people->knowOpponents($recent);
        // Those who can be challenged first, in their order.
        $friends = $friendships->friendsOf($user);
        usort($friends, static fn (User $a, User $b): int => (null === $a->getLichessUsername()) <=> (null === $b->getLichessUsername()));

        return $this->render('home/index.html.twig', [
            'today' => $today,
            'bot' => BotRoster::closestTo($ratings['rapid'] ?? $ratings['blitz'] ?? ($user->getLichessPuzzleRating() ?? 1400) - 200),
            'lesson' => $catalog->lessonOfTheDay($today),
            'mistakes' => $mistakes->countPending($user),
            'daily' => $daily,
            'daily_solved' => $daily && $xp->countFor($user, ['daily_puzzle'], $today) > 0,
            'recent' => $recent,
            'friends' => $friends,
        ]);
    }

    /** The live part of the home page (the friends who look for a game, the challenges received, the games in progress on Lichess), loaded apart. */
    #[Route('/accueil/en-ligne', name: 'app_home_online')]
    public function online(#[CurrentUser] User $user, LichessApi $lichess, People $people, GameCalls $calls): Response
    {
        // The games where it is the player's turn first: lit, they lead; the others wait, dimmed.
        $playing = $lichess->playing($user);
        usort($playing, static fn (array $a, array $b): int => (int) ($b['isMyTurn'] ?? false) <=> (int) ($a['isMyTurn'] ?? false));

        $challenges = $lichess->challenges($user)['in'];
        $people->knowSides([...array_column($playing, 'opponent'), ...array_column($challenges, 'challenger')]);

        return $this->render('home/_online.html.twig', [
            'calls' => $calls->waitingFor($user),
            'playing' => $playing,
            'my_turn' => \count(array_filter($playing, static fn (array $game): bool => (bool) ($game['isMyTurn'] ?? false))),
            'challenges' => $challenges,
        ]);
    }
}
