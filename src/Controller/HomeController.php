<?php

namespace App\Controller;

use App\Entity\User;
use App\Learn\LessonCatalog;
use App\Lichess\LichessApi;
use App\Play\BotRoster;
use App\Repository\FriendshipRepository;
use App\Repository\GameRepository;
use App\Repository\MistakeRepository;
use App\Repository\PuzzleAttemptRepository;
use App\Repository\PuzzleRepository;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

final class HomeController extends AbstractController
{
    #[Route('/', name: 'app_home')]
    public function index(
        #[CurrentUser] User $user,
        GameRepository $games,
        MistakeRepository $mistakes,
        PuzzleRepository $puzzles,
        PuzzleAttemptRepository $attempts,
        FriendshipRepository $friendships,
        LessonCatalog $catalog,
    ): Response {
        $today = new \DateTimeImmutable('today');
        $ratings = $games->latestRatings($user);
        $daily = $puzzles->findDaily($today);

        return $this->render('home/index.html.twig', [
            'today' => $today,
            'bot' => BotRoster::closestTo($ratings['rapid'] ?? $ratings['blitz'] ?? (int) round($user->getPuzzleRating()) - 200),
            'lesson' => $catalog->lessonOfTheDay($today),
            'mistakes' => $mistakes->countPending($user),
            'daily' => $daily,
            'daily_solved' => $daily && $attempts->solvedDaily($user, $daily),
            'recent' => $games->findRecent($user, 6),
            'incoming' => \count($friendships->incoming($user)),
        ]);
    }

    /** The live part of the home page (games in progress on Lichess, challenges received), loaded apart. */
    #[Route('/accueil/en-ligne', name: 'app_home_online')]
    public function online(#[CurrentUser] User $user, LichessApi $lichess): Response
    {
        return $this->render('home/_online.html.twig', [
            'playing' => $lichess->playing($user),
            'challenges' => $lichess->challenges($user)['in'],
        ]);
    }
}
