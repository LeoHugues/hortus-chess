import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { PuzzleBoard, type PuzzleReplay } from '../chess/ui/PuzzleBoard.ts';
import { isReturning, pageAddress, recall, remember } from '../chess/ui/history.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';
import { toast } from '../chess/ui/Toast.ts';
import { Coach, REACTION_DELAY } from '../chess/ui/Coach.ts';
import { confetti } from '../chess/ui/Celebration.ts';
import { puzzleCorrect, puzzleHint, puzzleRetry, puzzleSolution, puzzleSolved, puzzleStart, type PuzzleStreak, puzzleStreakLine, puzzleWrong } from '../chess/domain/Michel.ts';
import { puzzleStart as lichessPuzzleStart, type LichessPuzzleData } from '../chess/domain/LichessPuzzle.ts';
import { renderMoveList } from '../chess/ui/MoveList.ts';
import { parseUci } from '../chess/domain/types.ts';
import { Chess } from 'chess.js';

/**
 * One puzzle from Lichess (the training, a theme, the day, or one to replay). The result is sent once, at
 * the first verdict: solved, or the first mistake (as on Lichess); going on afterwards is for learning
 * only. The server sends it on to Lichess, which moves the rating.
 */
/** The reward (XP, confetti) comes after the square, the sound and Michel (docs/refonte-ui.md, « Retours »). */
const REWARD_DELAY = 450;
/** Michel's word on the streak comes once he has said the verdict. */
const STREAK_DELAY = 1600;

/** The puzzle as it was left, to find it so when coming back (from the explorer, say). */
interface SavedPuzzle extends PuzzleReplay {
    id: string;
    state: 'playing' | 'failed' | 'done';
    recorded: boolean;
    hints: number;
}

/** The level in puzzles (App\Puzzle\PuzzleLevel). */
interface PuzzleLevel {
    title: string;
    next: string | null;
    toGo: number | null;
    progress: number;
}

interface ResultAnswer {
    rating: number | null;
    ratingDiff: number | null;
    provisional: boolean;
    reward: Reward;
    streak: PuzzleStreak;
    level: PuzzleLevel;
}

export default class extends Controller<HTMLElement> {
    static targets = ['board', 'coach', 'playing', 'failed', 'done', 'rating', 'ratingDiff', 'details', 'analysis', 'explore', 'moves', 'backButton', 'forwardButton', 'streak', 'streakCount', 'levelText', 'levelBar'];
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
    declare readonly movesTarget: HTMLElement;
    declare readonly backButtonTarget: HTMLButtonElement;
    declare readonly forwardButtonTarget: HTMLButtonElement;
    declare readonly streakTarget: HTMLElement;
    declare readonly streakCountTarget: HTMLElement;
    declare readonly levelTextTarget: HTMLElement;
    declare readonly levelBarTarget: HTMLElement;
    declare readonly puzzleValue: LichessPuzzleData;
    declare readonly resultUrlValue: string;
    declare readonly nextUrlValue: string;
    declare readonly analysisUrlValue: string;

    private puzzle!: PuzzleBoard;
    private coach!: Coach;
    private recorded = false;
    private hints = 0;
    private address = '';

