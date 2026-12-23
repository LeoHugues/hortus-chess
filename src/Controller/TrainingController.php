<?php

namespace App\Controller;

use App\Entity\TrainingSession;
use App\Entity\User;
use App\Enum\PuzzleMode;
use App\Lichess\LichessException;
use App\Lichess\LichessPuzzles;
use App\Puzzle\Difficulty;
use App\Puzzle\LichessPuzzle;
use App\Puzzle\PuzzleThemes;
use App\Repository\MistakeRepository;
use App\Repository\TrainingSessionRepository;
use App\Training\MistakeSheet;
use App\Training\SessionComposer;
use App\Training\SessionKeeper;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** « Ta séance »: ten positions chosen for the player, one address for all of them, then what came of it. */
#[Route('/problemes/seance')]
final class TrainingController extends AbstractController
{
    use ServesPuzzles;

    public function __construct(
        private readonly TrainingSessionRepository $sessions,
        private readonly SessionComposer $composer,
        private readonly SessionKeeper $keeper,
        private readonly LichessPuzzles $lichess,
        private readonly MistakeRepository $mistakes,
        private readonly MistakeSheet $sheet,
        private readonly EntityManagerInterface $em,
    ) {
    }

    /** Begins a session, or takes up the one under way. */
    #[Route('', name: 'training_start', methods: ['POST'])]
    public function start(#[CurrentUser] User $user, Request $request): Response
    {
        if (!$this->isCsrfTokenValid('training', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        if (null === $this->sessions->underWay($user)) {
            try {
                $steps = $this->composer->compose($user);
            } catch (LichessException) {
                $steps = $this->composer->fromGames($user);
            }
            if (!$steps) {
                return $this->redirectToRoute('puzzle_index');
            }
            $this->composer->forget($user);
            $this->em->persist(new TrainingSession($user, $steps));
            $this->em->flush();
        }

        return $this->redirectToRoute('training_step');
    }

    /** The step to do now; after the last one, the session's review. */
    #[Route('', name: 'training_step', methods: ['GET'])]
    public function step(#[CurrentUser] User $user, Request $request): Response
    {
        $session = $this->sessions->underWay($user);
        // A step that cannot be served any more (a game deleted, a puzzle gone) is left out.
        while (null !== $session && null !== $index = $session->current()) {
            $response = $this->show($user, $session, $index, $request);
            if (null !== $response) {
                return $response;
            }
            $session->note($index, TrainingSession::SKIPPED);
            $this->keeper->close($session);
            $this->em->flush();
        }
        $session ??= $this->sessions->finishedToday($user);

        return null === $session ? $this->redirectToRoute('puzzle_index') : $this->redirectToRoute('training_review', ['id' => $session->getId()]);
    }

    #[Route('/{id}/bilan', name: 'training_review', requirements: ['id' => '\d+'], methods: ['GET'])]
    public function review(#[CurrentUser] User $user, TrainingSession $session): Response
    {
        if ($session->getPlayer() !== $user) {
            throw $this->createNotFoundException();
        }

        return $this->render('training/review.html.twig', [
            'session' => $session,
            'summary' => $this->keeper->summary($session),
        ]);
    }

    private function show(User $user, TrainingSession $session, int $index, Request $request): ?Response
    {
        $step = $session->getSteps()[$index];
        $context = ['title' => 'Ta séance', 'session' => $session, 'step' => $index, 'sub' => self::reason($step)];
        $next = $this->generateUrl('training_step');
        if (TrainingSession::MISTAKE === $step['kind']) {
            $mistake = $this->mistakes->find($step['mistake'] ?? 0);
            if (null === $mistake || $mistake->getPlayer() !== $user) {
                return null;
            }

            return $this->render('mistake/train.html.twig', [
                'mistakes' => [$this->sheet->of($mistake, $this->generateUrl('mistake_result', ['id' => $mistake->getId(), 'etape' => $index]))],
                'context' => $context,
                'done_url' => $next,
                'back_url' => $this->generateUrl('puzzle_index'),
            ]);
        }
        if (!$user->canSolvePuzzles()) {
            return null;
        }
        [$mode, $angle] = match ($step['kind']) {
            TrainingSession::REPLAY => [PuzzleMode::Replay, LichessPuzzles::MIX],
            TrainingSession::MOTIF => [PuzzleMode::Theme, (string) $step['theme']],
            default => [PuzzleMode::Training, LichessPuzzles::MIX],
        };
        $gone = false;
        $response = $this->serve($request, function () use ($user, $session, $index, $step, $angle, &$gone): ?LichessPuzzle {
            $puzzle = $this->fetch($user, $step, $angle);
            if (null === $puzzle) {
                $gone = true;
            } elseif (!isset($step['puzzle'])) {
                $session->choose($index, $puzzle->id);
                $this->em->flush();
            }

            return $puzzle;
        }, $mode, $angle, $next, $context);

        return $gone ? null : $response;
    }

    /**
     * @param array<string, mixed> $step
     *
     * @throws LichessException
     */
    private function fetch(User $user, array $step, string $angle): ?LichessPuzzle
    {
        return match (true) {
            isset($step['puzzle']) => $this->lichess->find((string) $step['puzzle']),
            TrainingSession::MOTIF === $step['kind'] => $this->lichess->next($user, $angle, Difficulty::Normal),
            default => $this->lichess->next($user, null, Difficulty::Harder),
        };
    }

    /**
     * Why this position is there, said under the title. The motif is not named: it would give the move away.
     *
     * @param array<string, mixed> $step
     */
    private static function reason(array $step): string
    {
        return match ($step['kind']) {
            TrainingSession::MISTAKE => 'Une de tes parties',
            TrainingSession::REPLAY => 'Un problème manqué',
            TrainingSession::MOTIF => 'Ton motif à travailler',
            default => 'Le défi, pour finir',
        };
    }
}
