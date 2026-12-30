import { Chess, type Square as ChessSquare } from 'chess.js';
import { legalMoves, play } from '../board/Legal.ts';
import { VALUE } from '../board/Position.ts';
import { isError, type MoveClass } from '../Review.ts';
import type { Uci } from '../types.ts';
import { winPercent } from '../WinningChances.ts';

/**
 * What the engine is asked, beyond the evaluation of each position, so that Michel can say why: the
 * line after each move, the threat the move makes (what its side would play if it could play again:
 * the « null move » Lichess uses to show a threat), and the line where the opponent takes back the
 * obvious way, for « if he takes back, … ». Kept with the review (App\Review\ReviewRecorder): the
 * explanations are the same each time the game is opened.
 */
export interface ProbeLine {
    moves: Uci[];
    /** The evaluation at the end of the search, from White's point of view. */
    cp: number | null;
    mate: number | null;
    /** The line ends where it is won (the solution of a puzzle): what its last move takes is not taken back. */
    won?: boolean;
}

export type RecaptureOf = 'played' | 'reply' | 'threat' | 'best';

export interface PlyEvidence {
    /** The engine's line from the position before the move (its best move first). */
    best?: ProbeLine;
    /** The engine's line from the position after the move (the opponent's best answer first). */
    reply?: ProbeLine;
    /** What the side that moved threatens: the engine's line if it could play again. */
    threat?: ProbeLine;
    /** The engine's second choice from the position before the move, where it tells something (keepSeconds). */
    second?: ProbeLine;
    /** The same line with the obvious recapture instead of the engine's choice: why it cannot take back. */
    recaptures?: Array<{ of: RecaptureOf; line: ProbeLine }>;
}

/** The engine, as the investigation needs it: a line and its evaluation from the side to move's point of view. */
export type LineSearch = (fen: string, options: { depth: number; movetime: number }) => Promise<{ cp: number | null; mate: number | null; pv: Uci[] } | null>;

/** How long the lines kept are: enough for a tactic, short enough to stay readable. */
export const LINE_PLIES = 10;
/** A threat counts from a pawn and a half won (or a mate). */
export const THREAT_GAIN = 150;
/** Two moves this near each other are as good as each other (points of winning chances); further, the best one was the only one. */
export const AS_GOOD = 4;

const THREAT_SEARCH = { depth: 9, movetime: 400 };
const BRANCH_SEARCH = { depth: 12, movetime: 700 };

/** The same position with the other side to move: the question « what if he could play again? ». */
export function nullMoveFen(fen: string): string | null {
    const parts = fen.split(' ');
    const chess = new Chess(fen);
    if (chess.isCheck() || chess.isGameOver()) return null;
    parts[1] = parts[1] === 'w' ? 'b' : 'w';
    parts[3] = '-';
    const flipped = parts.join(' ');
    try {
        // The side that would move must not be able to take the king.
        const probe = new Chess(flipped);
        return probe.isCheck() ? null : flipped;
    } catch {
        return null;
    }
}

/** The obvious way to take back on a square: with the cheapest piece, the king last. */
export function naturalRecapture(fen: string, square: string): Uci | null {
    const moves = legalMoves(fen).filter((m) => m.to === square && m.captured);
    if (!moves.length) return null;
    const cost = (m: (typeof moves)[number]) => (m.piece === 'k' ? 100 : VALUE[m.piece]);
    const best = moves.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    return best.lan;
}

const whitePov = (fen: string, score: { cp: number | null; mate: number | null }) => {
    const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
    return { cp: score.cp === null ? null : score.cp * sign, mate: score.mate === null ? null : score.mate * sign };
};

/** A score for comparing two evaluations from one side's point of view (a mate counts as a lot). */
export function scoreFor(line: Pick<ProbeLine, 'cp' | 'mate'>, side: 'w' | 'b'): number {
    const sign = side === 'w' ? 1 : -1;
    if (line.mate !== null) return sign * Math.sign(line.mate) * (100000 - Math.abs(line.mate) * 100);
    return sign * (line.cp ?? 0);
}

/** Whether the line begins with a capture the next move does not take back on the same square. */
function leavesRecapture(fen: string, moves: Uci[]): string | null {
    const first = moves[0];
    if (!first) return null;
    const after = play(fen, first)?.after;
    if (!after || !new Chess(fen).get(first.slice(2, 4) as ChessSquare)) return null;
    const square = first.slice(2, 4);
    if (moves[1]?.slice(2, 4) === square) return null;
    return naturalRecapture(after, square) ? after : null;
}

export interface PlyToInvestigate {
    /** The position before the move. */
    fen: string;
    uci: Uci;
    class: MoveClass;
}

/**
 * The evidence of every move of a game.
 * @param lines the engine's best line from each position (one more than the moves: the start, then after each)
 */