    connect(): void {
        this.address = pageAddress();
        this.coach = new Coach(this.coachTarget);
        const start = lichessPuzzleStart(this.puzzleValue);
        const saved = isReturning() ? recall<SavedPuzzle>('puzzle', this.address) : null;
        const back = saved?.id === this.puzzleValue.id ? saved : null;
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
            onView: () => this.renderMoves(),
        }, back ? { replay: back } : {});
        if (back) {
            // As it was left: the result already sent, the same buttons, Michel's last words (in the snapshot).
            this.recorded = back.recorded;
            this.hints = back.hints;
            this.show(back.state);
            this.detailsTarget.hidden = !back.recorded;
        } else {
            this.coach.say(puzzleStart(this.puzzle.session.playerColor), { animate: false });
        }
        this.renderMoves();
    }

    disconnect(): void {
        if (this.puzzle) {
            const state = (this.element.dataset.state ?? 'playing') as SavedPuzzle['state'];
            remember('puzzle', {
                id: this.puzzleValue.id, line: this.puzzle.line.slice(0, this.puzzle.wrongMove ? -1 : undefined), wrong: this.puzzle.wrongMove,
                shown: this.puzzle.shown, movable: state === 'playing', state, recorded: this.recorded, hints: this.hints,
            } satisfies SavedPuzzle, this.address);
        }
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

    /** One move back, to look at the opponent's move again. */
    back(): void {
        this.puzzle.back();
    }

    forward(): void {
        this.puzzle.forward();
    }

    /** ← and → walk the moves, as on Lichess. */
    key(event: KeyboardEvent): void {
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
        if (event.key === 'ArrowLeft') this.back();
        else if (event.key === 'ArrowRight') this.forward();
        else return;
        event.preventDefault();
    }

    /**
     * The moves played, the one shown marked (a tap shows another), the arrows, and the loupe's link: the
     * whole line in the explorer, at the position shown, the explorer leading back here.
     */
    private renderMoves(): void {
        const { session } = this.puzzle;
        const line = this.puzzle.line;
        const wrong = this.puzzle.wrongMove;
        const chess = new Chess(session.fen);
        const items = line.map((uci, i) => ({ san: chess.move(parseUci(uci)).san, tone: wrong && i === line.length - 1 ? ('wrong' as const) : undefined }));
        const [, turn, , , , fullmove] = session.fen.split(' ');
        const startPly = (Number(fullmove ?? 1) - 1) * 2 + (turn === 'b' ? 1 : 0);
        const shown = this.puzzle.shown;
        renderMoveList(this.movesTarget, items, startPly + shown, (ply) => this.puzzle.view(ply - startPly), startPly);
        this.backButtonTarget.disabled = shown === 0;
        this.forwardButtonTarget.disabled = shown >= line.length;
        // The setup and the moves only: the empty tags would only lengthen the address.
        const pgn = chess.pgn().replace(/^\[(Event|Site|Date|Round|White|Black|Result) "[?.*]+"\]\n/gm, '');
        const params = new URLSearchParams({ pgn, coup: String(shown), orientation: session.playerColor, retour: window.location.pathname });
        this.analysisTarget.href = this.exploreTarget.href = `${this.analysisUrlValue}?${params}`;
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
            this.renderStreak(answer.streak);
            this.renderLevel(answer.level, answer.rating !== null);
            const word = puzzleStreakLine(answer.streak);
            if (word) this.coach.say(word, { delay: STREAK_DELAY });
            // The reward comes last, once Michel has spoken.
            window.setTimeout(() => celebrate(answer.reward), Math.max(0, REWARD_DELAY - (performance.now() - verdictAt)));
        } catch (error) {
            toast(error instanceof Error ? error.message : 'Le résultat n’a pas été enregistré.', 'error');
        }
    }

    /** The streak in the header: one more (a bump), or back to nothing (a shake, then it goes). */
    private renderStreak(streak: PuzzleStreak): void {
        const pill = this.streakTarget;
        pill.classList.remove('is-up', 'is-broken');
        void pill.offsetWidth; // to play the animation again
        pill.title = `Problèmes réussis d’affilée · record ${streak.best}`;
        if (streak.current > 0) {
            this.streakCountTarget.textContent = String(streak.current);
            pill.setAttribute('aria-label', `${streak.current} réussis d’affilée`);
            pill.hidden = false;
            pill.classList.add('is-up');
        } else if (!pill.hidden) {
            pill.classList.add('is-broken');
            window.setTimeout(() => (pill.hidden = true), 1200);
        }
    }

    private renderLevel(level: PuzzleLevel, rated: boolean): void {
        this.levelTextTarget.textContent = level.next && level.toGo !== null && rated ? `${level.next} dans ${level.toGo.toLocaleString('fr-FR')} pts` : level.title;
        this.levelBarTarget.style.width = `${Math.round(level.progress * 100)}%`;
    }

    private show(which: 'playing' | 'failed' | 'done'): void {
        this.element.dataset.state = which;
        this.playingTarget.hidden = which !== 'playing';
        this.failedTarget.hidden = which !== 'failed';
        this.doneTarget.hidden = which !== 'done';
        this.exploreTarget.hidden = which === 'playing';
    }
}
