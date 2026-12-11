import { Controller } from '@hotwired/stimulus';
import { BoardView } from '../chess/ui/BoardView.ts';
import { OpeningTrainer } from '../chess/domain/OpeningTrainer.ts';
import { renderMoveList } from '../chess/ui/MoveList.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { frenchSan } from '../chess/ui/MoveList.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';
import type { Color, Uci } from '../chess/domain/types.ts';

/**
 * Learning an opening: first the line is shown, then the player plays their side's moves until they
 * know it by heart (a run without a mistake).
 */
export default class extends Controller<HTMLElement> {
    static targets = ['board', 'moves', 'title', 'text', 'progress', 'start', 'restart', 'hint'];
    static values = { line: Array, color: String, doneUrl: String };

    declare readonly boardTarget: HTMLElement;
    declare readonly movesTarget: HTMLElement;
    declare readonly titleTarget: HTMLElement;
    declare readonly textTarget: HTMLElement;
    declare readonly progressTarget: HTMLElement;
    declare readonly startTarget: HTMLButtonElement;
    declare readonly restartTarget: HTMLButtonElement;
    declare readonly hintTarget: HTMLButtonElement;
    declare readonly lineValue: string[];
    declare readonly colorValue: Color;
    declare readonly doneUrlValue: string;

    private board: BoardView | null = null;
    private trainer: OpeningTrainer | null = null;

    connect(): void {
        this.demo();
    }

    disconnect(): void {
        this.board?.destroy();
    }

    /** The whole line played on its own, slowly. */
    async demo(): Promise<void> {
        this.reset('none');
        this.titleTarget.textContent = 'Regarde la ligne';
        this.textTarget.textContent = 'Les coups défilent : repère les idées, puis ce sera à toi.';
        const trainer = new OpeningTrainer(this.lineValue, this.colorValue);
        const board = this.board!;
        for (const san of this.lineValue) {
            await new Promise((resolve) => setTimeout(resolve, 650));
            if (this.board !== board) return;
            const move = board.play(trainer.chess.move(san).lan);
            feedback().play(moveCue(move));
            this.renderMoves(trainer.chess.history());
        }
        this.startTarget.hidden = false;
    }

    /** The player's turn to play the line. */
    practise(): void {
        this.reset(this.colorValue);
        this.trainer = new OpeningTrainer(this.lineValue, this.colorValue);
        for (const uci of this.trainer.advance()) this.board!.play(uci);
        this.titleTarget.textContent = 'À toi';
        this.textTarget.textContent = `Joue les coups des ${this.colorValue === 'white' ? 'Blancs' : 'Noirs'}.`;
        this.hintTarget.hidden = false;
        this.update();
    }

    hint(): void {
        const expected = this.trainer?.expected();
        if (expected && this.board) this.board.setShapes([this.board.arrow(expected, 'paleBlue')]);
        if (this.trainer) this.trainer.mistakes++;
    }

    private async onMove(uci: Uci): Promise<void> {
        const trainer = this.trainer;
        const board = this.board;
        if (!trainer || !board) return;
        board.setShapes([]);
        const verdict = trainer.tryMove(uci);
        if (verdict.kind === 'wrong') {
            feedback().play('error');
            this.textTarget.textContent = `Pas dans la ligne. On joue ${frenchSan(verdict.expectedSan)} ici.`;
            await board.bounce(uci).catch(() => undefined);
            board.setPosition(trainer.chess.fen(), trainer.chess.history({ verbose: true }).at(-1)?.lan ?? null);
            board.setMovable(this.colorValue);
            board.setShapes([board.arrow(trainer.expected()!, 'paleBlue')]);
            return;
        }
        const last = board.chess.history({ verbose: true }).at(-1);
        if (last) feedback().play(moveCue(last));
        if (verdict.reply) {
            board.setMovable('none');
            await new Promise((resolve) => setTimeout(resolve, 400));
            feedback().play(moveCue(board.play(verdict.reply)));
            board.setMovable(this.colorValue);
        }
        this.update();
        if (verdict.done) await this.finished(trainer);
    }

    private async finished(trainer: OpeningTrainer): Promise<void> {
        this.board?.setMovable('none');
        this.hintTarget.hidden = true;
        this.restartTarget.hidden = false;
        if (trainer.mistakes > 0) {
            feedback().play('notify');
            this.titleTarget.textContent = 'Presque !';
            this.textTarget.textContent = `${trainer.mistakes} erreur${trainer.mistakes > 1 ? 's' : ''}. Rejoue la ligne sans faute pour la valider.`;
            return;
        }
        feedback().play('success');
        this.titleTarget.textContent = 'Ligne apprise !';
        this.textTarget.textContent = 'Sans une erreur. Elle rejoint ton répertoire.';
        const answer = await postJson<{ reward: Reward | null }>(this.doneUrlValue, {}).catch(() => null);
        celebrate(answer?.reward);
    }

    private reset(movable: Color | 'none'): void {
        this.board?.destroy();
        this.board = new BoardView(this.boardTarget, {
            fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            orientation: this.colorValue,
            movable,
            settings: playerSettings(),
            onMove: (uci) => void this.onMove(uci),
        });
        this.startTarget.hidden = true;
        this.restartTarget.hidden = true;
        this.hintTarget.hidden = true;
        this.renderMoves([]);
    }

    private update(): void {
        if (!this.trainer) return;
        const { played, total } = this.trainer.progress;
        this.progressTarget.style.width = `${(played / total) * 100}%`;
        this.renderMoves(this.trainer.chess.history());
    }

    private renderMoves(sans: string[]): void {
        renderMoveList(this.movesTarget, sans.map((san) => ({ san })), sans.length, () => undefined);
    }
}
