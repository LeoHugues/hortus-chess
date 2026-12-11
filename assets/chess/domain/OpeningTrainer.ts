import { Chess } from 'chess.js';
import { toUci, type Color, type Uci } from './types.ts';

/**
 * Learning an opening line: the player plays their side's moves, the trainer answers with the other
 * side's. A wrong move is taken back and counted; the line is learnt once played without one.
 */
export type TrainerVerdict = { kind: 'correct'; reply: Uci | null; done: boolean } | { kind: 'wrong'; expectedSan: string };

export class OpeningTrainer {
    readonly chess = new Chess();
    private index = 0;
    mistakes = 0;

    constructor(
        readonly line: string[], // SAN
        readonly color: Color,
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
