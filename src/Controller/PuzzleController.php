<?php

namespace App\Controller;

use App\ChessCom\ChessComPuzzles;
use App\Entity\User;
use App\Enum\PuzzleMode;
use App\Lichess\LichessException;
use App\Lichess\LichessPuzzles;
use App\Puzzle\Difficulty;
use App\Puzzle\LichessPuzzle;
use App\Puzzle\PuzzleLevel;
use App\Puzzle\PuzzleResultRecorder;
use App\Puzzle\PuzzleThemes;
use App\Repository\FriendshipRepository;
use App\Repository\MistakeRepository;
use App\Repository\RushRunRepository;
use App\Repository\XpEntryRepository;
use App\Settings\Habits;
use App\Stats\Curve;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * The puzzles, all from Lichess (LichessPuzzles): Lichess chooses them, rates them and keeps their
 * history; the results go back to it. The app adds its own XP, streak and badges, and the rush.
 */
#[Route('/problemes')]
final class PuzzleController extends AbstractController
{
    use Frames;
    use JsonApi;

    /** What Lichess tells, each part in a frame of its page. */
    private const STANDING = 'niveau';
    private const REPLAY = 'a-refaire';
    private const THEMES = 'themes';
    private const DASHBOARD = 'tableau-de-bord';
    private const RACE = 'course';

    public const RUSH_MINUTES = [3, 5];

    /** The puzzles served lately, waiting for their result: [id => [mode, angle]] (no result for one never served). */
    private const SERVED = 'puzzles.served';
    /** The puzzles of the rush under way: [id => rating]. */
    private const RUSH = 'puzzles.rush';

    public function __construct(
        private readonly LichessPuzzles $lichess,
        private readonly XpEntryRepository $xp,
        private readonly EntityManagerInterface $em,
    ) {
    }

