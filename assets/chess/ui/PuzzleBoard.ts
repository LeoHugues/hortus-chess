import { Chess } from 'chess.js';
import { BoardView } from './BoardView.ts';
import { PuzzleSession } from '../domain/PuzzleSession.ts';
import { feedback, moveCue, playerSettings } from './page.ts';
import { parseUci, type Color, type Uci } from '../domain/types.ts';

/**
 * A puzzle on a board: the opponent's move is played, then the player's moves are checked and answered.
 * Shared by the puzzle page, the rush and the lessons' exercises.
 *
 * The moves played stay in memory: view() shows a past position (the board does not move then), and the
 * puzzle as it stands comes back with its last one. A thought often starts by looking at the opponent's
 * move again.
 */
export interface PuzzleEvents {
    onCorrect?(progress: { found: number; total: number }): void;
    /** The wrong move, and the position it was played in. */
    onWrong?(uci: Uci, fen: string): void;
    onSolved?(clean: boolean): void;
    /** A move played, or another position shown: what tells the moves (the list, the arrows) follows. */
    onView?(): void;
}

export interface PuzzleBoardOptions {
    /** The wait before the opponent's first move, in ms. */
    delay?: number;
    /** The player starts (a lesson's exercise): no opponent move first. */
    opponentFirst?: boolean;
    /**
     * A wrong move is briefly shown then taken back (the rush, which goes on at once). Otherwise it stays on
     * the board, ringed in red, until the page calls retry(): the player sees what they played.
     */
    bounceWrong?: boolean;
    /** The puzzle as the player left it (back from the explorer): its moves replayed at once, no waiting. */
    replay?: PuzzleReplay;
}

/** Where a puzzle was left: the moves played, the wrong one on the board, the ply shown, whether one may move. */
export interface PuzzleReplay {
    line: Uci[];
    wrong: Uci | null;
    shown: number;
    movable: boolean;
}

export class PuzzleBoard {
    readonly session: PuzzleSession;
    readonly board: BoardView;
    private readonly startedAt = performance.now();

    private readonly bounceWrong: boolean;
    /** A past position shown (its ply), or null: the puzzle as it stands. */
    private viewed: number | null = null;
    /** The wrong move left on the board until retry(). */
    private wrong: Uci | null = null;
    /** Who may move once the puzzle as it stands is shown. */
    private liveMovable: Color | 'none' = 'none';

    constructor(element: HTMLElement, fen: string, solution: Uci[], private readonly events: PuzzleEvents, options: PuzzleBoardOptions = {}) {
        const { delay = 500, opponentFirst = true, bounceWrong = false, replay } = options;
        this.bounceWrong = bounceWrong;
        this.session = new PuzzleSession(fen, solution, opponentFirst);
        this.board = new BoardView(element, {
            fen,
            orientation: this.session.playerColor,
            movable: 'none',
            settings: playerSettings(),
            onMove: (uci) => void this.onMove(uci),
        });
        if (replay) {
            this.replay(replay);
            return;
        }
        window.setTimeout(() => {
            const first = this.session.start();
            if (first) this.playLive(first);
            this.setLiveMovable(this.session.playerColor);
        }, delay);
    }

    private replay({ line, wrong, shown, movable }: PuzzleReplay): void {
        this.session.start();
        // The player's moves are checked again (each answer comes with it); the solution shown is played on.
        for (let guard = 0; this.session.chess.history().length < line.length && guard < 200; guard++) {
            const next = line[this.session.chess.history().length]!;
            const turn = this.session.chess.turn() === 'w' ? 'white' : 'black';
            if (this.session.status === 'playing' && turn === this.session.playerColor) {
                if (this.session.tryMove(next).kind !== 'correct') break;
            } else {
                this.session.retry();
                if (this.session.playExpected() !== next) break;
            }
        }
        if (wrong && this.session.tryMove(wrong).kind === 'wrong') this.wrong = wrong;
        this.liveMovable = movable && this.session.status === 'playing' ? this.session.playerColor : 'none';
        this.viewed = shown < this.line.length ? shown : null;
        if (this.viewed === null) this.showLive();
        else this.showPast(this.viewed);
    }

    get seconds(): number {
        return Math.round((performance.now() - this.startedAt) / 1000);
    }

    /** The moves played from the puzzle's position (the wrong one last, while it is on the board). */
    get line(): Uci[] {
        const played = this.session.chess.history({ verbose: true }).map((move) => move.lan);
        return this.wrong ? [...played, this.wrong] : played;
    }

    /** The ply shown: the last one when the puzzle as it stands is on the board. */
    get shown(): number {
        return this.viewed ?? this.line.length;
    }

    get wrongMove(): Uci | null {
        return this.wrong;
    }

