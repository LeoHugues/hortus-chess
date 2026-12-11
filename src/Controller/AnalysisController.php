<?php

namespace App\Controller;

use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** The free analysis board: engine, opening explorer, endgame tablebase, any PGN or FEN. */
final class AnalysisController extends AbstractController
{
    #[Route('/analyse', name: 'analysis_board', methods: ['GET'])]
    public function board(Request $request): Response
    {
        $fen = mb_substr(trim($request->query->getString('fen')), 0, 100);
        $orientation = $request->query->getString('orientation');

        return $this->render('analysis/board.html.twig', [
            'fen' => preg_match('#^[1-8pnbrqkPNBRQK/]+ [wb] [KQkq-]+ [a-h1-8-]+ \d+ \d+$#', $fen) ? $fen : '',
            'pgn' => mb_substr($request->query->getString('pgn'), 0, 20000),
            'orientation' => \in_array($orientation, ['white', 'black'], true) ? $orientation : 'white',
            'include_lichess_token' => true,
        ]);
    }
}
