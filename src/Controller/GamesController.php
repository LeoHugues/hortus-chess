<?php

namespace App\Controller;

use App\Entity\Game;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;
use App\Import\GameImporter;
use App\Play\BotRoster;
use App\Player\People;
use App\Repository\FriendshipRepository;
use App\Repository\GameCursor;
use App\Repository\GameHistoryRepository;
use App\Repository\GameRepository;
use App\Review\ReviewReader;
use App\Review\ReviewRecorder;
use App\Settings\Habits;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** « Parties jouées »: every game played here or imported, and the review of each. */
#[Route('/parties')]
final class GamesController extends AbstractController
{
    use JsonApi;

    public const PER_PAGE = 20;

    /** A list read further than this is not read again behind the player's back. */
    public const READ_AGAIN = 200;

    public function __construct(
        private readonly FriendshipRepository $friendships,
        private readonly GameRepository $games,
        private readonly People $people,
    ) {
    }

    /** The games of one site, or those against the bots; the list goes on by itself (more()). */
    #[Route('', name: 'games_index', methods: ['GET'])]
    public function index(#[CurrentUser] User $user, Request $request, GameHistoryRepository $histories): Response
    {
        $list = $this->list($user, $request);
        ['source' => $source, 'speed' => $speed, 'result' => $result] = $list;
        $history = GameSource::Bot === $source ? null : $histories->of($user, $source);

        return $this->render('games/index.html.twig', $list + [
            'platforms' => Habits::platforms($user),
            'sources' => $this->games->sources($user),
            'record' => $this->games->record($user, null, $speed, $source),
            'unreviewed' => null === $speed && null === $result ? $this->games->findUnreviewed($user, 51, $source) : [],
            'history' => $history,
            'coming' => null !== $history && GameImporter::canExtend($history),
        ]);
    }

    /** What follows in the list: the rows alone, asked for by the page itself (assets/controllers/load_more_controller.ts). */
    #[Route('/suite', name: 'games_more', methods: ['GET'])]
    public function more(#[CurrentUser] User $user, Request $request, GameHistoryRepository $histories): Response
    {
        $list = $this->list($user, $request);
        $history = $list['more'] || GameSource::Bot === $list['source'] ? null : $histories->of($user, $list['source']);

        return $this->render('games/_page.html.twig', $list + [
            'history' => $history,
            'coming' => null !== $history && GameImporter::canExtend($history),
        ]);
    }

    /**
     * The games the address asks for: « avant », those that follow a place in the list (« vues » are shown above
     * already); « jusqua », all of them down to a place, to show a list again as far as it was read.
     *
     * @return array{games: list<Game>, more: bool, last: string|null, shown: int, filters: array<string, string>, source: GameSource, speed: Speed|null, result: GameResult|null}
     */
    private function list(User $user, Request $request): array
    {
        $query = $request->query;
        $asked = GameSource::tryFrom($query->getString('source'));
        // Not said: the site looked at last (_ui/platform_picker.html.twig), or else one where there are games.
        $source = $asked ?? Habits::shown($user, $user, $this->games->sources($user));
        $speed = Speed::tryFrom($query->getString('cadence'));
        $result = GameResult::tryFrom($query->getString('resultat'));
        $after = GameCursor::read($query->getString('avant'));
        $downTo = null === $after ? GameCursor::read($query->getString('jusqua')) : null;

        $limit = null === $downTo ? self::PER_PAGE : self::READ_AGAIN + self::PER_PAGE;
        $games = $this->games->findRecent($user, $limit + 1, $source, $speed, $result, $after, $downTo);
        $more = \count($games) > $limit;
        $games = \array_slice($games, 0, $limit);
        if (null !== $downTo && !$more && [] !== $games) {
            $more = [] !== $this->games->findRecent($user, 1, $source, $speed, $result, GameCursor::after($games[\count($games) - 1]));
        }
        $this->people->knowOpponents($games);

        return [
            'games' => $games,
            'more' => $more,
            'last' => [] === $games ? null : (string) GameCursor::after($games[\count($games) - 1]),
            'shown' => \count($games) + (null === $after ? 0 : max(0, $query->getInt('vues'))),
            'filters' => array_filter(['source' => $asked?->value, 'cadence' => $speed?->value, 'resultat' => $result?->value]),
            'source' => $source,
            'speed' => $speed,
            'result' => $result,
        ];
    }

    #[Route('/{id}', name: 'games_show', requirements: ['id' => '\d+'], methods: ['GET'])]
    public function show(#[CurrentUser] User $user, Game $game, Request $request, ReviewReader $reader): Response
    {
        $this->denyUnlessVisible($user, $game);
        $mine = $game->getPlayer() === $user;

        return $this->render('games/show.html.twig', [
            'game' => $game,
            'mine' => $mine,
            'bot' => null !== $game->getBot() ? BotRoster::find($game->getBot()) : null,
            'auto_review' => $mine && !$game->isReviewed() && $request->query->getBoolean('revoir'),
            'reader' => $reader->of($user, $game),
            'include_lichess_token' => true,
            // The move to open it at: the one of a mistake gone over (mistake/train.html.twig).
            'ply' => $request->query->getInt('coup', -1),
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