    /** A position of the moves played (0: the puzzle's own, before the opponent's move). */
    view(ply: number): void {
        const total = this.line.length;
        const target = Math.max(0, Math.min(total, ply));
        if (target === this.shown) return;
        feedback().play('select');
        if (target === total) {
            this.viewed = null;
            this.showLive();
        } else {
            this.viewed = target;
            this.showPast(target);
        }
        this.events.onView?.();
    }

    private showPast(ply: number): void {
        const line = this.line;
        const chess = new Chess(this.session.fen);
        line.slice(0, ply).forEach((move) => chess.move(parseUci(move)));
        this.board.setMovable('none');
        this.board.setShapes([]);
        this.board.setPosition(chess.fen(), line[ply - 1] ?? null);
    }

    back(): void {
        this.view(this.shown - 1);
    }

    forward(): void {
        this.view(this.shown + 1);
    }

    /** A hint, on the puzzle as it stands: the squares it is about, ringed. */
    hint(marks: readonly string[]): void {
        if (!this.session.hint()) return;
        this.goLive();
        this.board.setShapes([]);
        this.board.mark(marks);
    }

    /** The last hint: the move itself, as an arrow. */
    pointOut(): void {
        const move = this.session.hint();
        if (!move) return;
        this.goLive();
        this.board.setShapes([this.board.arrow(move, 'hint')]);
    }

    /** How many moves have been played, the opponent's first one included; without the wrong one still on the board. */
    get played(): number {
        return this.session.chess.history().length;
    }

    /** After a wrong move: the pieces back where they were, and the player's turn again. */
    retry(): void {
        this.session.retry();
        this.wrong = null;
        this.viewed = null;
        this.liveMovable = this.session.playerColor;
        this.showLive();
        this.events.onView?.();
    }

    /** Plays the rest of the solution, one move every 700 ms. */
    async showSolution(): Promise<void> {
        this.liveMovable = 'none';
        this.session.retry();
        // A wrong move left on the board is taken back first.
        const hadWrong = this.wrong !== null;
        this.wrong = null;
        this.viewed = null;
        this.showLive();
        this.events.onView?.();
        if (hadWrong) await new Promise((resolve) => setTimeout(resolve, 400));
        let move: Uci | null;
        while ((move = this.session.playExpected())) {
            this.playLive(move);
            await new Promise((resolve) => setTimeout(resolve, 700));
        }
    }

    destroy(): void {
        this.board.destroy();
    }

    private lastMove(): Uci | null {
        return this.session.chess.history({ verbose: true }).at(-1)?.lan ?? null;
    }

    private goLive(): void {
        if (this.viewed === null) return;
        this.viewed = null;
        this.showLive();
        this.events.onView?.();
    }

    /** The puzzle as it stands: the wrong move in red if it is still there. */
    private showLive(): void {
        const chess = new Chess(this.session.chess.fen());
        if (this.wrong) chess.move(parseUci(this.wrong));
        this.board.setPosition(chess.fen(), this.wrong ?? this.lastMove());
        this.board.setShapes([]);
        if (this.wrong) this.board.markWrong(this.wrong);
        this.board.setMovable(this.liveMovable);
    }

    private setLiveMovable(color: Color | 'none'): void {
        this.liveMovable = color;
        if (this.viewed === null) this.board.setMovable(color);
    }

    /** A move of the puzzle (the opponent's, the solution's): played on the board if it shows the puzzle as it stands. */
    private playLive(move: Uci): void {
        if (this.viewed === null) feedback().play(moveCue(this.board.play(move)));
        this.events.onView?.();
    }

    private async onMove(uci: Uci): Promise<void> {
        this.board.setShapes([]);
        const verdict = this.session.tryMove(uci);
        if (verdict.kind === 'illegal') {
            this.board.setPosition(this.session.chess.fen(), this.lastMove());
            return;
        }
        if (verdict.kind === 'wrong') {
            // The sound and the verdict at once (Michel speaks just after), while the piece goes back.
            feedback().play('error');
            this.setLiveMovable('none');
            if (!this.bounceWrong) {
                // The wrong move stays, in red, until « Réessayer » (retry()).
                this.wrong = uci;
                this.board.markWrong(uci);
            }
            this.events.onWrong?.(uci, this.session.chess.fen());
            if (this.bounceWrong) {
                await this.board.bounce(uci).catch(() => undefined);
                this.board.setPosition(this.session.chess.fen());
            } else {
                this.events.onView?.();
            }
            return;
        }
        this.events.onView?.();
        if (verdict.solved) {
            this.setLiveMovable('none');
            feedback().play('success');
            this.events.onSolved?.(this.session.isClean());
            return;
        }
        this.events.onCorrect?.(this.session.progress);
        this.setLiveMovable('none');
        await new Promise((resolve) => setTimeout(resolve, 350));
        if (verdict.reply) this.playLive(verdict.reply);
        this.setLiveMovable(this.session.playerColor);
    }
}
