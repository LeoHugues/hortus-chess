import { Chess } from 'chess.js';
import type { Uci } from './types.ts';

/**
 * A puzzle as Lichess's API gives it (src/Puzzle/LichessPuzzle.php): the game it comes from, in SAN up to
 * the opponent's move that sets the puzzle (the ply at index `initialPly`), and the solution in UCI from
 * there. PuzzleSession wants the position before that move and the move first: the game is replayed.
 */
export interface LichessPuzzleData {
    id: string;
    pgn: string;
    initialPly: number;
    solution: Uci[];
    rating: number;
    /** Lichess's tags (fork, mateIn2…): Michel names the idea with them once the puzzle is over. */
    themes?: string[];
}

export interface PuzzleStart {
    /** The position before the opponent's move. */
    fen: string;
    /** The opponent's move, then the solution. */
    moves: Uci[];
    /** The position the player faces, after the opponent's move (to analyse it). */
    faced: string;
}

export function puzzleStart(puzzle: Pick<LichessPuzzleData, 'pgn' | 'initialPly' | 'solution'>): PuzzleStart {
    const sans = puzzle.pgn.trim().split(/\s+/).filter((san) => san && !/^\d+\.+$/.test(san));
    if (sans.length <= puzzle.initialPly) {
        throw new Error('The game of the puzzle stops before its first move.');
    }
    const chess = new Chess();
    for (let ply = 0; ply < puzzle.initialPly; ply++) chess.move(sans[ply]!);
    const fen = chess.fen();
    const last = chess.move(sans[puzzle.initialPly]!);

    return { fen, moves: [`${last.from}${last.to}${last.promotion ?? ''}`, ...puzzle.solution], faced: chess.fen() };
}
