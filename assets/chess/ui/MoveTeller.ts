import type { Chess, Move } from 'chess.js';
import { places, type Scene } from '../domain/Arrival.ts';
import type { Uci } from '../domain/types.ts';
import { onceShown } from './shown.ts';

/** What is asked of a board (ui/BoardView.ts). */
interface Board {
    readonly chess: Chess;
    setPosition(fen: string, lastMove?: Uci | null): void;
    play(uci: Uci): Move;
}

/**
 * Tells on its board where a game has got to (domain/Arrival.ts): the position before the last move is laid without a
 * word, then that move is played, once, when the board is before the player's eyes.
 */
export class MoveTeller {
    private waiting: { news: Uci | null; callOff: () => void } | null = null;
    private release: () => void = () => undefined;
    /** Resolved once no move waits any more: played, or given up. */
    settled: Promise<void> = Promise.resolve();

    /** @param onShown the game's position is before the player's eyes, by the move just played when there was one */
    constructor(
        private readonly board: Board,
        private readonly onShown: (move: Move | null) => void,
    ) {}

    /** A move waits to be played. */
    get isWaiting(): boolean {
        return Boolean(this.waiting?.news);
    }

    /**
     * @param beat how long (in ms) the position is looked at before the move is played; null: played at once, even if
     *             the player looks elsewhere
     */
    show({ fen, lastMove, news }: Scene, beat: number | null): void {
        const laid = places(this.board.chess.fen()) === places(fen);
        // Said again while it waits (the stream opened anew): it keeps its turn.
        if (news && laid && this.waiting?.news === news) return;
        this.drop();
        if (this.board.chess.fen() !== fen) this.board.setPosition(fen, lastMove);
        if (news) this.settled = new Promise((resolve) => (this.release = resolve));
        const tell = (): void => {
            this.waiting = null;
            this.onShown(news ? this.board.play(news) : null);
            this.release();
        };
        if (beat === null) {
            tell();
            return;
        }
        // Told at once when nothing holds it back: there is then nothing to call off.
        const waiting = (this.waiting = { news, callOff: (): void => undefined });
        waiting.callOff = onceShown(tell, news ? beat : 0);
    }

    /** What waited is no longer told: the board shows something else, or is left. */
    drop(): void {
        this.waiting?.callOff();
        this.waiting = null;
        this.release();
    }
}
