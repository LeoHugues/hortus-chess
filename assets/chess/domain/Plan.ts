import { Chess } from 'chess.js';
import { parseUci, type Color, type Uci } from './types.ts';

/**
 * The moves planned ahead in a correspondence game, read as a tree of lines: « if he plays this, I answer
 * that, then if he plays… ».
 *
 * What is kept (src/Entity/PlannedMove.php) is only the player's moves, each with the position it answers: the
 * opponent's move between two of them is found again here, by trying each of their legal moves. A position thus
 * has one planned answer, and the tree branches only on the opponent's side.
 */

/** A planned move: at that ply, in that position (the placement of a FEN), or whatever the opponent played. */
export interface PlannedMove {
    ply: number;
    position: string | null;
    uci: Uci;
    label: string;
}

/** The game as it stands: its position, and how many moves led to it. */
export interface GamePoint {
    fen: string;
    ply: number;
}

/** A move as a score sheet writes it: « 12… » + « Cf6 ». */
export interface WrittenMove {
    uci: Uci;
    san: string;
}

/** One of the opponent's moves foreseen, the answer planned for it, and what is foreseen next. */
export interface PlanNode {
    reply: WrittenMove;
    answer: WrittenMove;
    /** Every move from the game's position to the answer. */
    line: Uci[];
    entry: PlannedMove;
    next: PlanNode[];
}

/** A row of the list: moves that follow each other without a choice, set in under the row they branch from. */
export interface PlanRow {
    depth: number;
    steps: PlanNode[];
}

/** More than anyone plans; the server keeps no more (OnlineController::plan). */
export const MAX_PLANNED = 60;

const placementOf = (chess: Chess): string => chess.fen().split(' ')[0]!;
const sideToMove = (chess: Chess): Color => (chess.turn() === 'w' ? 'white' : 'black');

/** « 12.Nf3 », « 12…Nf6 »: the move played from this position. */
function write(chess: Chess, san: string): string {
    return `${chess.moveNumber()}${chess.turn() === 'w' ? '.' : '…'}${san}`;
}

/** The lines planned from the game as it stands, when it is the opponent's turn (empty otherwise). */
export function planTree(point: GamePoint, me: Color, plan: PlannedMove[]): PlanNode[] {
    const chess = new Chess(point.fen);
    if (sideToMove(chess) === me || plan.length === 0) return [];
    const answers = new Map(plan.filter((m) => m.position !== null).map((m) => [`${m.ply} ${m.position}`, m]));
    const grow = (ply: number, line: Uci[]): PlanNode[] => {
        const nodes: PlanNode[] = [];
        if (![...answers.values()].some((m) => m.ply > ply)) return nodes;
        for (const move of chess.moves({ verbose: true })) {
            const reply = { uci: move.lan, san: write(chess, move.san) };
            chess.move(move);
            const entry = answers.get(`${ply + 1} ${placementOf(chess)}`);
            if (entry) {
                const number = write(chess, '');
                const played = tryMove(chess, entry.uci);
                if (played) {
                    const here = [...line, move.lan, entry.uci];
                    nodes.push({ reply, answer: { uci: entry.uci, san: number + played }, line: here, entry, next: grow(ply + 2, here) });
                    chess.undo();
                }
            }
            chess.undo();
        }
        // In the order they were planned.
        return nodes.sort((a, b) => plan.indexOf(a.entry) - plan.indexOf(b.entry));
    };
    return grow(point.ply, []);
}

function tryMove(chess: Chess, uci: Uci): string | null {
    try {
        return chess.move(parseUci(uci)).san;
    } catch {
        return null;
    }
}

/** The moves planned « whatever he plays », for the next turn. */
export function anyway(point: GamePoint, plan: PlannedMove[]): PlannedMove | null {
    return plan.find((m) => m.position === null && m.ply === point.ply + 1) ?? null;
}

/** The tree as rows to read from top to bottom: a line runs on in its row until the opponent has a choice. */
export function planRows(nodes: PlanNode[], depth = 0): PlanRow[] {
    return nodes.flatMap((node) => {
        const steps = [node];
        while (steps.at(-1)!.next.length === 1) steps.push(steps.at(-1)!.next[0]!);
        return [{ depth, steps }, ...planRows(steps.at(-1)!.next, depth + 1)];
    });
}

