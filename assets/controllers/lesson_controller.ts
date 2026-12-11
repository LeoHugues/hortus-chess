import { Controller } from '@hotwired/stimulus';
import { BoardView } from '../chess/ui/BoardView.ts';
import { PuzzleBoard } from '../chess/ui/PuzzleBoard.ts';
import { StockfishEngine } from '../chess/infrastructure/StockfishEngine.ts';
import { boardOutcome } from '../chess/domain/Outcome.ts';
import { turnOf, type Uci } from '../chess/domain/types.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';
import { Chess } from 'chess.js';

/**
 * A lesson, step by step: explanations on a position, moves to find, and positions to finish against
 * the engine. Each step reached is saved; the last one completes the lesson.
 */
interface Step {
    type: 'text' | 'move' | 'practice';
    title: string;
    body: string;
    fen: string;
    arrows?: string[];
    highlights?: string[];
    solution?: Uci[];
    hint?: string;
    success?: string;
    goal?: 'mate';
    moves?: number;
}

export default class extends Controller<HTMLElement> {
    static targets = ['board', 'title', 'body', 'feedback', 'stepper', 'previous', 'next', 'hint', 'retry', 'finish'];
    static values = { steps: Array, progressUrl: String, startAt: Number };

    declare readonly boardTarget: HTMLElement;
    declare readonly titleTarget: HTMLElement;
    declare readonly bodyTarget: HTMLElement;
    declare readonly feedbackTarget: HTMLElement;
    declare readonly stepperTarget: HTMLElement;
    declare readonly previousTarget: HTMLButtonElement;
    declare readonly nextTarget: HTMLButtonElement;
    declare readonly hintTarget: HTMLButtonElement;
    declare readonly retryTarget: HTMLButtonElement;
    declare readonly finishTarget: HTMLElement;
    declare readonly stepsValue: Step[];
    declare readonly progressUrlValue: string;
    declare readonly startAtValue: number;

    private index = 0;
    private board: BoardView | null = null;
    private puzzle: PuzzleBoard | null = null;
    private engine: StockfishEngine | null = null;
    private practiceMoves = 0;
    private completed = new Set<number>();

    connect(): void {
        this.index = Math.min(this.startAtValue, this.stepsValue.length - 1);
        this.stepperTarget.replaceChildren(...this.stepsValue.map(() => {
            const dot = document.createElement('span');
            dot.className = 'stepper-dot';
            return dot;
        }));
        this.show();
    }

    disconnect(): void {
        this.clear();
        this.engine?.terminate();
    }

    previous(): void {
        if (this.index > 0) {
            this.index--;
            this.show();
        }
    }

    next(): void {
        if (this.index < this.stepsValue.length - 1) {
            this.index++;
            this.show();
            // A lesson ending on an explanation is done once that last page is reached.
            void this.save(this.index === this.stepsValue.length - 1 && this.step().type === 'text');
        }
    }

    hint(): void {
        const step = this.step();
        if (step.type === 'move' && this.puzzle) {
            this.puzzle.hint(2);
            if (step.hint) this.say(step.hint, 'neutral');
        }
    }

    retry(): void {
        this.show();
    }

