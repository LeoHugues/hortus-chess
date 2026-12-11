<?php

namespace App\Controller;

use App\Entity\Puzzle;
use App\Entity\User;
use App\Enum\PuzzleMode;
use App\Progress\PathPlan;
use App\Puzzle\PuzzleResultRecorder;
use App\Puzzle\PuzzleSelector;
use App\Puzzle\PuzzleThemes;
use App\Repository\FriendshipRepository;
use App\Repository\MistakeRepository;
use App\Repository\PuzzleAttemptRepository;
use App\Repository\PuzzleRepository;
use App\Repository\RushRunRepository;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

#[Route('/problemes')]
final class PuzzleController extends AbstractController
{
    use JsonApi;

    public const RUSH_MINUTES = [3, 5];

    public function __construct(
        private readonly PuzzleRepository $puzzles,
        private readonly PuzzleAttemptRepository $attempts,
        private readonly PuzzleSelector $selector,
    ) {
    }

    /** The path: levels climbed ten puzzles at a time, and the other ways to train below. */
    #[Route('', name: 'puzzle_path', methods: ['GET'])]
    public function path(#[CurrentUser] User $user, MistakeRepository $mistakes, RushRunRepository $rushes): Response
    {
        $level = $user->getPathLevel();
        $daily = $this->puzzles->findDaily(new \DateTimeImmutable('today'));

        return $this->render('puzzle/path.html.twig', [
            'levels' => PathPlan::window($level),
            'level' => $level,
            'progress' => $user->getPathProgress(),
            'per_level' => PathPlan::PUZZLES_PER_LEVEL,
            'next_milestone' => PathPlan::nextMilestone($level),
            'milestone' => PathPlan::milestone(PathPlan::nextMilestone($level)),
            'daily' => $daily,
            'daily_solved' => $daily && $this->attempts->solvedDaily($user, $daily),
            'mistakes' => $mistakes->countPending($user),
            'failed' => $this->attempts->countFailedPuzzles($user),
            'best_rush' => $user->getBestRush(),
            'total' => $this->puzzles->countAll(),
        ]);
    }

    #[Route('/parcours', name: 'puzzle_path_play', methods: ['GET'])]
    public function pathPlay(#[CurrentUser] User $user): Response
    {
        return $this->play($this->selector->forPath($user), PuzzleMode::Path, 'puzzle_path_play', [
            'title' => \sprintf('Niveau %d', $user->getPathLevel()),
            'progress' => $user->getPathProgress(),
            'milestone' => PathPlan::isMilestone($user->getPathLevel()),
        ]);
    }

    #[Route('/entrainement', name: 'puzzle_rated', methods: ['GET'])]
    public function rated(#[CurrentUser] User $user): Response
    {
        return $this->play($this->selector->forRating($user), PuzzleMode::Rated, 'puzzle_rated', ['title' => 'Entraînement classé']);
    }

    #[Route('/themes', name: 'puzzle_themes', methods: ['GET'])]
    public function themes(#[CurrentUser] User $user): Response
    {
        $stats = [];
        foreach ($this->attempts->byTheme($user) as $row) {
            $stats[$row['theme']] = $row;
        }

        return $this->render('puzzle/themes.html.twig', ['groups' => PuzzleThemes::GROUPS, 'stats' => $stats]);
    }

    #[Route('/themes/{theme}', name: 'puzzle_theme', requirements: ['theme' => '[A-Za-z0-9]+'], methods: ['GET'])]
    public function theme(#[CurrentUser] User $user, string $theme): Response
    {
        if (!PuzzleThemes::exists($theme)) {
            throw $this->createNotFoundException();
        }

        return $this->play($this->selector->forRating($user, $theme), PuzzleMode::Theme, 'puzzle_theme', [
            'title' => PuzzleThemes::name($theme),
            'theme' => $theme,
        ], ['theme' => $theme]);
    }

    #[Route('/du-jour', name: 'puzzle_daily', methods: ['GET'])]
    public function daily(): Response
    {
        return $this->play($this->puzzles->findDaily(new \DateTimeImmutable('today')), PuzzleMode::Daily, 'puzzle_path', ['title' => 'Problème du jour']);
    }

    /** The puzzles failed before, one after the other (each one leaves the list once solved). */
    #[Route('/a-refaire', name: 'puzzle_replay', methods: ['GET'])]
    public function replay(#[CurrentUser] User $user, Request $request): Response
    {
        $skip = array_slice(array_filter(explode(',', $request->query->getString('vus'))), -50);
        $failed = array_values(array_filter($this->attempts->findFailedPuzzles($user, 60), fn (Puzzle $p) => !\in_array($p->getId(), $skip, true)));
        if (!$failed) {
            $this->addFlash('success', 'Plus aucun problème à refaire. Bravo !');

            return $this->redirectToRoute('puzzle_path');
        }
        $puzzle = $failed[0];

        return $this->play($puzzle, PuzzleMode::Replay, 'puzzle_replay', [
            'title' => 'À refaire',
            'remaining' => \count($failed),
        ], ['vus' => implode(',', [...$skip, $puzzle->getId()])]);
    }

    #[Route('/rush', name: 'puzzle_rush', methods: ['GET'])]
    public function rush(#[CurrentUser] User $user, Request $request, RushRunRepository $runs, FriendshipRepository $friendships): Response
    {
        $minutes = \in_array($request->query->getInt('minutes', 3), self::RUSH_MINUTES, true) ? $request->query->getInt('minutes', 3) : 3;
        $puzzles = array_map(fn (Puzzle $p) => ['id' => $p->getId(), 'fen' => $p->getFen(), 'moves' => $p->getMoves(), 'rating' => $p->getRating()], $this->puzzles->findForRush(80));

        return $this->render('puzzle/rush.html.twig', [
            'minutes' => $minutes,
            'puzzles' => $puzzles,
            'best' => $runs->best($user, $minutes),
            'recent' => $runs->recent($user, 5),
            'leaderboard' => $runs->leaderboard([$user, ...$friendships->friendsOf($user)], $minutes),
        ]);
    }

    #[Route('/rush/resultat', name: 'puzzle_rush_result', methods: ['POST'])]
    public function rushResult(#[CurrentUser] User $user, Request $request, PuzzleResultRecorder $recorder): JsonResponse
    {
        $data = $this->readJson($request);
        $minutes = (int) ($data['minutes'] ?? 0);
        if (!\in_array($minutes, self::RUSH_MINUTES, true) || !\is_array($data['results'] ?? null)) {
            return $this->jsonError('Résultat invalide.');
        }

        return new JsonResponse($recorder->recordRush($user, $minutes, \array_slice(array_values($data['results']), 0, 200)));
    }

    #[Route('/tableau-de-bord', name: 'puzzle_dashboard', methods: ['GET'])]
    public function dashboard(#[CurrentUser] User $user): Response
    {
        $themes = array_values(array_filter($this->attempts->byTheme($user), fn (array $row) => $row['total'] >= 3 && PuzzleThemes::exists($row['theme'])));
        usort($themes, fn (array $a, array $b) => $a['rate'] <=> $b['rate']);

        return $this->render('puzzle/dashboard.html.twig', [
            'totals' => $this->attempts->totals($user),
            'week' => $this->attempts->totals($user, new \DateTimeImmutable('-7 days')),
            'history' => $this->attempts->ratingHistory($user, 120),
            'weakest' => \array_slice($themes, 0, 4),
            'strongest' => \array_slice(array_reverse($themes), 0, 4),
            'recent' => $this->attempts->findRecent($user, 20),
        ]);
    }

    /** One puzzle by its id (from the history, a link…): unrated. */
    #[Route('/{id}', name: 'puzzle_show', requirements: ['id' => '[A-Za-z0-9]{5,8}'], methods: ['GET'], priority: -10)]
    public function show(string $id): Response
    {
        return $this->play($this->puzzles->find($id), PuzzleMode::Replay, 'puzzle_rated', ['title' => 'Problème '.$id]);
    }

    #[Route('/{id}/resultat', name: 'puzzle_result', requirements: ['id' => '[A-Za-z0-9]{5,8}'], methods: ['POST'])]
    public function result(#[CurrentUser] User $user, string $id, Request $request, PuzzleResultRecorder $recorder): JsonResponse
    {
        $puzzle = $this->puzzles->find($id) ?? throw $this->createNotFoundException();
        $mode = PuzzleMode::tryFrom($request->query->getString('mode')) ?? PuzzleMode::Replay;
        if (\in_array($mode, [PuzzleMode::Rush, PuzzleMode::Lesson], true)) {
            $mode = PuzzleMode::Replay;
        }
        if (PuzzleMode::Daily === $mode && $this->puzzles->findDaily(new \DateTimeImmutable('today'))?->getId() !== $puzzle->getId()) {
            $mode = PuzzleMode::Replay;
        }
        $data = $this->readJson($request);

        return new JsonResponse($recorder->record(
            $user,
            $puzzle,
            $mode,
            (bool) ($data['solved'] ?? false),
            (bool) ($data['helped'] ?? false),
            max(0, min(3600, (int) ($data['seconds'] ?? 0))),
        ));
    }

    /**
     * @param array<string, mixed>  $context   what the page shows above the board
     * @param array<string, string> $nextQuery the query of the "next" link
     */
    private function play(?Puzzle $puzzle, PuzzleMode $mode, string $nextRoute, array $context, array $nextQuery = []): Response
    {
        if (null === $puzzle) {
            return $this->render('puzzle/empty.html.twig', ['total' => $this->puzzles->countAll()]);
        }

        return $this->render('puzzle/play.html.twig', [
            'puzzle' => $puzzle,
            'mode' => $mode,
            'context' => $context,
            'next_url' => $this->generateUrl($nextRoute, $nextQuery),
            'result_url' => $this->generateUrl('puzzle_result', ['id' => $puzzle->getId(), 'mode' => $mode->value]),
            'per_level' => PathPlan::PUZZLES_PER_LEVEL,
            'motifs' => PuzzleThemes::motifs($puzzle->getThemes()),
        ]);
    }
}
