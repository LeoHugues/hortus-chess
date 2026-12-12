import { BoardView } from './BoardView.ts';
import { PuzzleSession } from '../domain/PuzzleSession.ts';
import { feedback, moveCue, playerSettings } from './page.ts';
import type { Uci } from '../domain/types.ts';

/**
 * A puzzle on a board: the opponent's move is played, then the player's moves are checked and answered.
 * Shared by the puzzle page, the rush and the lessons' exercises.
 */
export interface PuzzleEvents {
    onCorrect?(progress: { found: number; total: number }): void;
    onWrong?(): void;
    onSolved?(clean: boolean): void;
}

export class PuzzleBoard {
    readonly session: PuzzleSession;
    readonly board: BoardView;
    private readonly startedAt = performance.now();

    constructor(element: HTMLElement, fen: string, solution: Uci[], private readonly events: PuzzleEvents, private readonly delay = 500, opponentFirst = true) {
        this.session = new PuzzleSession(fen, solution, opponentFirst);
        this.board = new BoardView(element, {
            fen,
            orientation: this.session.playerColor,
            movable: 'none',
            settings: playerSettings(),
            onMove: (uci) => void this.onMove(uci),
        });
        window.setTimeout(() => {
            const first = this.session.start();
            if (first) feedback().play(moveCue(this.board.play(first)));
            this.board.setMovable(this.session.playerColor);
        }, this.delay);
    }

    get seconds(): number {
        return Math.round((performance.now() - this.startedAt) / 1000);
    }

    /** First a circle on the piece to move, then the arrow of the move. */
    hint(level: 1 | 2): void {
        const move = this.session.hint();
        if (!move) return;
        if (level === 1) {
            this.board.setShapes([]);
            this.board.mark([move.slice(0, 2)]);
        } else {
            this.board.setShapes([this.board.arrow(move, 'paleBlue')]);
        }
    }

    retry(): void {
        this.session.retry();
        this.board.setMovable(this.session.playerColor);
    }

    /** Plays the rest of the solution, one move every 700 ms. */
    async showSolution(): Promise<void> {
        this.board.setMovable('none');
        this.board.setShapes([]);
        this.session.retry();
        let move: Uci | null;
        while ((move = this.session.playExpected())) {
            const played = this.board.play(move);
            feedback().play(moveCue(played));
            await new Promise((resolve) => setTimeout(resolve, 700));
        }
    }

    destroy(): void {
        this.board.destroy();
    }

    private async onMove(uci: Uci): Promise<void> {
        this.board.setShapes([]);
        const verdict = this.session.tryMove(uci);
        if (verdict.kind === 'illegal') {
            this.board.setPosition(this.session.chess.fen());
            return;
        }
        if (verdict.kind === 'wrong') {
            // The sound and the verdict at once (Michel speaks just after), while the piece goes back.
            feedback().play('error');
            this.board.setMovable('none');
            this.events.onWrong?.();
            await this.board.bounce(uci).catch(() => undefined);
            this.board.setPosition(this.session.chess.fen());
            return;
        }
        if (verdict.solved) {
            this.board.setMovable('none');
            feedback().play('success');
            this.events.onSolved?.(this.session.isClean());
            return;
        }
        this.events.onCorrect?.(this.session.progress);
        this.board.setMovable('none');
        await new Promise((resolve) => setTimeout(resolve, 350));
        if (verdict.reply) {
            const reply = this.board.play(verdict.reply);
            feedback().play(moveCue(reply));
        }
        this.board.setMovable(this.session.playerColor);
    }
}
