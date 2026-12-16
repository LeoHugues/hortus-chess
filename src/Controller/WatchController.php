<?php

namespace App\Controller;

use App\Entity\User;
use App\Player\People;
use App\Repository\FriendshipRepository;
use App\Repository\GameRepository;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** "Regarder": Lichess TV live, by channel, and the latest games of one's friends. */
#[Route('/regarder')]
final class WatchController extends AbstractController
{
    /** Lichess TV's channels: id => [name, description]. */
    public const CHANNELS = [
        'best' => ['À la une', 'La partie la mieux classée du moment'],
        'bullet' => ['Bullet', 'Moins de 3 minutes'],
        'blitz' => ['Blitz', '3 à 8 minutes'],
        'rapid' => ['Rapide', '8 à 25 minutes'],
        'classical' => ['Classique', 'Plus de 25 minutes'],
        'ultraBullet' => ['Ultrabullet', 'Moins de 30 secondes'],
        'chess960' => ['Chess960', 'Les pièces mélangées'],
        'bot' => ['Robots', 'Des programmes entre eux'],
    ];

    #[Route('', name: 'watch_index', methods: ['GET'])]
    public function index(#[CurrentUser] User $user, FriendshipRepository $friendships, GameRepository $games, People $people): Response
    {
        $friendGames = [];
        foreach ($friendships->friendsOf($user) as $friend) {
            foreach ($games->findRecent($friend, 3) as $game) {
                $friendGames[] = $game;
            }
        }
        usort($friendGames, fn ($a, $b) => $b->getPlayedAt() <=> $a->getPlayedAt());
        $friendGames = \array_slice($friendGames, 0, 10);
        $people->knowOpponents($friendGames);

        return $this->render('watch/index.html.twig', [
            'channels' => self::CHANNELS,
            'friend_games' => $friendGames,
        ]);
    }

    /** A Lichess game, live: a friend's, from the home page (the friend followed is seen from their side). */
    #[Route('/partie/{id}', name: 'watch_game', requirements: ['id' => '[A-Za-z0-9]{8}'], methods: ['GET'])]
    public function game(string $id, Request $request): Response
    {
        $follow = $request->query->getString('suivre');

        return $this->render('watch/tv.html.twig', [
            'game' => $id,
            'follow' => preg_match('/^[\w-]{2,30}$/', $follow) ? $follow : '',
            'channel' => null,
            'channels' => self::CHANNELS,
        ]);
    }

    #[Route('/tv/{channel}', name: 'watch_tv', requirements: ['channel' => '[A-Za-z0-9]+'], methods: ['GET'])]
    public function tv(string $channel): Response
    {
        if (!isset(self::CHANNELS[$channel])) {
            throw $this->createNotFoundException();
        }

        return $this->render('watch/tv.html.twig', ['channel' => $channel, 'channels' => self::CHANNELS]);
    }
}
