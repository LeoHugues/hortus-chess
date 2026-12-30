import { Chess, type Move } from 'chess.js';
import { Position, type Role, type Side } from '../board/Position.ts';
import type { Uci } from '../types.ts';

/**
 * A line of moves read one by one: for each move, the position before and after (domain/board), the
 * move itself (chess.js), how many moves were legal. The tactical tagger (Tagger.ts) and the coach's
 * reasoning (Reasoning.ts) walk it the way lichess-puzzler walks a puzzle: the first move is the one the
 * opponent just played, then the side the line is told for (`pov`) and the opponent take turns.
 */
export interface LineNode {
    move: Move;
    before: Position;
    after: Position;
    /** The moves that were legal before this one. */
    legalBefore: number;
    /** The move mates. */
    mate: boolean;
    /** The piece standing on the arrival square after the move (the promoted piece for a promotion). */
    moved: Role;
    mover: Side;
}

export class TacticalLine {
    constructor(
        /** The side the line is told for: it plays the moves 1, 3, 5… (the move 0 sets the scene). */
        readonly pov: Side,
        readonly nodes: readonly LineNode[],
        /** It ends where it is won, not where the engine stopped looking: its last capture counts. */
        private readonly won = false,
    ) {}

    /**
     * Plays a line from a position, the first move being the opponent's (the one that sets the scene).
     * Stops at the first move that does not fit (an engine line can outlive the position it was made for).
     */
    static play(fen: string, moves: readonly Uci[], won = false): TacticalLine | null {
        const nodes = playNodes(fen, moves);
        if (nodes.length < 2) return null;
        const pov: Side = nodes[0]!.mover === 'w' ? 'b' : 'w';
        return new TacticalLine(pov, nodes, won);
    }

    /**
     * A threat as a line: the move that makes it, then — the opponent passing — what its side would play
     * (from the same position, the other side to move). Told for the side that threatens.
     */
    static afterPass(fen: string, setup: Uci, passedFen: string, moves: readonly Uci[]): TacticalLine | null {
        const first = playNodes(fen, [setup]);
        const rest = playNodes(passedFen, moves);
        if (first.length !== 1 || rest.length === 0) return null;
        return new TacticalLine(first[0]!.mover, [first[0]!, ...rest]);
    }

    /** The material won by `pov` over the line. */
    gain(): number {
        const [start, end] = this.span();
        return end.materialDiff(this.pov) - start.materialDiff(this.pov);
    }

    /** The two positions the material is counted between, the last exchange settled (the worse of the last two moves). */
    span(): [Position, Position] {
        const n = this.nodes.length;
        // Taking back what the opponent just took wins nothing: the count starts before its capture.
        const retakes = this.nodes[0]!.move.captured !== undefined && this.nodes[1]?.move.to === this.nodes[0]!.move.to;
        const end = !this.won && n >= 3 && this.materialAfter(n - 2) < this.materialAfter(n - 1) ? n - 2 : n - 1;
        return [retakes ? this.nodes[0]!.before : this.nodes[0]!.after, this.nodes[end]!.after];
    }

    /** The same line cut after the last move of `pov` (a line told for a side ends on its move). */
    endingOnPov(): TacticalLine | null {
        let end = this.nodes.length;
        while (end > 1 && this.nodes[end - 1]!.mover !== this.pov) end--;
        return end >= 2 ? new TacticalLine(this.pov, this.nodes.slice(0, end), this.won) : null;
    }

    /** The indexes of the moves of `pov` (1, 3, 5…). */
    povIndexes(): number[] {
        const out: number[] = [];
        for (let i = 1; i < this.nodes.length; i += 2) out.push(i);
        return out;
    }

    get last(): LineNode {
        return this.nodes[this.nodes.length - 1]!;
    }

    /** The material of `pov` minus the opponent's, after the i-th move. */
    materialAfter(i: number): number {
        return this.nodes[i]!.after.materialDiff(this.pov);
    }
}

/** Plays moves from a position, one node each, stopping at the first that does not fit. */
export function playNodes(fen: string, moves: readonly Uci[]): LineNode[] {
    const nodes: LineNode[] = [];
    let chess: Chess;
    try {
        chess = new Chess(fen);
    } catch {
        return nodes;
    }
    for (const uci of moves) {
        const legalBefore = chess.moves().length;
        let move: Move;
        try {
            move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        } catch {
            break;
        }
        const after = Position.fromFen(move.after);
        nodes.push({ move, before: Position.fromFen(move.before), after, legalBefore, mate: chess.isCheckmate(), moved: after.at(move.to)!.role, mover: move.color });
    }
    return nodes;
}

export const isCapture = (node: LineNode): boolean => node.move.captured !== undefined;

export const isCastling = (node: LineNode): boolean => node.move.flags.includes('k') || node.move.flags.includes('q');

/** Whether a move is legal in a position (chess.js), for the tagger's « the capture was there ». */
export function isLegal(fen: string, from: string, to: string): boolean {
    return new Chess(fen).moves({ verbose: true }).some((m) => m.from === from && m.to === to);
}