export async function investigate(plies: PlyToInvestigate[], lines: Array<ProbeLine | null>, search: LineSearch, onProgress?: (done: number, total: number) => void): Promise<PlyEvidence[]> {
    const evidence: PlyEvidence[] = plies.map((_, i) => ({
        ...(lines[i] ? { best: trim(lines[i]!) } : {}),
        ...(lines[i + 1] ? { reply: trim(lines[i + 1]!) } : {}),
    }));
    let done = 0;
    const total = plies.length;
    // The threats.
    for (const [i, ply] of plies.entries()) {
        const after = play(ply.fen, ply.uci)?.after;
        const flipped = after ? nullMoveFen(after) : null;
        if (flipped) {
            const found = await search(flipped, THREAT_SEARCH);
            if (found && found.pv.length) evidence[i]!.threat = trim({ moves: found.pv, ...whitePov(flipped, found) });
        }
        onProgress?.(++done, total);
    }
    // The recaptures that do not work.
    for (const [i, ply] of plies.entries()) {
        const recaptures = await retakes(ply, evidence[i]!, search);
        if (recaptures.length) evidence[i]!.recaptures = recaptures;
    }
    return evidence;
}

/** The lines where the opponent takes back the obvious way, of a move whose lines are known. */
export async function retakes(ply: PlyToInvestigate, { best, reply, threat }: PlyEvidence, search: LineSearch): Promise<Array<{ of: RecaptureOf; line: ProbeLine }>> {
    const found: Array<{ of: RecaptureOf; line: ProbeLine }> = [];
    const mover = ply.fen.split(' ')[1] as 'w' | 'b';
    const after = play(ply.fen, ply.uci)?.after;
    if (!after) return found;
    const asks: Array<{ of: RecaptureOf; fen: string; moves: Uci[] }> = [];
    const error = isError(ply.class);
    if (!error) asks.push({ of: 'played', fen: ply.fen, moves: [ply.uci, ...(reply?.moves ?? [])] });
    if (error && reply) asks.push({ of: 'reply', fen: after, moves: reply.moves });
    if (error && best) asks.push({ of: 'best', fen: ply.fen, moves: best.moves });
    if (threat && reply && scoreFor(threat, mover) - scoreFor(reply, mover) >= THREAT_GAIN) {
        const flipped = nullMoveFen(after);
        if (flipped) asks.push({ of: 'threat', fen: flipped, moves: threat.moves });
    }
    for (const ask of asks) {
        const afterFirst = leavesRecapture(ask.fen, ask.moves);
        if (!afterFirst) continue;
        const recapture = naturalRecapture(afterFirst, ask.moves[0]!.slice(2, 4))!;
        const afterRecapture = play(afterFirst, recapture)?.after;
        if (!afterRecapture) continue;
        const outcome = (new Chess(afterRecapture).isGameOver() ? null : await search(afterRecapture, BRANCH_SEARCH)) ?? { cp: 0, mate: null, pv: [] };
        found.push({ of: ask.of, line: trim({ moves: [ask.moves[0]!, recapture, ...outcome.pv], ...whitePov(afterRecapture, outcome) }) });
    }
    return found;
}

/**
 * The engine's second choices, kept with the evidence where they tell something: after a mistake, the simpler move nearly as
 * good, and what else would have punished it; of a best move found, that another would have been worse.
 * @param seconds one for each position, like the lines above
 */
export function keepSeconds(plies: readonly PlyToInvestigate[], evidence: ReadonlyArray<PlyEvidence | undefined>, seconds: ReadonlyArray<ProbeLine | null>): Array<PlyEvidence | undefined> {
    return plies.map(({ fen, uci, class: quality }, i) => {
        const own = evidence[i];
        const second = seconds[i];
        if (!second) return own;
        const chances = (line: ProbeLine) => (fen.split(' ')[1] === 'w' ? winPercent(line) : 100 - winPercent(line));
        const only = own?.best?.moves[0] === uci && chances(own.best) - chances(second) >= AS_GOOD;
        return only || isError(quality) || (i > 0 && isError(plies[i - 1]!.class)) ? { ...own, second: trim(second) } : own;
    });
}

function trim(line: ProbeLine): ProbeLine {
    return { moves: line.moves.slice(0, LINE_PLIES), cp: line.cp, mate: line.mate };
}

/** The evidence as kept and sent back by the server: only what has the right shape. */
export function readEvidence(raw: unknown): PlyEvidence | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const source = raw as Record<string, unknown>;
    const line = (value: unknown): ProbeLine | undefined => {
        if (!value || typeof value !== 'object') return undefined;
        const v = value as Record<string, unknown>;
        if (!Array.isArray(v.moves) || !v.moves.every((m) => typeof m === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))) return undefined;
        return { moves: (v.moves as string[]).slice(0, LINE_PLIES), cp: typeof v.cp === 'number' ? v.cp : null, mate: typeof v.mate === 'number' ? v.mate : null };
    };
    const out: PlyEvidence = {};
    for (const key of ['best', 'reply', 'threat', 'second'] as const) {
        const value = line(source[key]);
        if (value) out[key] = value;
    }
    if (Array.isArray(source.recaptures)) {
        const recaptures = source.recaptures.flatMap((r): Array<{ of: RecaptureOf; line: ProbeLine }> => {
            const of = (r as Record<string, unknown>)?.of;
            const value = line((r as Record<string, unknown>)?.line);
            return value && (of === 'played' || of === 'reply' || of === 'threat' || of === 'best') ? [{ of, line: value }] : [];
        });
        if (recaptures.length) out.recaptures = recaptures;
    }
    return Object.keys(out).length ? out : undefined;
}
