import { Controller } from '@hotwired/stimulus';
import { PuzzleBoard } from '../chess/ui/PuzzleBoard.ts';
import { RushSession, STRIKES } from '../chess/domain/RushSession.ts';
import { formatClock } from '../chess/domain/Clock.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';
import { feedback } from '../chess/ui/page.ts';

/** The puzzle rush: as many puzzles as possible before the time or the third mistake. */
interface RushPuzzle {
    id: string;
    fen: string;
    moves: string[];
    rating: number;
}

export default class extends Controller<HTMLElement> {
    static targets = ['intro', 'game', 'board', 'clock', 'score', 'strikes', 'end', 'endScore', 'endText', 'endRecord'];
    static values = { puzzles: Array, minutes: Number, resultUrl: String };

    declare readonly introTarget: HTMLElement;
    declare readonly gameTarget: HTMLElement;
    declare readonly boardTarget: HTMLElement;
    declare readonly clockTarget: HTMLElement;
    declare readonly scoreTarget: HTMLElement;
    declare readonly strikesTarget: HTMLElement;
    declare readonly endTarget: HTMLElement;
    declare readonly endScoreTarget: HTMLElement;
    declare readonly endTextTarget: HTMLElement;
    declare readonly endRecordTarget: HTMLElement;
    declare readonly puzzlesValue: RushPuzzle[];
    declare readonly minutesValue: number;
    declare readonly resultUrlValue: string;

    private rush: RushSession | null = null;
    private puzzle: PuzzleBoard | null = null;
    private index = 0;
    private ticker = 0;
    private ended = false;

    start(): void {
        this.introTarget.hidden = true;
        this.gameTarget.hidden = false;
        this.rush = new RushSession(this.minutesValue * 60_000);
        this.ticker = window.setInterval(() => this.tick(), 100);
        this.load();
    }

    disconnect(): void {
        window.clearInterval(this.ticker);
        this.puzzle?.destroy();
    }

    private load(): void {
        const data = this.puzzlesValue[this.index];
        this.puzzle?.destroy();
        if (!data || !this.rush || this.rush.isOver()) {
            void this.end();
            return;
        }
        this.puzzle = new PuzzleBoard(this.boardTarget, data.fen, data.moves, {
            onSolved: () => this.done(data.id, true),
            onWrong: () => this.done(data.id, false),
        }, 250);
    }

    private done(id: string, solved: boolean): void {
        this.rush?.record(id, solved);
        this.render();
        this.index++;
        window.setTimeout(() => this.load(), solved ? 250 : 600);
    }

    private tick(): void {
        if (!this.rush) return;
        this.clockTarget.textContent = formatClock(this.rush.timeLeft());
        this.clockTarget.classList.toggle('is-low', this.rush.timeLeft() < 20_000);
        if (this.rush.isOver()) void this.end();
    }

    private render(): void {
        if (!this.rush) return;
        this.scoreTarget.textContent = String(this.rush.score);
        this.strikesTarget.querySelectorAll('[data-strike]').forEach((el, i) => el.classList.toggle('is-on', i < this.rush!.strikes));
    }

    private async end(): Promise<void> {
        if (this.ended || !this.rush) return;
        this.ended = true;
        window.clearInterval(this.ticker);
        this.puzzle?.board.setMovable('none');
        feedback().play('end');
        this.gameTarget.hidden = true;
        this.endTarget.hidden = false;
        this.endScoreTarget.textContent = String(this.rush.score);
        this.endTextTarget.textContent = this.rush.strikes >= STRIKES ? 'Trois erreurs : la course s’arrête.' : 'Le temps est écoulé.';
        const answer = await postJson<{ record: boolean; best: number; reward: Reward }>(this.resultUrlValue, { minutes: this.minutesValue, results: this.rush.all() });
        this.endRecordTarget.textContent = answer.record ? 'Nouveau record !' : `Record : ${answer.best}`;
        celebrate(answer.reward);
    }
}
