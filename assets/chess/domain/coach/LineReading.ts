import { Chess } from 'chess.js';
import { type Concept, conceptTerms } from '../board/Concepts.ts';
import { fileOf, other, Position, type Role, type Side } from '../board/Position.ts';
import { FILE_NAMES, structure } from '../board/Structure.ts';
import type { Square, Uci } from '../types.ts';
import { winPercent } from '../WinningChances.ts';
import { evenOut, type Toll } from './Toll.ts';

/**
 * What a line leads to, read at its end: a mate, material, or an edge of position, and then which one.
 * The engine's advantage often shows only a few moves later (« Meilleur », « Expliquer », the move that
 * was missed): Michel reads to the end before he speaks, and says so when it cannot be put in a sentence.
 *
 * The edge of position is told with concrete facts first (the bishop pair, ruined pawns, a passed pawn, a
 * king without its pawns), then with the terms of Stockfish's classical evaluation that grew the most for
 * the side ahead (board/Concepts.ts), the way concept-guided commentary does it.
 */
export type Fact =
    | { kind: 'bishopPair' }
    | { kind: 'pawns'; files: string[]; detail: 'doubled' | 'isolated' }
    | { kind: 'passed'; square: Square }
    | { kind: 'shelter' }
    | { kind: 'concept'; concept: Concept; delta: number };

export interface LineOutcome {
    /** The side the line works for. */
    side: Side;
    /** `tactic`: mate or material won; `strategy`: an edge of position; `unclear`: nothing to tell. */
    nature: 'tactic' | 'strategy' | 'unclear';
    mate: boolean;
    /** Material won by `side`, in pawns. */
    gain: number;
    /** The same in pieces, unless a pawn queened on the way. */
    toll: Toll | null;
    /** The material won is the quality: a rook for a bishop or a knight. */
    exchange: boolean;
    /** What the edge of position is made of, the strongest first (at most MAX_FACTS). */
    facts: Fact[];
    /** The engine's verdict at the end of the line, in winning chances for `side` (0–100), if known. */
    chances: number | null;
    plies: number;
}

const MAX_FACTS = 2;
/** A concept counts when it grew this much for the side ahead (in pawns of Stockfish's scale). */
const CONCEPT_MIN = 0.3;
/** The concepts that tell an edge of position (material is counted apart; imbalance is the bishop pair). */
const TOLD: readonly Concept[] = ['king', 'mobility', 'space', 'threats', 'passed', 'pieces', 'pawns'];
/** An edge of position worth the name: the winning chances of the side ahead, at the end of the line. */
const CLEAR_EDGE = 65;

/**
 * @param end the engine's evaluation at the end of the line (White's point of view)
 * @param baseline the position the material is counted from, when the line answers a move just played
 *   (the position before it: taking back what it took wins nothing)
 */
export function readLine(fen: string, moves: readonly Uci[], end: { cp: number | null; mate: number | null } | null = null, baseline: string = fen): LineOutcome | null {
    const chess = new Chess(fen);
    const fens = [fen];
    for (const uci of moves) {
        try {
            chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        } catch {
            break;
        }
        fens.push(chess.fen());
    }
    if (fens.length < 2) return null;
    const first = Position.fromFen(fen);
    const base = Position.fromFen(baseline);
    const last = Position.fromFen(fens.at(-1)!);
    // The side the line works for: the engine's, else the material's, else the side that starts it.
    const white = end ? winPercent(end) : null;
    const mover: Side = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const materialWhite = settled(fens, 'w').materialDiff('w') - base.materialDiff('w');
    const side: Side = white !== null && Math.abs(white - 50) >= 5 ? (white > 50 ? 'w' : 'b') : materialWhite !== 0 ? (materialWhite > 0 ? 'w' : 'b') : mover;
    const settledIn = settled(fens, side);
    const gain = settledIn.materialDiff(side) - base.materialDiff(side);
    const mate = chess.isCheckmate() || (end?.mate !== null && end?.mate !== undefined && (end.mate > 0) === (side === 'w'));
    const chances = white === null ? null : side === 'w' ? white : 100 - white;
    const exchange = gain === 2 && wonTheExchange(base, last, side);

    const facts = gain >= 1 || mate ? [] : positionFacts(first, last, fen, fens.at(-1)!, side);
    const nature = mate || gain >= 1 ? 'tactic' : facts.length && (chances === null || chances >= CLEAR_EDGE) ? 'strategy' : 'unclear';
    return { side, nature, mate, gain: Math.max(0, gain), toll: tollBetween(base, settledIn, side), exchange, facts, chances, plies: fens.length - 1 };
}

