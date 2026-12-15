<?php

namespace App\Controller;

use App\Entity\Game;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;
use App\Play\BotRoster;
use App\Player\People;
use App\Repository\FriendshipRepository;
use App\Repository\GameRepository;
use App\Review\ReviewRecorder;
use App\Settings\Habits;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** "Mes parties": every game played here or imported, and the review of each. */
#[Route('/parties')]
final class GamesController extends AbstractController
{
    use JsonApi;

    public const PER_PAGE = 20;

    public function __construct(private readonly FriendshipRepository $friendships)
    {
    }

    #[Route('', name: 'games_index', methods: ['GET'])]
    public function index(#[CurrentUser] User $user, Request $request, GameRepository $games, People $people): Response
    {
        $source = GameSource::tryFrom($request->query->getString('source'));
        // Both sites linked: one at a time, the one looked at last (_ui/platform_picker.html.twig).
        $platforms = Habits::platforms($user);
        if (null === $source && \count($platforms) > 1) {
            $source = Habits::platform($user, $user);
        }
        $speed = Speed::tryFrom($request->query->getString('cadence'));
        $result = GameResult::tryFrom($request->query->getString('resultat'));
        $page = max(1, $request->query->getInt('page', 1));
        $list = $games->findRecent($user, self::PER_PAGE + 1, ($page - 1) * self::PER_PAGE, $source, $speed, $result);
        $people->knowOpponents($list);

        return $this->render('games/index.html.twig', [
            'games' => \array_slice($list, 0, self::PER_PAGE),
            'has_more' => \count($list) > self::PER_PAGE,
            'page' => $page,
            'platforms' => $platforms,
            'source' => $source,
            'speed' => $speed,
            'result' => $result,
            'record' => $games->record($user, null, $speed, $source),
            'total' => $games->countFor($user),
            'unreviewed' => $games->findUnreviewed($user, 50, $source),
        ]);
    }

    #[Route('/{id}', name: 'games_show', requirements: ['id' => '\d+'], methods: ['GET'])]
    public function show(#[CurrentUser] User $user, Game $game, Request $request): Response
    {
        $this->denyUnlessVisible($user, $game);
        $mine = $game->getPlayer() === $user;

        return $this->render('games/show.html.twig', [
            'game' => $game,
            'mine' => $mine,
            'bot' => null !== $game->getBot() ? BotRoster::find($game->getBot()) : null,
            'auto_review' => $mine && !$game->isReviewed() && $request->query->getBoolean('revoir'),
            'include_lichess_token' => true,
        ]);
    }

    #[Route('/{id}/analyse', name: 'games_review', requirements: ['id' => '\d+'], methods: ['POST'])]
    public function review(#[CurrentUser] User $user, Game $game, Request $request, ReviewRecorder $recorder): JsonResponse
    {
        if ($game->getPlayer() !== $user) {
            throw $this->createNotFoundException();
        }
        $data = $this->readJson($request);
        if (!\is_array($data['plies'] ?? null) || \count($data['plies']) > 1000) {
            return $this->jsonError('Analyse invalide.');
        }
        $saved = $recorder->record(
            $game,
            array_values(array_filter($data['plies'], 'is_array')),
            \is_array($data['accuracy'] ?? null) ? $data['accuracy'] : [],
            \is_array($data['feats'] ?? null) ? array_values($data['feats']) : [],
        );

        return new JsonResponse(['reward' => $saved['reward']->toArray(), 'mistakes' => $saved['mistakes']]);
    }

    /** One's own games, and those of one's friends (to watch them). */
    private function denyUnlessVisible(User $user, Game $game): void
    {
        if ($game->getPlayer() === $user) {
            return;
        }
        if (!$this->friendships->areFriends($user, $game->getPlayer())) {
            throw $this->createNotFoundException();
        }
    }
}
