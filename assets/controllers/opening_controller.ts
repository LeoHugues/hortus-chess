import { Controller } from '@hotwired/stimulus';
import { BoardView } from '../chess/ui/BoardView.ts';
import { OpeningTrainer } from '../chess/domain/OpeningTrainer.ts';
import { renderMoveList } from '../chess/ui/MoveList.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { frenchSan } from '../chess/ui/MoveList.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';
import type { Color, Uci } from '../chess/domain/types.ts';
import { Coach, REACTION_DELAY } from '../chess/ui/Coach.ts';
import { boardPill } from '../chess/ui/BoardPill.ts';
import { confetti } from '../chess/ui/Celebration.ts';
import { escapeHtml, type Mood, type Tone } from '../chess/domain/Michel.ts';

/**
 * Learning an opening: first the line is shown, then the player plays their side's moves until they
 * know it by heart (a run without a mistake). Michel tells the story of the line and corrects.
 */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['board', 'frame', 'moves', 'coach', 'progress', 'start', 'restart', 'hint', 'replay'];
    static values = { line: Array, color: String, summary: String, doneUrl: String };

    declare readonly boardTarget: HTMLElement;
    declare readonly movesTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly coachTarget: HTMLElement;
    declare readonly replayTarget: HTMLButtonElement;
    declare readonly summaryValue: string;
    declare readonly progressTarget: HTMLElement;
    declare readonly startTarget: HTMLButtonElement;
    declare readonly restartTarget: HTMLButtonElement;
    declare readonly hintTarget: HTMLButtonElement;
    declare readonly lineValue: string[];
    declare readonly colorValue: Color;
    declare readonly doneUrlValue: string;

    private board: BoardView | null = null;
    private trainer: OpeningTrainer | null = null;
    private coach!: Coach;
    private coachTone: Tone = null;

    connect(): void {
        this.coach = new Coach(this.coachTarget);
        void this.demo();
    }

    disconnect(): void {
        this.board?.destroy();
    }

    /** The whole line played on its own, slowly. */
    async demo(): Promise<void> {
        this.reset('none');
        this.trainer = null;
        this.progressTarget.style.width = '0%';
        this.say('Regarde la ligne', this.summaryValue || 'Les coups défilent : repère les idées, puis ce sera à toi.', 'happy');
        this.startTarget.hidden = false;
        this.startTarget.disabled = true;
        const trainer = new OpeningTrainer(this.lineValue, this.colorValue);
        const board = this.board!;
        for (const san of this.lineValue) {
            await new Promise((resolve) => setTimeout(resolve, 650));
            if (this.board !== board) return;
            const move = board.play(trainer.chess.move(san).lan);
            feedback().play(moveCue(move));
            this.renderMoves(trainer.chess.history());
        }
        this.startTarget.disabled = false;
        this.say('À toi maintenant !', `Tu as vu la ligne. Rejoue les coups des ${this.colorValue === 'white' ? 'Blancs' : 'Noirs'} de mémoire.`, 'cheer');
    }

    /** The player's turn to play the line. */
    practise(): void {
        this.reset(this.colorValue);
        this.trainer = new OpeningTrainer(this.lineValue, this.colorValue);
        for (const uci of this.trainer.advance()) this.board!.play(uci);
        this.say('À toi', `Joue les coups des ${this.colorValue === 'white' ? 'Blancs' : 'Noirs'}. Je te réponds avec l’autre camp.`, 'neutral');
        this.startTarget.hidden = true;
        this.hintTarget.hidden = false;
        this.update();
    }

    hint(): void {
        const expected = this.trainer?.expected();
        if (expected && this.board) this.board.setShapes([this.board.arrow(expected, 'paleBlue')]);
        if (this.trainer) this.trainer.mistakes++;
        this.say('Un coup de pouce', 'Suis la flèche. Mais pour valider la ligne, il faudra la rejouer sans aide !', 'think', true, 'sun');
    }

    private async onMove(uci: Uci): Promise<void> {
        const trainer = this.trainer;
        const board = this.board;
        if (!trainer || !board) return;
        board.setShapes([]);
        const verdict = trainer.tryMove(uci);
        if (verdict.kind === 'wrong') {
            feedback().play('error');
            this.say('Pas dans la ligne', `Ici, on joue <strong>${frenchSan(verdict.expectedSan)}</strong>. Regarde la flèche.`, 'oops', true, 'bad', true);
            await board.bounce(uci).catch(() => undefined);
            board.setPosition(trainer.chess.fen(), trainer.chess.history({ verbose: true }).at(-1)?.lan ?? null);
            board.setMovable(this.colorValue);
            board.setShapes([board.arrow(trainer.expected()!, 'paleBlue')]);
            return;
        }
        const last = board.chess.history({ verbose: true }).at(-1);
        if (last) feedback().play(moveCue(last));
        // Back in the line after a slip, or after a hint: Michel lets it go.
        if (this.coachTone !== null && !verdict.done) this.say('C’est ça', 'On continue la ligne. Je te réponds.', 'happy', true, null, true);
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
            this.say('Presque !', `${trainer.mistakes} erreur${trainer.mistakes > 1 ? 's' : ''}. Rejoue la ligne sans faute pour la valider.`, 'think', true, 'sun', true);
            return;
        }
        feedback().play('success');
        boardPill(this.frameTarget, 'Ligne apprise !', 'good', 1400);
        confetti();
        this.say('Ligne apprise !', 'Sans une erreur, bravo ! Elle rejoint ton répertoire.', 'cheer', true, 'good', true);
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
        this.restartTarget.hidden = true;
        this.hintTarget.hidden = true;
        this.renderMoves([]);
    }

    /**
     * Michel speaks: a short title on the bubble's first line, then the line (moves in bold are the
     * app's own HTML; the opening's summary comes from the content, it is escaped).
     */
    private say(title: string, html: string, mood: Mood, animate = true, tone: Tone = null, react = false): void {
        const text = html === this.summaryValue ? escapeHtml(html) : html;
        this.coachTone = tone;
        this.coach.say({ text, mood, tone }, { title, animate, delay: react ? REACTION_DELAY : 0 });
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
