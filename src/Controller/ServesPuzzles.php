<?php

namespace App\Controller;

use App\Entity\User;
use App\Enum\PuzzleMode;
use App\Lichess\LichessException;
use App\Puzzle\LichessPuzzle;
use App\Puzzle\PuzzleThemes;
use App\Review\ReviewReader;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Contracts\Service\Attribute\Required;

/** A puzzle on its screen (puzzle/play.html.twig), noted as served: its result will be taken once (PuzzleController::result). */
trait ServesPuzzles
{
    /** The puzzles served lately, waiting for their result: [id => [mode, angle, step of the session or null]] (no result for one never served). */
    private const SERVED = 'puzzles.served';

    private ReviewReader $reader;

    #[Required]
    public function setReader(ReviewReader $reader): void
    {
        $this->reader = $reader;
    }

    /**
     * @param callable(): ?LichessPuzzle $fetch
     * @param array<string, mixed>       $context what the page shows above the board; « step »: the step of the session it is
     */
    private function serve(Request $request, callable $fetch, PuzzleMode $mode, string $angle, string $nextUrl, array $context): Response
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
        $served[$puzzle->id] = [$mode->value, $angle, $context['step'] ?? null];
        $session->set(self::SERVED, \array_slice($served, -30, preserve_keys: true));

        return $this->render('puzzle/play.html.twig', [
            'puzzle' => $puzzle,
            'mode' => $mode,
            'context' => $context,
            // The coach speaks as in the review of their games.
            'reader' => $this->reader->levelOf($this->getUser()),
            'next_url' => $nextUrl,
            'result_url' => $this->generateUrl('puzzle_result', ['id' => $puzzle->id]),
            'themes' => array_map(fn (array $theme): array => $theme + ['url' => $this->generateUrl('puzzle_theme', ['theme' => $theme['tag']])], PuzzleThemes::labels($puzzle->themes)),
        ]);
    }

    /** Without a Lichess account allowed to solve puzzles, to the linked accounts first. */
    private function guard(User $user): ?Response
    {
        return $user->canSolvePuzzles() ? null : $this->redirectToRoute('accounts_index', ['besoin' => 'problemes']);
    }
}
