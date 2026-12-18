<?php

namespace App\Controller;

use App\Entity\User;
use App\Enum\Speed;
use App\Lichess\LichessApi;
use App\Lichess\LichessException;
use App\Lichess\LichessPlayer;
use App\Player\People;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * The opponent's sheet, opened over an online game without leaving the board: a Turbo frame
 * (templates/online/_player_sheet.html.twig, assets/controllers/player_sheet_controller.ts). Who they are on
 * Lichess, and blocking them there.
 */
#[Route('/joueur-lichess/{name}', requirements: ['name' => '[A-Za-z0-9_-]{2,30}'])]
final class PlayerSheetController extends AbstractController
{
    #[Route('/fiche', name: 'player_sheet', methods: ['GET'])]
    public function show(#[CurrentUser] User $user, string $name, Request $request, LichessApi $lichess, People $people): Response
    {
        $me = (string) $user->getLichessUsername();
        // Asked with the player's token (it tells whether they block them); without it if Lichess refuses that one.
        $answer = $lichess->user($name, $user) ?? ($user->getLichessToken() ? $lichess->user($name) : null);
        $game = $request->query->getString('partie');

        return $this->render('online/_player_sheet.html.twig', [
            'name' => $name,
            'person' => $people->person($name),
            // Null when Lichess does not answer: the sheet still leads to their page.
            'player' => $answer ? LichessPlayer::of($answer, '' !== $me ? $lichess->crosstable($me, $name) : null, $me) : null,
            'speed' => Speed::tryFrom($request->query->getString('cadence')),
            'game' => preg_match('/^[A-Za-z0-9]{8}$/', $game) ? $game : null,
            'done' => $request->query->getString('fait'),
        ]);
    }

    /** Blocks them on Lichess, or no longer: it stops them from challenging, writing and being paired. */
    #[Route('/bloquer', name: 'player_block', methods: ['POST'])]
    public function block(#[CurrentUser] User $user, string $name, Request $request, LichessApi $lichess): RedirectResponse
    {
        if (!$this->isCsrfTokenValid('player', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $block = $request->request->getBoolean('bloquer');
        try {
            $lichess->block($user, $name, $block);
            $done = $block ? 'bloque' : 'debloque';
        } catch (LichessException) {
            $done = 'erreur';
        }

        return $this->redirectToRoute('player_sheet', [
            'name' => $name,
            'cadence' => $request->request->getString('cadence'),
            'partie' => $request->request->getString('partie'),
            'fait' => $done,
        ], Response::HTTP_SEE_OTHER);
    }
}
