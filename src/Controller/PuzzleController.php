<?php

namespace App\Controller;

use App\ChessCom\ChessComPuzzles;
use App\Entity\DailyResult;
use App\Entity\RushRun;
use App\Entity\User;
use App\Enum\PuzzleMode;
use App\Lichess\LichessException;
use App\Lichess\LichessPuzzles;
use App\Progress\Reward;
use App\Puzzle\DailyRace;
use App\Puzzle\Difficulty;
use App\Puzzle\LichessPuzzle;
use App\Puzzle\PuzzleLevel;
use App\Puzzle\PuzzleResultRecorder;
use App\Puzzle\PuzzleThemes;
use App\Repository\DailyResultRepository;
use App\Repository\FriendshipRepository;
use App\Repository\MistakeRepository;
use App\Repository\PositionChallengeRepository;
use App\Repository\RushRunRepository;
use App\Repository\TrainingSessionRepository;
use App\Settings\Habits;
use App\Stats\Curve;
use App\Training\Motifs;
use App\Training\SessionComposer;
use App\Training\SessionKeeper;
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
    use ServesPuzzles;

    /** What Lichess tells, each part in a frame of its page. */
    private const SESSION = 'seance';
    private const DAILY = 'du-jour';
    private const MOTIFS = 'motifs';
    private const THEMES = 'themes';
    private const DASHBOARD = 'tableau-de-bord';
    private const RACE = 'course';

    public const RUSH_MINUTES = [3, 5];

    /** The race under way: its day (null for a race of one's own), and its puzzles, [id => rating]. */
    private const RUSH = 'puzzles.rush';

    public function __construct(
        private readonly LichessPuzzles $lichess,
        private readonly DailyResultRepository $dailies,
        private readonly EntityManagerInterface $em,
    ) {
    }

    /**
     * « Entraînement »: the session made for the player first, then the puzzle of the day, the endless puzzles, the
     * race, their mistakes and their motifs. What needs Lichess comes in frames.
     */
    #[Route('', name: 'puzzle_index', methods: ['GET'])]
    public function index(
        #[CurrentUser] User $user,
        Request $request,
        MistakeRepository $mistakes,
        TrainingSessionRepository $sessions,
        SessionComposer $composer,
        Motifs $motifs,
        RushRunRepository $runs,
        PositionChallengeRepository $positions,
        FriendshipRepository $friendships,
    ): Response {
        if ($this->asksFrame($request, self::SESSION)) {
            return $this->render('training/_session.html.twig', $this->session($user, $sessions, $composer, true));
        }
        $friends = $friendships->friendsOf($user);
        if ($user->canSolvePuzzles() && $this->asksFrame($request, self::DAILY)) {
            return $this->render('puzzle/_daily.html.twig', $this->dailyCard($user, $friends, $this->lichess->daily()) + ['asked' => true]);
        }
        if ($user->canSolvePuzzles() && $this->asksFrame($request, self::MOTIFS)) {
            // The rating too, as Lichess knows it now: the levels of difficulty are told from it.
            try {
                $this->remember($user, $this->lichess->standing($user)['rating'] ?? null);
            } catch (LichessException) {
            }

            return $this->render('puzzle/_motifs.html.twig', ['motifs' => \array_slice($motifs->of($user), 0, 6)]);
        }
        // The rating as it was last known.
        $rating = $user->getLichessPuzzleRating();
        $race = $runs->race([$user, ...$friends], DailyRace::today());

        return $this->render('puzzle/index.html.twig', [
            'difficulty' => $this->chooseDifficulty($user, $request),
            'levels' => array_map(static fn (Difficulty $d): array => ['value' => $d->value, 'label' => $d->label(), 'around' => $d->around($rating)], Difficulty::cases()),
            'mistakes_due' => $mistakes->countDue($user),
            'mistakes_pending' => $mistakes->countPending($user),
            'positions' => $positions->waitingFor($user),
            'answers' => $positions->answeredFor($user),
            'race' => $race,
            'raced' => array_find($race, static fn (RushRun $r): bool => $r->getPlayer() === $user),
        ] + $this->session($user, $sessions, $composer, !$user->canSolvePuzzles()) + $this->dailyCard($user, $friends, $this->lichess->dailyIfKnown()));
    }

    /**
     * The session's card: under way, or what the next one is made of ($compose: without it, a frame asks for it).
     *
     * @return array<string, mixed>
     */
    private function session(User $user, TrainingSessionRepository $sessions, SessionComposer $composer, bool $compose): array
    {
        $underWay = $sessions->underWay($user);
        $steps = $trouble = null;
        if (null === $underWay && $compose) {
            try {
                $steps = $composer->compose($user);
            } catch (LichessException $e) {
                $steps = $composer->fromGames($user);
                $trouble = $e->getMessage();
            }
        }

        return [
            'under_way' => $underWay,
            'finished' => $sessions->finishedToday($user),
            'steps' => $steps,
            'trouble' => $trouble,
            'parts' => null === $steps ? [] : SessionComposer::parts($steps),
            'minutes' => null === $steps ? null : SessionComposer::minutes($steps),
        ];
    }

    /**
     * @param list<User> $friends
     *
     * @return array<string, mixed>
     */
    private function dailyCard(User $user, array $friends, ?LichessPuzzle $daily): array
    {
        $results = null === $daily ? [] : $this->dailies->among([$user, ...$friends], $daily->id);

        return [
            'daily' => $daily,
            'daily_mine' => array_find($results, static fn (DailyResult $r): bool => $r->getPlayer() === $user),
            'daily_friends' => array_values(array_filter($results, static fn (DailyResult $r): bool => $r->getPlayer() !== $user)),
        ];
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

        return $this->serve($request, fn () => $this->lichess->next($user, null, $difficulty), PuzzleMode::Training, LichessPuzzles::MIX, $this->generateUrl('puzzle_training'), [
            'title' => 'Sans fin',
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
            return $this->render('puzzle/themes.html.twig', ['chapters' => PuzzleThemes::chapters()]);
        }
        try {
            $stats = $this->lichess->themes($user);
        } catch (LichessException) {
            $stats = [];
        }

        return $this->render('puzzle/_themes.html.twig', ['chapters' => PuzzleThemes::chapters(), 'stats' => $stats]);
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

        return $this->serve($request, fn () => $this->lichess->next($user, $theme, $difficulty), PuzzleMode::Theme, $theme, $this->generateUrl('puzzle_theme', ['theme' => $theme]), [
            'title' => PuzzleThemes::name($theme),
            'sub' => $difficulty->label(),
            'theme' => $theme,
        ]);
    }

    #[Route('/du-jour', name: 'puzzle_daily', methods: ['GET'])]
    public function daily(#[CurrentUser] User $user, Request $request): Response
    {
        if ($redirect = $this->guard($user)) {
            return $redirect;
        }

        return $this->serve($request, fn () => $this->lichess->daily(), PuzzleMode::Daily, LichessPuzzles::MIX, $this->generateUrl('puzzle_index'), [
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

        return $this->serve($request, fn () => $this->lichess->find($id), PuzzleMode::Replay, LichessPuzzles::MIX, $this->generateUrl('puzzle_replay', ['vus' => implode(',', [...$skip, $id])]), [
            'title' => 'À refaire',
            'sub' => \sprintf('%d à refaire', \count($remaining)),
        ]);
    }

    /** The rush: the race of the day (the same for all, one try), or one's own, in 3 or 5 minutes. */
    #[Route('/rush', name: 'puzzle_rush', methods: ['GET'])]
    public function rush(#[CurrentUser] User $user, Request $request, RushRunRepository $runs, FriendshipRepository $friendships, ChessComPuzzles $chesscom, DailyRace $races): Response
    {
        if ($redirect = $this->guard($user)) {
            return $redirect;
        }
        $day = DailyRace::today();
        $mine = $runs->ofRace($user, $day);
        $asked = $request->query->getInt('minutes');
        $own = \in_array($asked, self::RUSH_MINUTES, true);
        if ($this->asksFrame($request, self::RACE)) {
            return $this->race($user, $request, $own || null !== $mine ? null : $races);
        }
        $minutes = $own ? $asked : DailyRace::MINUTES;

        return $this->render('puzzle/rush.html.twig', [
            'daily' => !$own,
            'mine' => $mine,
            'race' => $runs->race([$user, ...$friendships->friendsOf($user)], $day),
            'minutes' => $minutes,
            'best' => $runs->best($user, $minutes),
            'recent' => $runs->recent($user, 5),
            'chesscom' => $chesscom->of($user),
        ]);
    }

    /** The puzzles of a race, and the button that starts it: made ready while the player reads the rules. */
    private function race(User $user, Request $request, ?DailyRace $races): Response
    {
        $error = null;
        try {
            $puzzles = null === $races
                ? array_map(static fn (LichessPuzzle $p): array => $p->toArray(), $this->lichess->forRush($user))
                : $races->for($user)->getPuzzles();
        } catch (LichessException $e) {
            $puzzles = [];
            $error = $e->getMessage();
        }
        $request->getSession()->set(self::RUSH, ['day' => null === $races ? null : DailyRace::today(), 'ratings' => array_column($puzzles, 'rating', 'id')]);

        return $this->render('puzzle/_race.html.twig', ['puzzles' => $puzzles, 'error' => $error]);
    }

    #[Route('/rush/resultat', name: 'puzzle_rush_result', methods: ['POST'])]
    public function rushResult(#[CurrentUser] User $user, Request $request, PuzzleResultRecorder $recorder): JsonResponse
    {
        $data = $this->readJson($request);
        $minutes = (int) ($data['minutes'] ?? 0);
        $race = $request->getSession()->remove(self::RUSH);
        if (!\in_array($minutes, self::RUSH_MINUTES, true) || !\is_array($data['results'] ?? null) || !\is_array($race['ratings'] ?? null)) {
            return $this->jsonError('Résultat invalide.');
        }

        return new JsonResponse($recorder->recordRush($user, $minutes, \array_slice(array_values($data['results']), 0, 200), $race['ratings'], $race['day'] ?? null));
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

    /** One puzzle by its id (from the history, a link…): to look at it, nothing counts. */
    #[Route('/{id}', name: 'puzzle_show', requirements: ['id' => '[A-Za-z0-9]{5,8}'], methods: ['GET'], priority: -10)]
    public function show(#[CurrentUser] User $user, Request $request, string $id): Response
    {
        if ($redirect = $this->guard($user)) {
            return $redirect;
        }

        return $this->serve($request, fn () => $this->lichess->find($id), PuzzleMode::Open, LichessPuzzles::MIX, $this->generateUrl('puzzle_index'), [
            'title' => 'Problème '.$id,
        ]);
    }

    /** The result of a puzzle served here: sent to Lichess, then the XP. */
    #[Route('/{id}/resultat', name: 'puzzle_result', requirements: ['id' => '[A-Za-z0-9]{5,8}'], methods: ['POST'])]
    public function result(#[CurrentUser] User $user, string $id, Request $request, PuzzleResultRecorder $recorder, SessionKeeper $sessions): JsonResponse
    {
        $data = $this->readJson($request);
        $served = $request->getSession()->get(self::SERVED, []);
        $context = $served[$id] ?? null;
        if (!\is_array($context) || null === ($mode = PuzzleMode::tryFrom((string) $context[0]))) {
            return $this->jsonError('Ce problème n’est plus en cours : passe au suivant.');
        }
        unset($served[$id]);
        $request->getSession()->set(self::SERVED, $served);
        $solved = (bool) ($data['solved'] ?? false);
        $helped = (bool) ($data['helped'] ?? false);
        $step = $context[2] ?? null;
        try {
            $answer = $recorder->record($user, $id, $mode, (string) $context[1], $solved, $helped);
        } catch (LichessException $e) {
            // Lichess did not take it: the session goes on all the same.
            if (null !== $step) {
                $sessions->note($user, (int) $step, SessionKeeper::result($solved, $helped), new Reward());
                $this->em->flush();
            }

            return $this->jsonError($e->getMessage(), 502);
        }
        $reward = $answer['reward'];
        if (null !== $step) {
            $sessions->note($user, (int) $step, SessionKeeper::result($solved, $helped), $reward);
            $this->em->flush();
        }

        return new JsonResponse(['reward' => $reward->toArray()] + $answer);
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
