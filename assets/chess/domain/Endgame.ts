import type { Uci } from './types.ts';

/**
 * The theoretical endgames of the "Apprendre" tab, played against Lichess's tablebase: its defence is
 * perfect, and its verdict judges each move. Nothing here is guessed: the tablebase knows every position of
 * seven pieces or fewer, and these rules only read its answers.
 */

/** What the player must do: mate, promote a pawn, take every piece but the king (keeping the win), or hold the draw. */
export type EndgameGoal = 'mate' | 'promote' | 'capture' | 'draw';

/** The tablebase's answer for a position, as far as these rules need it (LichessData.tablebase). */
export interface TablebaseAnswer {
    category: string;
    dtm: number | null;
    moves: Array<{ uci: Uci; san: string; category: string; dtm: number | null }>;
}

export type Outcome = 'win' | 'draw' | 'loss';

/**
 * The result with best play for the side to move. A win the fifty-move rule takes away (cursed-win) is a
 * draw, as on the board; "unknown" (more than seven pieces) gives null.
 */
export function outcomeOf(category: string): Outcome | null {
    if (['win', 'syzygy-win', 'maybe-win'].includes(category)) return 'win';
    if (['loss', 'syzygy-loss', 'maybe-loss'].includes(category)) return 'loss';
    if (['draw', 'cursed-win', 'blessed-loss'].includes(category)) return 'draw';
    return null;
}

/** Whether a position, judged from the opponent's side (the player has just moved), still meets the goal. */
export function keepsGoal(goal: EndgameGoal, theirCategory: string): boolean {
    const theirs = outcomeOf(theirCategory);
    return goal === 'draw' ? theirs !== null && theirs !== 'win' : theirs === 'loss';
}

/** The player's moves that keep the goal, best first (the tablebase's order), from the answer before the move. */
export function goodMoves(goal: EndgameGoal, before: TablebaseAnswer): Uci[] {
    return before.moves.filter((m) => keepsGoal(goal, m.category)).map((m) => m.uci);
}

/** The opponent's reply: the tablebase lists the best move first (the longest defence when lost). */
export function bestReply(answer: TablebaseAnswer): Uci | null {
    return answer.moves[0]?.uci ?? null;
}

/** "Mat en 7", "Gain", "Nulle"… for the player to move, from the tablebase's answer. */
export function verdict(answer: TablebaseAnswer): string {
    const outcome = outcomeOf(answer.category);
    if (outcome === 'win') return answer.dtm ? `Mat en ${Math.ceil(Math.abs(answer.dtm) / 2)}` : 'Gain';
    if (outcome === 'loss') return 'Perdu';
    if (outcome === 'draw') return 'Nulle';
    return '';
}

/** Why a move spoiled the goal, in Michel's words. */
export function spoiledBecause(goal: EndgameGoal, theirCategory: string, stalemate: boolean): string {
    if (goal === 'draw') return 'Ce coup perd : avec une défense parfaite, c’était nul. Reprends-le.';
    if (stalemate) return 'Pat ! Le roi adverse n’a plus de coup sans être en échec : c’est nul. Reprends ce coup.';
    if (theirCategory === 'blessed-loss') return 'Trop lent : la règle des cinquante coups sauverait l’adversaire. Reprends ce coup.';
    return outcomeOf(theirCategory) === 'win'
        ? 'Ce coup perd ! Reprends-le.'
        : 'Ce coup laisse filer le gain : avec une défense parfaite, c’est nul. Reprends-le.';
}

/** The position, as these rules need it: whose pieces are left, and how the last move went. */
export interface EndgamePosition {
    /** The opponent's pieces left on the board, king included. */
    theirPieces: number;
    checkmate: boolean;
    /** Stalemate, insufficient material, threefold repetition or fifty moves: drawn whatever comes next. */
    deadDraw: boolean;
    /** The player's last move was a promotion. */
    promoted: boolean;
}

/**
 * Whether the goal is reached, the move that got there having kept it (keepsGoal). A draw is held when it
 * can no longer be lost, or after the number of moves the endgame asks for.
 */
export function goalReached(goal: EndgameGoal, position: EndgamePosition, playerMoves: number, movesToHold: number): boolean {
    switch (goal) {
        case 'mate':
            return position.checkmate;
        case 'promote':
            return position.promoted;
        case 'capture':
            return position.theirPieces === 1;
        case 'draw':
            return position.deadDraw || playerMoves >= movesToHold;
    }
}

