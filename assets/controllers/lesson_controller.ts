import { Controller } from '@hotwired/stimulus';
import { BoardView } from '../chess/ui/BoardView.ts';
import { PuzzleBoard } from '../chess/ui/PuzzleBoard.ts';
import { StockfishEngine } from '../chess/infrastructure/StockfishEngine.ts';
import { boardOutcome } from '../chess/domain/Outcome.ts';
import { turnOf, type Uci } from '../chess/domain/types.ts';
import { lessonDrawing } from '../chess/domain/coach/Sketch.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, confetti, type Reward } from '../chess/ui/Celebration.ts';
import { Coach, REACTION_DELAY } from '../chess/ui/Coach.ts';
import { boardPill } from '../chess/ui/BoardPill.ts';
import { escapeHtml, type Mood, type Tone } from '../chess/domain/Michel.ts';
import { Chess } from 'chess.js';
import { openSheet } from '../chess/ui/sheets.ts';

/**
 * A lesson, step by step: explanations on a position, moves to find, and positions to finish against
 * the engine. Michel reads each step and reacts to the moves. Each step reached is saved; the last one
 * completes the lesson.
 */
interface Step {
    type: 'text' | 'move' | 'practice';
    title: string;
    body: string;
    fen: string;
    /** What its pieces bear on, « c1c5 », and the squares to look at (domain/coach/Sketch.ts). */
    arrows?: string[];
    highlights?: string[];
    solution?: Uci[];
    hint?: string;
    success?: string;
    goal?: 'mate';
    moves?: number;
}

/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['board', 'frame', 'coach', 'counter', 'stepper', 'previous', 'next', 'hint', 'retry', 'finish', 'finishButton', 'finishCoach'];
    static values = { steps: Array, progressUrl: String, startAt: Number };

    declare readonly boardTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly coachTarget: HTMLElement;
    declare readonly counterTarget: HTMLElement;
    declare readonly finishButtonTarget: HTMLButtonElement;
    declare readonly finishCoachTarget: HTMLElement;
    declare readonly stepperTarget: HTMLElement;
    declare readonly previousTarget: HTMLButtonElement;
    declare readonly nextTarget: HTMLButtonElement;
    declare readonly hintTarget: HTMLButtonElement;
    declare readonly retryTarget: HTMLButtonElement;
    declare readonly finishTarget: HTMLDialogElement;
    declare readonly stepsValue: Step[];
    declare readonly progressUrlValue: string;
    declare readonly startAtValue: number;

    private index = 0;
    private board: BoardView | null = null;
    private puzzle: PuzzleBoard | null = null;
    private engine: StockfishEngine | null = null;
    private practiceMoves = 0;
    private completed = new Set<number>();
    private coach!: Coach;

    connect(): void {
        this.coach = new Coach(this.coachTarget);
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
            if (step.hint) this.say('Indice', step.hint, 'think', 'sun');
        }
    }

    retry(): void {
        this.show();
    }

    /** The last step done: the lesson's ending sheet, Michel proud. */
    finish(): void {
        if (this.finishTarget.open) return;
        openSheet(this.finishTarget);
        new Coach(this.finishCoachTarget).say({ text: 'Bravo ! Tu as tout compris. Maintenant, à toi de le placer dans tes parties !', mood: 'cheer' });
        confetti();
    }

    private show(): void {
        this.clear();
        const step = this.step();
        this.say(step.title, step.body, step.type === 'text' ? 'happy' : 'think', null, 'read');
        this.counterTarget.textContent = `${this.index + 1} / ${this.stepsValue.length}`;
        this.hintTarget.hidden = step.type !== 'move';
        this.hintTarget.disabled = false;
        this.retryTarget.hidden = true;
        this.previousTarget.disabled = this.index === 0;
        const solvable = step.type !== 'text';
        const last = this.index === this.stepsValue.length - 1;
        this.nextTarget.disabled = solvable && !this.completed.has(this.index);
        this.nextTarget.hidden = last;
        this.finishButtonTarget.hidden = !last;
        this.finishButtonTarget.disabled = solvable && !this.completed.has(this.index);
        Array.from(this.stepperTarget.children).forEach((dot, i) => {
            dot.classList.toggle('is-done', i < this.index || this.completed.has(i));
            dot.classList.toggle('is-current', i === this.index);
        });

        if (step.type === 'move') {
            // The lesson's position is the one to solve: the player starts, no opponent move first.
            this.board = null;
            this.puzzle = new PuzzleBoard(this.boardTarget, step.fen, step.solution ?? [], {
                onCorrect: () => this.say('Bien vu, continue !', step.body, 'happy', 'good'),
                onWrong: () => {
                    this.say('Pas tout à fait. Réessaie !', step.body, 'oops', 'bad');
                    // « Recommencer » takes the place of the hint: the board waits for it.
                    this.hintTarget.hidden = true;
                    this.retryTarget.hidden = false;
                },
                onSolved: () => this.solved(step),
            }, { delay: 0, opponentFirst: false });
        } else {
            this.board = new BoardView(this.boardTarget, {
                fen: step.fen,
                orientation: turnOf(step.fen) === 'black' && step.type === 'practice' ? 'black' : 'white',
                movable: step.type === 'practice' ? turnOf(step.fen) : 'none',
                settings: playerSettings(),
                onMove: (uci) => void this.practiceMove(uci),
            });
            this.board.setShapes(lessonDrawing(step.fen, step.arrows, step.highlights));
            if (step.type === 'practice') {
                this.engine ??= new StockfishEngine();
                this.practiceMoves = 0;
                this.say(`Il te reste ${step.moves} coups`, step.body, 'think', null, 'read');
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
        this.say(`Il te reste ${(step.moves ?? 0) - this.practiceMoves} coups`, step.body, 'think', null, 'update');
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
            this.say(outcome ? 'Pat ou nulle' : 'Trop de coups', outcome ? 'Le roi adverse doit toujours avoir un coup… sauf au mat. Recommence.' : 'Recommence en serrant la cage plus vite.', 'oops', 'bad');
            this.retryTarget.hidden = false;
            return true;
        }
        return false;
    }

    private solved(step: Step): void {
        feedback().play('success');
        this.completed.add(this.index);
        this.say('Bravo !', step.success ?? step.body, 'cheer', 'good');
        boardPill(this.frameTarget, 'Bravo !', 'good', 900);
        this.nextTarget.disabled = false;
        this.finishButtonTarget.disabled = false;
        this.hintTarget.disabled = true;
        Array.from(this.stepperTarget.children)[this.index]?.classList.add('is-done');
        if (this.index === this.stepsValue.length - 1) {
            void this.save(true);
            window.setTimeout(() => this.finish(), 1100);
        } else {
            void this.save(false);
        }
    }

    private async save(done: boolean): Promise<void> {
        const answer = await postJson<{ reward: Reward | null }>(this.progressUrlValue, { step: this.index, done }).catch(() => null);
        celebrate(answer?.reward);
    }

    /**
     * Michel reads the step: its title (or how the move went) on the bubble's first line, its text below.
     * A reaction to a move comes just after the move's sound.
     */
    private say(title: string, body: string, mood: Mood, tone: Tone = null, how: 'react' | 'read' | 'update' = 'react'): void {
        this.coach.say({ text: escapeHtml(body), mood, tone }, { title, delay: how === 'react' ? REACTION_DELAY : 0, animate: how !== 'update' });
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