/** How many lines are planned: the ends of the tree, and the move « whatever he plays ». */
export function countLines(nodes: PlanNode[]): number {
    return nodes.reduce((sum, node) => sum + (node.next.length ? countLines(node.next) : 1), 0);
}

/** How many moves of a line (from the game's position) are planned already. */
export function plannedLength(nodes: PlanNode[], line: Uci[]): number {
    const node = nodes.find((n) => n.reply.uci === line[0] && n.answer.uci === line[1]);
    return node ? 2 + plannedLength(node.next, line.slice(2)) : 0;
}

/**
 * The plan without what can no longer be reached from the game's position: the sequel of an answer that was
 * replaced or removed, the moves for a point of the game that is past.
 */
export function prunePlan(point: GamePoint, me: Color, plan: PlannedMove[]): PlannedMove[] {
    const reached = new Set<PlannedMove>();
    const walk = (nodes: PlanNode[]): void => nodes.forEach((node) => {
        reached.add(node.entry);
        walk(node.next);
    });
    walk(planTree(point, me, plan));
    return plan.filter((m) => reached.has(m) || (m.position === null && m.ply > point.ply));
}

/** The plan without a node, what follows it included. */
export function removeNode(point: GamePoint, me: Color, plan: PlannedMove[], node: PlanNode): PlannedMove[] {
    return prunePlan(point, me, plan.filter((m) => m !== node.entry));
}

/** What a line tried on the study board would plan. */
export interface LinePlan {
    /** The player's own move, to play right away: it is their turn. */
    first: WrittenMove | null;
    /** The answers of the line, each in its position. */
    entries: PlannedMove[];
    /** Those that are not planned yet. */
    added: PlannedMove[];
    /** The first answer that would take another's place: a position has only one. */
    conflict: { reply: string; planned: string; answer: string } | null;
    /** The line stops on a move of the opponent's that waits for its answer. */
    unanswered: boolean;
}

/**
 * Reads a line (both sides' moves from the game's position) as planned moves.
 *
 * @param spell how a move is written for the player (French letters for the pieces)
 */
export function readLine(point: GamePoint, me: Color, line: Uci[], plan: PlannedMove[], spell: (san: string) => string = (san) => san): LinePlan {
    const chess = new Chess(point.fen);
    const result: LinePlan = { first: null, entries: [], added: [], conflict: null, unanswered: false };
    let previous = '';
    line.forEach((uci, i) => {
        const mine = sideToMove(chess) === me;
        const position = placementOf(chess);
        const ply = point.ply + i;
        const before = mine && i > 0 ? plan.find((m) => m.ply === ply && m.position === position) : undefined;
        const number = write(chess, '');
        let planned = '';
        if (before && before.uci !== uci) {
            planned = tryMove(chess, before.uci) ?? '';
            if (planned) chess.undo();
        }
        const san = spell(number + chess.move(parseUci(uci)).san);
        if (mine && i === 0) result.first = { uci, san };
        else if (mine) {
            const entry = { ply, position, uci, label: `si ${previous}, ${san}` };
            result.entries.push(entry);
            if (before?.uci !== uci) result.added.push(entry);
            if (planned) result.conflict ??= { reply: previous, planned: spell(number + planned), answer: san };
        }
        previous = san;
    });
    result.unanswered = line.length > 0 && sideToMove(chess) === me && !chess.isGameOver();
    return result;
}

/** The plan with a line's answers, which take the place of those planned for the same positions. */
export function mergeLine(point: GamePoint, me: Color, plan: PlannedMove[], line: LinePlan): PlannedMove[] {
    const kept = plan.filter((m) => !line.added.some((a) => a.ply === m.ply && a.position === m.position));
    return prunePlan(point, me, [...kept, ...line.added]);
}

/** The move to play now: the one planned for this very position before the one « whatever he plays ». */
export function dueMove(point: GamePoint, plan: PlannedMove[]): PlannedMove | null {
    const position = point.fen.split(' ')[0];
    const now = plan.filter((m) => m.ply === point.ply);
    return now.find((m) => m.position === position) ?? now.find((m) => m.position === null) ?? null;
}
