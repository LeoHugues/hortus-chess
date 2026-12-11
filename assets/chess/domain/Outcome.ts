import type { Chess } from 'chess.js';
import type { Color } from './types.ts';

/** How a game ended, in the words of the PGN and of the screen. */
export interface Outcome {
    result: '1-0' | '0-1' | '1/2-1/2';
    winner: Color | null;
    termination: 'mate' | 'resign' | 'outoftime' | 'stalemate' | 'repetition' | 'insufficient' | 'fiftymoves' | 'draw' | 'timevsinsufficient' | 'abort';
}

/** The outcome reached on the board, if the game is over. */
export function boardOutcome(chess: Chess): Outcome | null {
    if (chess.isCheckmate()) {
        const winner: Color = chess.turn() === 'w' ? 'black' : 'white';
        return { result: winner === 'white' ? '1-0' : '0-1', winner, termination: 'mate' };
    }
    if (chess.isStalemate()) return { result: '1/2-1/2', winner: null, termination: 'stalemate' };
    if (chess.isInsufficientMaterial()) return { result: '1/2-1/2', winner: null, termination: 'insufficient' };
    if (chess.isThreefoldRepetition()) return { result: '1/2-1/2', winner: null, termination: 'repetition' };
    if (chess.isDrawByFiftyMoves()) return { result: '1/2-1/2', winner: null, termination: 'fiftymoves' };
    return null;
}

export function resignation(loser: Color): Outcome {
    return loser === 'white' ? { result: '0-1', winner: 'black', termination: 'resign' } : { result: '1-0', winner: 'white', termination: 'resign' };
}

/** Out of time: lost, unless the opponent cannot mate with what is left. */
export function timeout(loser: Color, chess: Chess): Outcome {
    const winnerColor = loser === 'white' ? 'b' : 'w';
    if (!canMate(chess, winnerColor)) {
        return { result: '1/2-1/2', winner: null, termination: 'timevsinsufficient' };
    }
    return loser === 'white' ? { result: '0-1', winner: 'black', termination: 'outoftime' } : { result: '1-0', winner: 'white', termination: 'outoftime' };
}

export const agreedDraw = (): Outcome => ({ result: '1/2-1/2', winner: null, termination: 'draw' });

/** Anything more than a lone king, or a king with a single minor piece, can still mate. */
function canMate(chess: Chess, color: 'w' | 'b'): boolean {
    const pieces = chess.board().flat().filter((p) => p !== null && p.color === color && p.type !== 'k');
    if (pieces.length === 0) return false;
    if (pieces.length === 1 && (pieces[0]!.type === 'n' || pieces[0]!.type === 'b')) return false;
    return true;
}

/** "Victoire par mat", "Nulle par répétition"… from the point of view of a side (or neutral). */
export function describe(outcome: Outcome, viewer: Color | null): string {
    const how: Record<Outcome['termination'], string> = {
        mate: 'par mat',
        resign: 'par abandon',
        outoftime: 'au temps',
        stalemate: 'par pat',
        repetition: 'par répétition',
        insufficient: 'par manque de matériel',
        fiftymoves: 'par la règle des 50 coups',
        draw: 'par accord mutuel',
        timevsinsufficient: 'au temps, sans matériel pour mater',
        abort: '',
    };
    if (outcome.termination === 'abort') return 'Partie annulée';
    if (outcome.winner === null) return `Nulle ${how[outcome.termination]}`;
    if (viewer === null) return `${outcome.winner === 'white' ? 'Les Blancs gagnent' : 'Les Noirs gagnent'} ${how[outcome.termination]}`;
    return `${outcome.winner === viewer ? 'Victoire' : 'Défaite'} ${how[outcome.termination]}`;
}