/** One rook more against one minor piece less, the rest even: the quality. */
function wonTheExchange(before: Position, after: Position, side: Side): boolean {
    const count = (position: Position, s: Side, roles: string) => position.all(s).filter(([, p]) => roles.includes(p.role)).length;
    const lost = (s: Side, roles: string) => count(before, s, roles) - count(after, s, roles);
    return lost(other(side), 'r') - lost(side, 'r') === 1 && lost(side, 'nb') - lost(other(side), 'nb') === 1;
}

/** The position the material of a side is counted in at the end of a line: the last exchange played out (the worse of the last two). */
function settled(fens: string[], side: Side): Position {
    const last = Position.fromFen(fens.at(-1)!);
    if (fens.length < 3) return last;
    const before = Position.fromFen(fens.at(-2)!);
    return before.materialDiff(side) < last.materialDiff(side) ? before : last;
}

const ROLES: readonly Role[] = ['q', 'r', 'b', 'n', 'p'];

/** What a side gives and gets between two positions; null when a pawn has become something else. */
function tollBetween(before: Position, after: Position, side: Side): Toll | null {
    const count = (position: Position, s: Side, role: Role) => position.all(s).filter(([, p]) => p.role === role).length;
    const gone = (s: Side) => ROLES.map((role) => ({ role, n: count(before, s, role) - count(after, s, role) }));
    const [given, taken] = [gone(side), gone(other(side))];
    if ([...given, ...taken].some(({ n }) => n < 0)) return null;
    const roles = (list: typeof given) => list.flatMap(({ role, n }) => Array.from({ length: n }, () => role));
    return evenOut(roles(given), roles(taken));
}

function positionFacts(first: Position, last: Position, fen: string, lastFen: string, side: Side): Fact[] {
    const facts: Fact[] = [];
    const opponent = other(side);
    const before = structure(first);
    const after = structure(last);
    if (after.bishopPair[side] && !after.bishopPair[opponent] && !(before.bishopPair[side] && !before.bishopPair[opponent])) facts.push({ kind: 'bishopPair' });
    const doubled = after.pawns[opponent].doubled.filter((f) => !before.pawns[opponent].doubled.includes(f));
    if (doubled.length) facts.push({ kind: 'pawns', files: doubled.map((f) => FILE_NAMES[f]!), detail: 'doubled' });
    const isolated = after.pawns[opponent].isolated.filter((s) => !before.pawns[opponent].isolated.includes(s));
    if (!doubled.length && isolated.length) facts.push({ kind: 'pawns', files: [...new Set(isolated.map((s) => FILE_NAMES[fileOf(s)]!))], detail: 'isolated' });
    const passed = after.pawns[side].passed.find((s) => !before.pawns[side].passed.includes(s));
    if (passed) facts.push({ kind: 'passed', square: passed });
    const shelter = (s: typeof before) => s.king[opponent].shield;
    if (after.king[opponent].castled && shelter(before) - shelter(after) >= 2) facts.push({ kind: 'shelter' });

    if (facts.length < MAX_FACTS) {
        const a = conceptTerms(fen);
        const b = conceptTerms(lastFen);
        const sign = side === 'w' ? 1 : -1;
        const grown = TOLD.map((concept) => ({ concept, delta: (b[concept] - a[concept]) * sign }))
            // A passed pawn or ruined pawns already said as facts are not said again as concepts.
            .filter(({ concept, delta }) => delta >= CONCEPT_MIN && !(concept === 'passed' && passed) && !(concept === 'pawns' && (doubled.length || isolated.length)))
            .sort((x, y) => y.delta - x.delta);
        for (const { concept, delta } of grown) facts.push({ kind: 'concept', concept, delta });
    }
    return facts.slice(0, MAX_FACTS);
}
