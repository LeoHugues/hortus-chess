import type { MoveClass } from '../Review.ts';
import type { Uci } from '../types.ts';
import type { ProbeLine } from './Evidence.ts';
import { playNodes } from './Line.ts';
import { type LineOutcome, readLine } from './LineReading.ts';
import { type Blow, type Mistake, takesBack } from './Mistake.ts';
import type { Idea } from './Reasoning.ts';
import { type PlyInput, sideOfFen } from './Scene.ts';
import { WORTH } from './Toll.ts';

/**
 * What « Meilleur » and « Expliquer » play out on the board: the line Michel has just told in the bubble, kept with the
 * review, and not the one of another search. It stops once the piece is won, so that both announce the same thing.
 */
export type LineKind = 'best' | 'explain' | 'chance';

export interface Demonstration {
    /** `chance`: « Expliquer » shows what could have been played, not what the opponent answers. */
    kind: LineKind;
    /** How many moves of the game are played before it starts. */
    from: number;
    moves: Uci[];
    /** What comes after them, not shown, until nothing is taken any more: what the line wins is counted there. */
    beyond?: Uci[];
    /** What it leads to, when it is worth saying. */
    outcome: LineOutcome | null;
    /** The better move, or the answer to a mistake, as the bubble has just told it, when the line starts with it. */
    better?: Idea;
}

/** A line with nothing to win is shown up to here. */
const LENGTH = 8;
/** An edge that cannot be put in a sentence is still announced from these winning chances. */
const EDGE = 60;
const ERRORS: readonly MoveClass[] = ['inaccuracy', 'mistake', 'miss', 'blunder'];

/**
 * @param index the move commented (from 0)
 * @param kind `best`: the move to play, the reader's (after a mistake of the opponent, the answer to it); `explain`: why
 *   the move is a mistake, the answer it allows or the chance it misses
 * @param mine whether the reader played it
 * @param mistake what Michel has read in it (Mistake.ts)
 */
export function demonstrate(plies: readonly PlyInput[], index: number, kind: 'best' | 'explain', mine: boolean, mistake: Mistake | null): Demonstration | null {
    const ply = plies[index];
    const evidence = ply?.evidence;
    const played = ply ? playNodes(ply.fen, [ply.uci])[0] : undefined;
    if (!ply || !evidence || !played) return null;
    const { best, reply } = evidence;
    const error = ply.class !== null && ERRORS.includes(ply.class);
    if (kind === 'explain' && !error) return null;
    const blow = mistake?.blow ?? null;
    const instead = kind === 'explain' ? mistake?.cause === 'chance' : (!error || mine) && !!best?.moves.length && best.moves[0] !== ply.uci;
    const previous = plies[index - 1];
    if (instead) return best ? shown(kind === 'explain' ? 'chance' : kind, ply.fen, best, index, previous?.fen ?? ply.fen, blow) : null;
    // « If he takes back… »: the line of the bubble is the one with the obvious recapture.
    const branch = kind === 'explain' && blow?.branch ? evidence.recaptures?.find((r) => r.of === 'reply')?.line : undefined;
    // A piece put there to be taken is taken, even if the engine has better still.
    const plain = kind === 'explain' && blow && !blow.branch && blow.line.moves[0] !== reply?.moves[0] ? { moves: blow.line.moves, cp: null, mate: null } : undefined;
    const line = branch ?? plain ?? reply;
    // A move that takes back wins nothing by it: the count starts before the capture it answers.
    const baseline = previous && takesBack(played, previous) ? previous.fen : ply.fen;
    return line ? shown(kind, played.move.after, line, index + 1, baseline, blow) : null;
}

function shown(kind: LineKind, fen: string, line: ProbeLine, from: number, baseline: string, blow: Blow | null): Demonstration | null {
    if (!line.moves.length) return null;
    // The blow of the bubble, if it is this line that strikes it.
    const told = blow && blow.line.fen === fen && blow.line.moves.every((move, i) => line.moves[i] === move) ? blow : null;
    if (told?.motif === 'mate' && !told.next) {
        const moves = line.moves.slice(0, told.at + 1);
        return { kind, from, moves, outcome: readLine(fen, moves, line, baseline) };
    }
    if (told?.ends !== undefined) {
        const moves = [...line.moves.slice(0, told.ends + 1), ...(told.back ? [told.back] : [])];
        return { kind, from, moves, beyond: settling(fen, line.moves, moves), outcome: told.toll ? gainOf(told, moves.length) : null };
    }
    const moves = line.moves.slice(0, LENGTH);
    return { kind, from, moves, beyond: settling(fen, line.moves, moves), outcome: worthSaying(readLine(fen, moves, line, baseline), fen) };
}

/** The moves of the line after those shown, up to the first that takes nothing. */
function settling(fen: string, line: readonly Uci[], shown: readonly Uci[]): Uci[] {
    if (shown.some((move, i) => line[i] !== move)) return [];
    const nodes = playNodes(fen, line);
    let end = shown.length;
    while (nodes[end]?.move.captured) end++;
    return line.slice(shown.length, end + 1);
}

/** The gain the bubble announces. */
function gainOf(blow: Blow, plies: number): LineOutcome {
    const { lost, won } = blow.toll!;
    const gain = [...lost.map((r) => WORTH[r]), ...won.map((r) => -WORTH[r])].reduce((a, b) => a + b, 0);
    const exchange = lost.length === 1 && lost[0] === 'r' && won.length === 1 && (won[0] === 'n' || won[0] === 'b');
    return { side: blow.by, nature: 'tactic', mate: false, gain, toll: { lost: won, won: lost }, exchange, facts: [], chances: null, plies };
}

/** What a line leads to, when it works for the side that starts it. */
export function worthSaying(outcome: LineOutcome | null, fen: string): LineOutcome | null {
    if (!outcome || outcome.side !== sideOfFen(fen)) return null;
    return outcome.nature !== 'unclear' || (outcome.chances ?? 0) >= EDGE ? outcome : null;
}
