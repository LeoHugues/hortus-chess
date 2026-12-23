import { Chess } from 'chess.js';
import { toUci, type Color, type Uci } from './types.ts';

/**
 * Learning an opening line: the player plays their side's moves, the trainer answers with the other
 * side's. A wrong move is taken back and counted; the line is learnt once played without one. Another good move
 * (`others`: by the rank of the move it replaces, its SAN and what it is) is taken back too, but is no mistake.
 */
export type TrainerVerdict =
    | { kind: 'correct'; reply: Uci | null; done: boolean }
    | { kind: 'other'; expectedSan: string; san: string; what: string }
    | { kind: 'wrong'; expectedSan: string };

export type OtherMoves = Record<string, Record<string, string>>;

export class OpeningTrainer {
    readonly chess = new Chess();
    private index = 0;
    mistakes = 0;

    constructor(
        readonly line: string[], // SAN
        readonly color: Color,
        private readonly others: OtherMoves = {},
    ) {}

    /** Plays the trainer's moves until it is the player's turn (the first move when learning Black). */
    advance(): Uci[] {
        const played: Uci[] = [];
        while (this.index < this.line.length && !this.isPlayerTurn()) {
            played.push(this.playSan(this.line[this.index]!));
            this.index++;
        }
        return played;
    }

    tryMove(uci: Uci): TrainerVerdict {
        const expectedSan = this.line[this.index];
        if (expectedSan === undefined) {
            return { kind: 'correct', reply: null, done: true };
        }
        const expected = new Chess(this.chess.fen()).move(expectedSan);
        if (toUci(expected) !== uci) {
            for (const [san, what] of Object.entries(this.others[this.index] ?? {})) {
                if (toUci(new Chess(this.chess.fen()).move(san)) === uci) return { kind: 'other', expectedSan, san, what };
            }
            this.mistakes++;
            return { kind: 'wrong', expectedSan };
        }
        this.playSan(expectedSan);
        this.index++;
        const replies = this.advance();
        return { kind: 'correct', reply: replies[0] ?? null, done: this.isDone() };
    }

    /** The move to play now, for the hint. */
    expected(): Uci | null {
        const san = this.line[this.index];
        return san === undefined ? null : toUci(new Chess(this.chess.fen()).move(san));
    }

    isDone(): boolean {
        return this.index >= this.line.length;
    }

    /** The rank of the move to play now, in the line. */
    get at(): number {
        return this.index;
    }

    get progress(): { played: number; total: number } {
        return { played: this.index, total: this.line.length };
    }

    private isPlayerTurn(): boolean {
        return (this.chess.turn() === 'w') === (this.color === 'white');
    }

    private playSan(san: string): Uci {
        return toUci(this.chess.move(san));
    }
}
