import { Chess } from 'chess.js';
import { planTree, readLine, type GamePoint, type PlannedMove, type PlanNode } from './Plan.ts';
import { parseUci, type Color, type Uci } from './types.ts';

/**
 * The moves planned ahead, as the « Coups prévus » screen writes them (plan_editor_controller.ts): lines one under
 * the other, « Ligne 1 », « Ligne 2 »…, each the moves of both sides from the game as it stands.
 *
 * What is kept stays a set of answers, one per position (Plan.ts): lines that start alike share their answers.
 * When it is the player's turn, every line starts with the same move of theirs (`first`), played once they confirm.
 */
export interface PlanDraft {
    /** The player's own move, when it is their turn: shared by every line. */
    first: Uci | null;
    /** Each line's moves, after `first`. */
    lines: Uci[][];
}

/** A move of a line, as the screen shows it. */
export interface DraftMove {
    uci: Uci;
    /** « 13.Fg5 », with the move number. */
    san: string;
    mine: boolean;
}

/** The lines planned already, each from the game's position to its last answer. */
export function linesOfPlan(point: GamePoint, me: Color, plan: PlannedMove[]): Uci[][] {
    const leaves = (nodes: PlanNode[]): Uci[][] => nodes.flatMap((node) => (node.next.length ? leaves(node.next) : [node.line]));
    return leaves(planTree(point, me, plan));
}

/** The position reached by these moves, as the plan knows it: its placement and its ply. */
function reach(point: GamePoint, moves: Uci[]): { key: string; chess: Chess } | null {
    const chess = new Chess(point.fen);
    try {
        moves.forEach((uci) => chess.move(parseUci(uci)));
    } catch {
        return null;
    }
    return { key: `${point.ply + moves.length} ${chess.fen().split(' ')[0]}`, chess };
}

/** The moves a line plays from the game's position. */
function played(draft: PlanDraft, line: Uci[]): Uci[] {
    return draft.first ? [draft.first, ...line] : line;
}

/**
 * The answer another line gives in the position this line has reached (a position has one answer): it is played
 * for the player, or a different one refused.
 *
 * @returns the answer and the line that gives it, or null when no other line answers there
 */
export function answerElsewhere(point: GamePoint, me: Color, draft: PlanDraft, index: number): { uci: Uci; line: number } | null {
    const here = reach(point, played(draft, draft.lines[index] ?? []));
    if (!here || (here.chess.turn() === 'w' ? 'white' : 'black') !== me) return null;
    for (const [other, moves] of draft.lines.entries()) {
        if (other === index) continue;
        const all = played(draft, moves);
        for (let i = 0; i < all.length; i++) {
            if (reach(point, all.slice(0, i))?.key === here.key) return { uci: all[i]!, line: other };
        }
    }
    return null;
}

/** A line's moves written for the screen, the player's own told apart. */
export function writeLine(point: GamePoint, me: Color, moves: Uci[], spell: (san: string) => string = (san) => san): DraftMove[] {
    const chess = new Chess(point.fen);
    return moves.map((uci) => {
        const mine = (chess.turn() === 'w' ? 'white' : 'black') === me;
        const number = `${chess.moveNumber()}${chess.turn() === 'w' ? '.' : '…'}`;
        return { uci, san: spell(number + chess.move(parseUci(uci)).san), mine };
    });
}

/** The answers the lines plan, each once; a line ending on the opponent's move simply waits for its answer. */
export function planOfDraft(point: GamePoint, me: Color, draft: PlanDraft, spell: (san: string) => string = (san) => san): PlannedMove[] {
    const answers = new Map<string, PlannedMove>();
    for (const line of draft.lines) {
        for (const entry of readLine(point, me, played(draft, line), [], spell).entries) {
            const key = `${entry.ply} ${entry.position}`;
            if (!answers.has(key)) answers.set(key, entry);
        }
    }
    return [...answers.values()];
}

/** Whether the draft plans anything: at least one answer, or the player's own move. */
export function draftPlans(point: GamePoint, me: Color, draft: PlanDraft): boolean {
    return draft.first !== null || planOfDraft(point, me, draft).length > 0;
}
