import { Chess } from 'chess.js';
import { parseUci, type Color, type Uci } from './types.ts';

/**
 * A puzzle being solved, in the Lichess format: the FEN is the position before the opponent's move,
 * the first move of the solution is that move, then the player and the opponent take turns.
 *
 * Any move that mates is accepted, even if it is not the one written down (as on Lichess).
 *
 * A lesson's exercise has no opponent move first (`opponentFirst: false`): the player starts.
 */
export type PuzzleStatus = 'playing' | 'solved' | 'failed';

export type MoveVerdict =
    | { kind: 'correct'; reply: Uci | null; solved: boolean }
    | { kind: 'wrong' }
    | { kind: 'illegal' };

export class PuzzleSession {
    readonly chess: Chess;
    readonly playerColor: Color;
    private index: number; // the next move of the solution to find
    private mistakes = 0;
    private hints = 0;
    status: PuzzleStatus = 'playing';

    constructor(
        readonly fen: string,
        readonly solution: Uci[],
        private readonly opponentFirst = true,
    ) {
        if (solution.length < (opponentFirst ? 2 : 1)) {
            throw new Error('A puzzle needs at least one move to find.');
        }
        this.chess = new Chess(fen);
        const toMove = this.chess.turn() === 'w' ? 'white' : 'black';
        this.playerColor = opponentFirst ? (toMove === 'white' ? 'black' : 'white') : toMove;
        this.index = opponentFirst ? 1 : 0;
    }

    /** Plays the opponent's move that sets the puzzle off (none for a lesson's exercise). */
    start(): Uci | null {
        if (!this.opponentFirst) return null;
        const first = this.solution[0]!;
        this.play(first);
        return first;
    }

    /** The player's move: right (the opponent answers, if the puzzle goes on), wrong, or illegal. */
    tryMove(uci: Uci): MoveVerdict {
        if (this.status !== 'playing') {
            return { kind: 'illegal' };
        }
        const expected = this.solution[this.index];
        const probe = new Chess(this.chess.fen());
        let mates = false;
        try {
            probe.move(parseUci(uci));
            mates = probe.isCheckmate();
        } catch {
            return { kind: 'illegal' };
        }
        if (uci !== expected && !mates) {
            this.mistakes++;
            this.status = 'failed';
            return { kind: 'wrong' };
        }
        this.play(uci);
        this.index++;
        if (mates || this.index >= this.solution.length) {
            this.status = 'solved';
            return { kind: 'correct', reply: null, solved: true };
        }
        const reply = this.solution[this.index]!;
        this.play(reply);
        this.index++;
        return { kind: 'correct', reply, solved: false };
    }

    /** After a wrong move, the player may go on (the puzzle no longer counts as solved cleanly). */
    retry(): void {
        if (this.status === 'failed') {
            this.status = 'playing';
        }
    }

    /** The move to find, for the hint (its piece is shown) or the solution. */
    expected(): Uci | null {
        return this.status === 'playing' || this.status === 'failed' ? (this.solution[this.index] ?? null) : null;
    }

    hint(): Uci | null {
        this.hints++;
        return this.expected();
    }

    /** The rest of the solution from where the player is, played on its own. */
    remaining(): Uci[] {
        return this.solution.slice(this.index);
    }

    /** Plays one move of the solution, for "Voir la solution". */
    playExpected(): Uci | null {
        const move = this.solution[this.index];
        if (!move) return null;
        this.play(move);
        this.index++;
        if (this.index >= this.solution.length) {
            this.status = this.mistakes > 0 || this.hints > 0 ? 'failed' : 'solved';
        }
        return move;
    }

    /** Solved without a mistake nor a hint: what moves the rating up. */
    isClean(): boolean {
        return this.status === 'solved' && this.mistakes === 0 && this.hints === 0;
    }

    wasHelped(): boolean {
        return this.mistakes > 0 || this.hints > 0;
    }

    get progress(): { found: number; total: number } {
        const offset = this.opponentFirst ? 1 : 0;
        return { found: Math.floor((this.index - offset + 1) / 2), total: Math.ceil((this.solution.length - offset) / 2) };
    }

    private play(uci: Uci): void {
        this.chess.move(parseUci(uci));
    }
}
