import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { PuzzleBoard } from '../chess/ui/PuzzleBoard.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';
import { toast } from '../chess/ui/Toast.ts';
import { Coach, REACTION_DELAY } from '../chess/ui/Coach.ts';
import { confetti } from '../chess/ui/Celebration.ts';
import { puzzleCorrect, puzzleHint, puzzleRetry, puzzleSolution, puzzleSolved, puzzleStart, puzzleWrong } from '../chess/domain/Michel.ts';
import { puzzleStart as lichessPuzzleStart, type LichessPuzzleData } from '../chess/domain/LichessPuzzle.ts';

/**
 * One puzzle from Lichess (the training, a theme, the day, or one to replay). The result is sent once, at
 * the first verdict: solved, or the first mistake (as on Lichess); going on afterwards is for learning
 * only. The server sends it on to Lichess, which moves the rating.
 */
/** The reward (XP, confetti) comes after the square, the sound and Michel (docs/refonte-ui.md, « Retours »). */
const REWARD_DELAY = 450;

interface ResultAnswer {
    rating: number | null;
    ratingDiff: number | null;
    provisional: boolean;
    reward: Reward;
}

export default class extends Controller<HTMLElement> {
    static targets = ['board', 'coach', 'playing', 'failed', 'done', 'rating', 'ratingDiff', 'details', 'analysis', 'explore'];
    static values = { puzzle: Object, resultUrl: String, nextUrl: String, analysisUrl: String };

    declare readonly boardTarget: HTMLElement;
    declare readonly coachTarget: HTMLElement;
    declare readonly hasRatingTarget: boolean;
    declare readonly playingTarget: HTMLElement;
    declare readonly failedTarget: HTMLElement;
    declare readonly doneTarget: HTMLElement;
    declare readonly ratingTarget: HTMLElement;
    declare readonly ratingDiffTarget: HTMLElement;
    declare readonly detailsTarget: HTMLElement;
    declare readonly analysisTarget: HTMLAnchorElement;
    declare readonly exploreTarget: HTMLAnchorElement;
    declare readonly puzzleValue: LichessPuzzleData;
    declare readonly resultUrlValue: string;
    declare readonly nextUrlValue: string;
    declare readonly analysisUrlValue: string;

    private puzzle!: PuzzleBoard;
    private coach!: Coach;
    private recorded = false;
    private hints = 0;

    connect(): void {
        this.coach = new Coach(this.coachTarget);
        const start = lichessPuzzleStart(this.puzzleValue);
        this.puzzle = new PuzzleBoard(this.boardTarget, start.fen, start.moves, {
            onCorrect: (progress) => this.coach.say(puzzleCorrect(progress.found, progress.total), { delay: REACTION_DELAY }),
            onWrong: () => {
                this.coach.say(puzzleWrong(), { delay: REACTION_DELAY });
                this.show('failed');
                void this.record(false);
            },
            onSolved: () => {
                const clean = !this.puzzle.session.wasHelped();
                this.coach.say(puzzleSolved(clean), { delay: REACTION_DELAY });
                if (clean) window.setTimeout(() => confetti(40), REWARD_DELAY);
                this.show('done');
                void this.record(true);
            },
        });
        this.coach.say(puzzleStart(this.puzzle.session.playerColor), { animate: false });
        // The position to explore: the one the player faces, after the opponent's move; the explorer leads back here.
        const explorer = `${this.analysisUrlValue}?${new URLSearchParams({ fen: start.faced, orientation: this.puzzle.session.playerColor, retour: window.location.pathname })}`;
        this.analysisTarget.href = this.exploreTarget.href = explorer;
    }

    disconnect(): void {
        this.puzzle?.destroy();
    }

    hint(): void {
        this.hints = Math.min(2, this.hints + 1);
        this.puzzle.hint(this.hints as 1 | 2);
        this.coach.say(puzzleHint(this.hints as 1 | 2));
    }

    retry(): void {
        this.puzzle.retry();
        this.show('playing');
        this.coach.say(puzzleRetry());
    }

    async solution(): Promise<void> {
        this.show('done');
        this.coach.say(puzzleSolution());
        if (!this.recorded) void this.record(false);
        await this.puzzle.showSolution();
    }

    next(): void {
        // In place of this one: « Retour » leads out of the puzzles, not back through each of them.
        visit(this.nextUrlValue, { action: 'replace' });
    }

    flip(): void {
        this.puzzle.board.flip();
    }

    private async record(solved: boolean): Promise<void> {
        if (this.recorded) return;
        this.recorded = true;
        const verdictAt = performance.now();
        try {
            const answer = await postJson<ResultAnswer>(this.resultUrlValue, {
                solved,
                helped: this.puzzle.session.wasHelped(),
            });
            if (this.hasRatingTarget && answer.rating !== null) this.ratingTarget.textContent = `${answer.rating}${answer.provisional ? ' ?' : ''}`;
            if (this.hasRatingTarget && answer.ratingDiff !== null) {
                this.ratingDiffTarget.textContent = `${answer.ratingDiff >= 0 ? '+' : '−'}${Math.abs(answer.ratingDiff)}`;
                this.ratingDiffTarget.dataset.tone = answer.ratingDiff >= 0 ? 'up' : 'down';
                this.ratingDiffTarget.hidden = false;
            }
            this.detailsTarget.hidden = false;
            // The reward comes last, once Michel has spoken.
            window.setTimeout(() => celebrate(answer.reward), Math.max(0, REWARD_DELAY - (performance.now() - verdictAt)));
        } catch (error) {
            toast(error instanceof Error ? error.message : 'Le résultat n’a pas été enregistré.', 'error');
        }
    }

    private show(which: 'playing' | 'failed' | 'done'): void {
        this.element.dataset.state = which;
        this.playingTarget.hidden = which !== 'playing';
        this.failedTarget.hidden = which !== 'failed';
        this.doneTarget.hidden = which !== 'done';
        this.exploreTarget.hidden = which === 'playing';
    }
}
