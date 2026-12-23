import { Controller } from '@hotwired/stimulus';
import { PuzzleBoard } from '../chess/ui/PuzzleBoard.ts';
import { RushSession, STRIKES } from '../chess/domain/RushSession.ts';
import { formatClock } from '../chess/domain/Clock.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, confetti, type Reward } from '../chess/ui/Celebration.ts';
import { feedback } from '../chess/ui/page.ts';
import { Coach, REACTION_DELAY } from '../chess/ui/Coach.ts';
import { boardPill } from '../chess/ui/BoardPill.ts';
import { rushEnd, rushSolved, rushStart, rushWrong } from '../chess/domain/Michel.ts';
import { puzzleStart, type LichessPuzzleData } from '../chess/domain/LichessPuzzle.ts';
import { openSheet } from '../chess/ui/sheets.ts';

/**
 * The puzzle rush: as many puzzles as possible before the time or the third mistake, Lichess's puzzles
 * from the easiest to the hardest. The run takes the whole screen (no page scroll, no tab bar), Michel
 * counts the points.
 */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['intro', 'puzzles', 'game', 'board', 'frame', 'clock', 'score', 'strikes', 'turn', 'rating', 'timebar', 'coach', 'end', 'endScore', 'endText', 'endRecord', 'endCoach', 'missed', 'missedList'];
    static values = { minutes: Number, resultUrl: String, puzzleUrl: String };

    declare readonly introTarget: HTMLElement;
    declare readonly gameTarget: HTMLElement;
    declare readonly boardTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly clockTarget: HTMLElement;
    declare readonly scoreTarget: HTMLElement;
    declare readonly strikesTarget: HTMLElement;
    declare readonly turnTarget: HTMLElement;
    declare readonly ratingTarget: HTMLElement;
    declare readonly timebarTarget: HTMLElement;
    declare readonly coachTarget: HTMLElement;
    declare readonly endTarget: HTMLDialogElement;
    declare readonly endScoreTarget: HTMLElement;
    declare readonly endTextTarget: HTMLElement;
    declare readonly endRecordTarget: HTMLElement;
    declare readonly endCoachTarget: HTMLElement;
    declare readonly puzzlesTarget: HTMLElement;
    declare readonly minutesValue: number;
    declare readonly missedTarget: HTMLElement;
    declare readonly missedListTarget: HTMLElement;
    declare readonly resultUrlValue: string;
    declare readonly puzzleUrlValue: string;

    private rush: RushSession | null = null;
    private puzzle: PuzzleBoard | null = null;
    private coach!: Coach;
    private puzzles: LichessPuzzleData[] = [];
    private index = 0;
    private streak = 0;
    private ticker = 0;
    private ended = false;

    /** Come back to by « Retour », a race left in the middle is over: its page starts again from the rules. */
    connect(): void {
        this.introTarget.hidden = false;
        this.gameTarget.hidden = true;
    }

    start(): void {
        this.puzzles = JSON.parse(this.puzzlesTarget.textContent ?? '[]') as LichessPuzzleData[];
        this.introTarget.hidden = true;
        this.gameTarget.hidden = false;
        document.body.classList.add('is-screen');
        this.coach = new Coach(this.coachTarget);
        this.coach.say(rushStart(this.minutesValue));
        this.rush = new RushSession(this.minutesValue * 60_000);
        this.ticker = window.setInterval(() => this.tick(), 100);
        this.load();
    }

    /** The cross in the corner: the run ends now, and counts. */
    stop(): void {
        if (this.rush && !this.ended) void this.end();
    }

    disconnect(): void {
        window.clearInterval(this.ticker);
        this.puzzle?.destroy();
        document.body.classList.remove('is-screen');
    }

    private load(): void {
        const data = this.puzzles[this.index];
        this.puzzle?.destroy();
        if (!data || !this.rush || this.rush.isOver()) {
            void this.end();
            return;
        }
        const start = puzzleStart(data);
        this.puzzle = new PuzzleBoard(this.boardTarget, start.fen, start.moves, {
            onSolved: () => this.done(data.id, true),
            onWrong: () => this.done(data.id, false),
        }, { delay: 250, bounceWrong: true });
        const color = this.puzzle.session.playerColor;
        this.turnTarget.textContent = color === 'white' ? 'Les Blancs jouent' : 'Les Noirs jouent';
        this.ratingTarget.textContent = String(data.rating);
    }

    private done(id: string, solved: boolean): void {
        if (!this.rush) return;
        this.rush.record(id, solved);
        this.streak = solved ? this.streak + 1 : 0;
        this.coach.say(solved ? rushSolved(this.rush.score, this.streak) : rushWrong(this.rush.strikes, STRIKES), { delay: REACTION_DELAY });
        if (solved) {
            boardPill(this.frameTarget, `+1`, 'good', 600);
            this.scoreTarget.classList.remove('is-bumped');
            void this.scoreTarget.offsetWidth;
            this.scoreTarget.classList.add('is-bumped');
        } else {
            this.frameTarget.classList.remove('is-shaken');
            void this.frameTarget.offsetWidth;
            this.frameTarget.classList.add('is-shaken');
            feedback().play('warning');
        }
        this.render();
        this.index++;
        window.setTimeout(() => this.load(), solved ? 250 : 700);
    }

    private tick(): void {
        if (!this.rush) return;
        const left = this.rush.timeLeft();
        this.clockTarget.textContent = formatClock(left);
        this.clockTarget.classList.toggle('is-low', left < 20_000);
        this.timebarTarget.style.transform = `scaleX(${left / (this.minutesValue * 60_000)})`;
        this.timebarTarget.classList.toggle('is-low', left < 20_000);
        if (this.rush.isOver()) void this.end();
    }

    private render(): void {
        if (!this.rush) return;
        this.scoreTarget.textContent = String(this.rush.score);
        this.strikesTarget.querySelectorAll('[data-strike]').forEach((el, i) => el.classList.toggle('is-on', i < this.rush!.strikes));
    }

    /** The puzzles missed, each a way to look at it again, without the clock. */
    private renderMissed(): void {
        const missed = this.rush?.all().filter((result) => !result.solved) ?? [];
        this.missedTarget.hidden = !missed.length;
        this.missedListTarget.replaceChildren(...missed.map(({ id }, i) => {
            const link = document.createElement('a');
            link.className = 'btn btn-sheet btn-sm';
            link.href = this.puzzleUrlValue.replace('__ID__', encodeURIComponent(id));
            link.textContent = `Problème ${i + 1} · ${this.puzzles.find((puzzle) => puzzle.id === id)?.rating ?? ''}`;
            return link;
        }));
    }

    private async end(): Promise<void> {
        if (this.ended || !this.rush) return;
        this.ended = true;
        window.clearInterval(this.ticker);
        this.puzzle?.board.setMovable('none');
        feedback().play('end');
        this.endScoreTarget.textContent = String(this.rush.score);
        this.endTextTarget.textContent = this.rush.strikes >= STRIKES
            ? 'Trois erreurs : la course s’arrête.'
            : this.rush.timeLeft() > 0 ? 'Course arrêtée.' : 'Le temps est écoulé.';
        this.renderMissed();
        await new Promise((resolve) => setTimeout(resolve, 500));
        openSheet(this.endTarget);
        const endCoach = new Coach(this.endCoachTarget);
        endCoach.say(rushEnd(this.rush.score, false));
        try {
            const answer = await postJson<{ record: boolean; best: number; reward: Reward }>(this.resultUrlValue, { minutes: this.minutesValue, results: this.rush.all() });
            this.endRecordTarget.textContent = answer.record ? 'Nouveau record !' : `Record : ${answer.best}`;
            if (answer.record && this.rush.score > 0) {
                endCoach.say(rushEnd(this.rush.score, true));
                confetti();
                feedback().play('success');
            }
            celebrate(answer.reward);
        } catch {
            this.endRecordTarget.textContent = 'Le score n’a pas pu être enregistré.';
        }
    }
}
