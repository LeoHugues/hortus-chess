import type { Move } from 'chess.js';
import { play } from '../board/Legal.ts';
import { Position, type Role, type Side } from '../board/Position.ts';
import type { Phase } from '../GameReport.ts';
import type { MoveClass } from '../Review.ts';
import type { Square, Uci } from '../types.ts';
import { winPercent } from '../WinningChances.ts';
import type { PlyEvidence, ProbeLine } from './Evidence.ts';

/**
 * What the coach has under his eyes when he reads a move: the moves around it, the pieces, the lines. Shared by the
 * reasoning (Reasoning.ts) and the reading of the mistakes (Mistake.ts).
 */

/** A piece in an idea: where it stands, what it is, whose it is. */
export interface Actor {
    square: Square;
    role: Role;
    side: Side;
}

export interface IdeaLine {
    /** The position the moves start from. */
    fen: string;
    moves: Uci[];
    /** The same moves in SAN (English letters: Words.ts writes them the French way). */
    sans: string[];
}

export interface PlyInput {
    /** The position before the move. */
    fen: string;
    uci: Uci;
    class: MoveClass | null;
    evidence?: PlyEvidence | undefined;
    phase: Phase;
}

export interface Context {
    ply: PlyInput;
    /** The opponent's move just before, if any: the scene a tactic is set in, the threat it made. */
    previous?: PlyInput | null;
    /** The move before that one (the scene of the opponent's move). */
    earlier?: PlyInput | null;
    /** The position before the first of the captures that `previous` ends on one square, when `earlier` is not the first. */
    exchange?: string | undefined;
    /** The answer played, if any: whether a mistake was punished. */
    next?: Uci | null;
}

export const sideOfFen = (fen: string): Side => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

/** The winning chances of a side in a line's evaluation, in points of 100. */
export const winFor = (line: Pick<ProbeLine, 'cp' | 'mate'>, side: Side): number => (side === 'w' ? winPercent(line) : 100 - winPercent(line));

export function actor(position: Position, square: Square): Actor | null {
    const piece = position.at(square);
    return piece ? { square, role: piece.role, side: piece.side } : null;
}

export { play };

/** The moves of a line, up to the first that does not fit. */
export function playAll(fen: string, moves: readonly Uci[]): Move[] {
    const out: Move[] = [];
    for (const uci of moves) {
        const next = play(out.at(-1)?.after ?? fen, uci);
        if (!next) break;
        out.push(next);
    }
    return out;
}

/** The move the opponent has just played. */
export const lastMove = ({ previous }: Context): Move | null => (previous ? play(previous.fen, previous.uci) : null);

/** The moves of a line in SAN, up to the first that does not fit. */
export const sansOf = (fen: string, moves: readonly Uci[]): string[] => playAll(fen, moves).map(({ san }) => san);

export function ideaLine(fen: string, moves: readonly Uci[], plies = 4): IdeaLine {
    const kept = moves.slice(0, plies);
    return { fen, moves: kept, sans: sansOf(fen, kept) };
}