    private show(): void {
        this.clear();
        const step = this.step();
        this.titleTarget.textContent = step.title;
        this.bodyTarget.textContent = step.body;
        this.feedbackTarget.hidden = true;
        this.hintTarget.hidden = step.type !== 'move';
        this.retryTarget.hidden = true;
        this.previousTarget.disabled = this.index === 0;
        const solvable = step.type !== 'text';
        this.nextTarget.disabled = solvable && !this.completed.has(this.index);
        this.nextTarget.hidden = this.index === this.stepsValue.length - 1;
        this.finishTarget.hidden = !(this.index === this.stepsValue.length - 1 && (!solvable || this.completed.has(this.index)));
        Array.from(this.stepperTarget.children).forEach((dot, i) => {
            dot.classList.toggle('is-done', i < this.index || this.completed.has(i));
            dot.classList.toggle('is-current', i === this.index);
        });

        if (step.type === 'move') {
            // The lesson's position is the one to solve: the player starts, no opponent move first.
            this.board = null;
            this.puzzle = new PuzzleBoard(this.boardTarget, step.fen, step.solution ?? [], {
                onCorrect: () => this.say('Bien vu, continue.', 'good'),
                onWrong: () => {
                    this.say('Pas tout à fait. Réessaie !', 'bad');
                    this.retryTarget.hidden = false;
                },
                onSolved: () => this.solved(step),
            }, 0, false);
        } else {
            this.board = new BoardView(this.boardTarget, {
                fen: step.fen,
                orientation: turnOf(step.fen) === 'black' && step.type === 'practice' ? 'black' : 'white',
                movable: step.type === 'practice' ? turnOf(step.fen) : 'none',
                settings: playerSettings(),
                onMove: (uci) => void this.practiceMove(uci),
            });
            this.board.setShapes([
                ...(step.arrows ?? []).map((a) => this.board!.arrow(a, 'green')),
                ...(step.highlights ?? []).map((s) => this.board!.circle(s, 'red')),
            ]);
            if (step.type === 'practice') {
                this.engine ??= new StockfishEngine();
                this.practiceMoves = 0;
                this.say(`Il te reste ${step.moves} coups.`, 'neutral');
            }
        }
    }

    private async practiceMove(_uci: Uci): Promise<void> {
        const step = this.step();
        if (!this.board || !this.engine || step.type !== 'practice') return;
        const last = this.board.chess.history({ verbose: true }).at(-1);
        if (last) feedback().play(moveCue(last));
        this.practiceMoves++;
        if (this.checkPractice(step)) return;
        this.board.setMovable('none');
        const result = await this.engine.search(this.board.chess.fen(), { depth: 10 });
        if (result.best) {
            const move = this.board.play(result.best);
            feedback().play(moveCue(move));
        }
        if (this.checkPractice(step)) return;
        this.board.setMovable(turnOf(step.fen));
        this.say(`Il te reste ${(step.moves ?? 0) - this.practiceMoves} coups.`, 'neutral');
    }

    /** Over? Mate is the goal; a draw or too many moves, and the position starts again. */
    private checkPractice(step: Step): boolean {
        const chess = new Chess(this.board!.chess.fen());
        const outcome = boardOutcome(chess);
        if (outcome?.termination === 'mate') {
            this.solved(step);
            return true;
        }
        if (outcome || this.practiceMoves >= (step.moves ?? 99)) {
            feedback().play('error');
            this.board!.setMovable('none');
            this.say(outcome ? 'Pat ou nulle : le roi adverse doit toujours avoir un coup… sauf au mat. Recommence.' : 'Trop de coups. Recommence en serrant la cage plus vite.', 'bad');
            this.retryTarget.hidden = false;
            return true;
        }
        return false;
    }

    private solved(step: Step): void {
        feedback().play('success');
        this.completed.add(this.index);
        this.say(step.success ?? 'Bravo !', 'good');
        this.nextTarget.disabled = false;
        if (this.index === this.stepsValue.length - 1) {
            this.finishTarget.hidden = false;
            void this.save(true);
        } else {
            void this.save(false);
        }
    }

    private async save(done: boolean): Promise<void> {
        const answer = await postJson<{ reward: Reward | null }>(this.progressUrlValue, { step: this.index, done }).catch(() => null);
        celebrate(answer?.reward);
    }

    private say(text: string, tone: 'good' | 'bad' | 'neutral'): void {
        this.feedbackTarget.hidden = false;
        this.feedbackTarget.textContent = text;
        this.feedbackTarget.dataset.tone = tone;
    }

    private step(): Step {
        return this.stepsValue[this.index]!;
    }

    private clear(): void {
        this.board?.destroy();
        this.puzzle?.destroy();
        this.engine?.stop();
        this.board = null;
        this.puzzle = null;
    }
}