    /** « Entraînement »: the puzzles at the difficulty chosen, and the other ways to train below. */
    #[Route('', name: 'puzzle_index', methods: ['GET'])]
    public function index(#[CurrentUser] User $user, Request $request, MistakeRepository $mistakes): Response
    {
        if ($user->canSolvePuzzles() && $this->asksFrame($request, self::STANDING)) {
            return $this->standing($user);
        }
        if ($user->canSolvePuzzles() && $this->asksFrame($request, self::REPLAY)) {
            try {
                $replay = \count($this->lichess->toReplay($user));
            } catch (LichessException) {
                $replay = 0;
            }

            return $this->render('puzzle/_replay.html.twig', ['replay' => $replay]);
        }
        // The rating as it was last known: Lichess corrects it in its frame.
        $rating = $user->getLichessPuzzleRating();

        return $this->render('puzzle/index.html.twig', [
            'difficulty' => $this->chooseDifficulty($user, $request),
            'levels' => array_map(static fn (Difficulty $d): array => ['value' => $d->value, 'label' => $d->label(), 'around' => $d->around($rating)], Difficulty::cases()),
            'daily_solved' => $this->xp->countFor($user, ['daily_puzzle'], new \DateTimeImmutable('today')) > 0,
            'mistakes' => $mistakes->countPending($user),
            'level' => PuzzleLevel::of($rating),
        ]);
    }

    /** Where the player stands, as Lichess has it now; or why it does not say. */
    private function standing(User $user): Response
    {
        $rating = null;
        $error = null;
        try {
            $rating = $this->lichess->standing($user);
            $this->remember($user, $rating['rating'] ?? null);
        } catch (LichessException $e) {
            $error = $e->getMessage();
        }

        return $this->render('puzzle/_standing.html.twig', [
            'rating' => $rating,
            'error' => $error,
            'level' => PuzzleLevel::of($rating['rating'] ?? $user->getLichessPuzzleRating()),
        ]);
    }

    /** The difficulty chosen on the page, kept for the next puzzles (assets/controllers/difficulty_controller.ts). */
    #[Route('/difficulte', name: 'puzzle_difficulty', methods: ['POST'])]
    public function setDifficulty(#[CurrentUser] User $user, Request $request): JsonResponse
    {
        $difficulty = Difficulty::tryFrom((string) ($this->readJson($request)['difficulty'] ?? ''));
        if (null === $difficulty) {
            return $this->jsonError('Difficulté inconnue.');
        }
        $this->keepDifficulty($user, $difficulty);

        return new JsonResponse(['difficulty' => $difficulty->value]);
    }

    /** The training: one puzzle after the other, at the difficulty chosen (?difficulte=, kept for the next ones). */
    #[Route('/entrainement', name: 'puzzle_training', methods: ['GET'])]
    public function training(#[CurrentUser] User $user, Request $request): Response
    {
        if ($redirect = $this->guard($user)) {
            return $redirect;
        }
        $difficulty = $this->chooseDifficulty($user, $request);

        return $this->serve($request, fn () => $this->lichess->next($user, null, $difficulty), PuzzleMode::Training, LichessPuzzles::MIX, 'puzzle_training', [
            'title' => 'Problèmes',
            'sub' => $difficulty->label(),
        ]);
    }

    #[Route('/themes', name: 'puzzle_themes', methods: ['GET'])]
    public function themes(#[CurrentUser] User $user, Request $request): Response
    {
        if ($redirect = $this->guard($user)) {
            return $redirect;
        }
        if (!$this->asksFrame($request, self::THEMES)) {
            return $this->render('puzzle/themes.html.twig', ['groups' => PuzzleThemes::GROUPS]);
        }
        try {
            $stats = $this->lichess->themes($user);
        } catch (LichessException) {
            $stats = [];
        }

        return $this->render('puzzle/_themes.html.twig', ['groups' => PuzzleThemes::GROUPS, 'stats' => $stats]);
    }

    #[Route('/themes/{theme}', name: 'puzzle_theme', requirements: ['theme' => '[A-Za-z0-9]+'], methods: ['GET'])]
    public function theme(#[CurrentUser] User $user, Request $request, string $theme): Response
    {
        if (!PuzzleThemes::exists($theme)) {
            throw $this->createNotFoundException();
        }
        if ($redirect = $this->guard($user)) {
            return $redirect;
        }
        $difficulty = $this->chooseDifficulty($user, $request);

        return $this->serve($request, fn () => $this->lichess->next($user, $theme, $difficulty), PuzzleMode::Theme, $theme, 'puzzle_theme', [
            'title' => PuzzleThemes::name($theme),
            'sub' => $difficulty->label(),
            'theme' => $theme,
        ], ['theme' => $theme]);
    }

    #[Route('/du-jour', name: 'puzzle_daily', methods: ['GET'])]
    public function daily(#[CurrentUser] User $user, Request $request): Response
    {
        if ($redirect = $this->guard($user)) {
            return $redirect;
        }

        return $this->serve($request, fn () => $this->lichess->daily(), PuzzleMode::Daily, LichessPuzzles::MIX, 'puzzle_index', [
            'title' => 'Problème du jour',
        ]);
    }

    /** The puzzles failed in the last 30 days, one after the other, as Lichess keeps them (unrated). */
    #[Route('/a-refaire', name: 'puzzle_replay', methods: ['GET'])]
    public function replay(#[CurrentUser] User $user, Request $request): Response
    {
        if ($redirect = $this->guard($user)) {
            return $redirect;
        }
        // The ones already shown in this round: Lichess may still list them until they are solved.
        $skip = \array_slice(array_filter(explode(',', $request->query->getString('vus'))), -50);
        try {
            $remaining = array_values(array_diff($this->lichess->toReplay($user), $skip));
        } catch (LichessException $e) {
            return $this->render('puzzle/empty.html.twig', ['error' => $e->getMessage()]);
        }
        if (!$remaining) {
            $this->addFlash('success', 'Plus aucun problème à refaire. Bravo !');

            return $this->redirectToRoute('puzzle_index');
        }
        $id = $remaining[0];

        return $this->serve($request, fn () => $this->lichess->find($id), PuzzleMode::Replay, LichessPuzzles::MIX, 'puzzle_replay', [
            'title' => 'À refaire',
            'sub' => \sprintf('%d à refaire', \count($remaining)),
        ], ['vus' => implode(',', [...$skip, $id])]);
    }

    #[Route('/rush', name: 'puzzle_rush', methods: ['GET'])]
    public function rush(#[CurrentUser] User $user, Request $request, RushRunRepository $runs, FriendshipRepository $friendships, ChessComPuzzles $chesscom): Response
    {
        if ($redirect = $this->guard($user)) {
            return $redirect;
        }
        if ($this->asksFrame($request, self::RACE)) {
            return $this->race($user, $request);
        }
        $minutes = \in_array($request->query->getInt('minutes', 3), self::RUSH_MINUTES, true) ? $request->query->getInt('minutes', 3) : 3;

        return $this->render('puzzle/rush.html.twig', [
            'minutes' => $minutes,
            'best' => $runs->best($user, $minutes),
            'recent' => $runs->recent($user, 5),
            'leaderboard' => $runs->leaderboard([$user, ...$friendships->friendsOf($user)], $minutes),
            'chesscom' => $chesscom->of($user),
        ]);
    }

    /** The puzzles of a race, and the button that starts it: made ready while the player reads the rules. */
    private function race(User $user, Request $request): Response
    {
        $error = null;
        try {
            $puzzles = $this->lichess->forRush($user);
        } catch (LichessException $e) {
            $puzzles = [];
            $error = $e->getMessage();
        }
        $request->getSession()->set(self::RUSH, array_combine(array_map(fn (LichessPuzzle $p) => $p->id, $puzzles), array_map(fn (LichessPuzzle $p) => $p->rating, $puzzles)));

        return $this->render('puzzle/_race.html.twig', ['puzzles' => array_map(fn (LichessPuzzle $p) => $p->toArray(), $puzzles), 'error' => $error]);
    }

    #[Route('/rush/resultat', name: 'puzzle_rush_result', methods: ['POST'])]
    public function rushResult(#[CurrentUser] User $user, Request $request, PuzzleResultRecorder $recorder): JsonResponse
    {
        $data = $this->readJson($request);
        $minutes = (int) ($data['minutes'] ?? 0);
        $ratings = $request->getSession()->remove(self::RUSH);
        if (!\in_array($minutes, self::RUSH_MINUTES, true) || !\is_array($data['results'] ?? null) || !\is_array($ratings)) {
            return $this->jsonError('Résultat invalide.');
        }

        return new JsonResponse($recorder->recordRush($user, $minutes, \array_slice(array_values($data['results']), 0, 200), $ratings));
    }

    /** Lichess's dashboard: the rating and its curve, the last month and week, the themes, the last puzzles. */
    #[Route('/tableau-de-bord', name: 'puzzle_dashboard', methods: ['GET'])]
    public function dashboard(#[CurrentUser] User $user, Request $request, ChessComPuzzles $chesscom): Response
    {
        if ($redirect = $this->guard($user)) {
            return $redirect;
        }
        if (!$this->asksFrame($request, self::DASHBOARD)) {
            return $this->render('puzzle/dashboard.html.twig', ['chesscom' => $chesscom->of($user)]);
        }
        try {
            $dashboard = $this->lichess->dashboard($user);
        } catch (LichessException $e) {
            return $this->render('puzzle/_dashboard.html.twig', ['dashboard' => null, 'error' => $e->getMessage()]);
        }
        $this->remember($user, $dashboard['rating']['rating'] ?? null);
        // The themes played enough to say something, from the weakest performance to the strongest.
        $themes = [];
        foreach ($dashboard['themes'] as $theme => $results) {
            if ($results['nb'] >= 3 && PuzzleThemes::exists($theme)) {
                $themes[] = ['theme' => $theme, 'solved' => $results['firstWins'], 'total' => $results['nb'], 'rate' => $results['firstWins'] / $results['nb'], 'performance' => $results['performance']];
            }
        }
        usort($themes, fn (array $a, array $b) => $a['performance'] <=> $b['performance']);

        return $this->render('puzzle/_dashboard.html.twig', [
            'dashboard' => $dashboard,
            'curve' => Curve::of($dashboard['history'], null, new \DateTimeImmutable()),
            'weakest' => \array_slice($themes, 0, 4),
            'strongest' => \array_slice(array_reverse($themes), 0, 4),
            'level' => PuzzleLevel::of($dashboard['rating']['rating'] ?? null),
        ]);
    }

    /** One puzzle by its id (from the history, a link…): unrated. */
    #[Route('/{id}', name: 'puzzle_show', requirements: ['id' => '[A-Za-z0-9]{5,8}'], methods: ['GET'], priority: -10)]
    public function show(#[CurrentUser] User $user, Request $request, string $id): Response
    {
        if ($redirect = $this->guard($user)) {
            return $redirect;
        }

        return $this->serve($request, fn () => $this->lichess->find($id), PuzzleMode::Replay, LichessPuzzles::MIX, 'puzzle_training', [
            'title' => 'Problème '.$id,
        ]);
    }

    /** The result of a puzzle served here: sent to Lichess, then the XP. */
    #[Route('/{id}/resultat', name: 'puzzle_result', requirements: ['id' => '[A-Za-z0-9]{5,8}'], methods: ['POST'])]
    public function result(#[CurrentUser] User $user, string $id, Request $request, PuzzleResultRecorder $recorder): JsonResponse
    {
        $data = $this->readJson($request);
        $served = $request->getSession()->get(self::SERVED, []);
        $context = $served[$id] ?? null;
        if (!\is_array($context) || null === ($mode = PuzzleMode::tryFrom((string) $context[0]))) {
            return $this->jsonError('Ce problème n’est plus en cours : passe au suivant.');
        }
        unset($served[$id]);
        $request->getSession()->set(self::SERVED, $served);
        try {
            return new JsonResponse($recorder->record($user, $id, $mode, (string) $context[1], (bool) ($data['solved'] ?? false), (bool) ($data['helped'] ?? false)));
        } catch (LichessException $e) {
            return $this->jsonError($e->getMessage(), 502);
        }
    }

    /**
     * Shows a puzzle, and notes it as served (its result will be taken once).
     *
     * @param callable(): ?LichessPuzzle $fetch
     * @param array<string, mixed>       $context   what the page shows above the board
     * @param array<string, string>      $nextQuery the query of the "next" link
     */
    private function serve(Request $request, callable $fetch, PuzzleMode $mode, string $angle, string $nextRoute, array $context, array $nextQuery = []): Response
    {
        try {
            $puzzle = $fetch();
        } catch (LichessException $e) {
            return $this->render('puzzle/empty.html.twig', ['error' => $e->getMessage()]);
        }
        if (null === $puzzle) {
            return $this->render('puzzle/empty.html.twig', ['error' => null]);
        }
        $session = $request->getSession();
        $served = $session->get(self::SERVED, []);
        unset($served[$puzzle->id]);
        $served[$puzzle->id] = [$mode->value, $angle];
        $session->set(self::SERVED, \array_slice($served, -30, preserve_keys: true));

        return $this->render('puzzle/play.html.twig', [
            'puzzle' => $puzzle,
            'mode' => $mode,
            'context' => $context,
            'next_url' => $this->generateUrl($nextRoute, $nextQuery),
            'result_url' => $this->generateUrl('puzzle_result', ['id' => $puzzle->id]),
            'themes' => array_map(fn (array $theme): array => $theme + ['url' => $this->generateUrl('puzzle_theme', ['theme' => $theme['tag']])], PuzzleThemes::labels($puzzle->themes)),
        ]);
    }

    /** Without a Lichess account allowed to solve puzzles, to the linked accounts first. */
    private function guard(User $user): ?Response
    {
        return $user->canSolvePuzzles() ? null : $this->redirectToRoute('accounts_index', ['besoin' => 'problemes']);
    }

    /** The difficulty asked in the query (?difficulte=), kept for the next puzzles; else the one kept. */
    private function chooseDifficulty(User $user, Request $request): Difficulty
    {
        $asked = Difficulty::tryFrom($request->query->getString('difficulte'));
        if (null !== $asked) {
            $this->keepDifficulty($user, $asked);
        }

        return $asked ?? Difficulty::tryFrom(Habits::get($user, Habits::PUZZLE_DIFFICULTY) ?? '') ?? Difficulty::Normal;
    }

    private function keepDifficulty(User $user, Difficulty $difficulty): void
    {
        if (Habits::get($user, Habits::PUZZLE_DIFFICULTY) !== $difficulty->value) {
            Habits::keep($user, Habits::PUZZLE_DIFFICULTY, $difficulty->value);
            $this->em->flush();
        }
    }

    /** Keeps a copy of the rating Lichess just gave, for the pages that show it without asking (profile, badges). */
    private function remember(User $user, ?int $rating): void
    {
        if (null !== $rating && $rating !== $user->getLichessPuzzleRating()) {
            $user->setLichessPuzzleRating($rating);
            $this->em->flush();
        }
    }
}
