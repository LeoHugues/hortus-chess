import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { PuzzleBoard, type PuzzleReplay } from '../chess/ui/PuzzleBoard.ts';
import { isReturning, pageAddress, recall, remember } from '../chess/ui/history.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';
import { toast } from '../chess/ui/Toast.ts';
import { Coach, REACTION_DELAY } from '../chess/ui/Coach.ts';
import { confetti } from '../chess/ui/Celebration.ts';
import { BoardArrows } from '../chess/ui/BoardArrows.ts';
import { puzzleCorrect, puzzleHint, puzzleRetry, puzzleSolution, puzzleSolved, puzzleStart, type PuzzleStreak, puzzleStreakLine, puzzleWrong } from '../chess/domain/Michel.ts';
import { puzzleStart as lichessPuzzleStart, type LichessPuzzleData, type PuzzleStart } from '../chess/domain/LichessPuzzle.ts';
import { type PuzzleReading, readPuzzle } from '../chess/domain/coach/PuzzleCoach.ts';
import { levelOf } from '../chess/domain/coach/Pedagogy.ts';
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

type State = 'playing' | 'failed' | 'done';
/** How it ended: solved alone, solved with help (a hint, a mistake), or the solution shown. */
type Verdict = 'solved' | 'helped' | 'shown';

/** The puzzle as it was left, to find it so when coming back (from the explorer, say). */
interface SavedPuzzle extends PuzzleReplay {
    id: string;
    state: State;
    recorded: boolean;
    hints: number;
    verdict?: Verdict | null;
    found?: number;
    explaining?: boolean;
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
    static targets = ['board', 'arrows', 'coach', 'playing', 'failed', 'done', 'rating', 'ratingDiff', 'details', 'explore', 'moves', 'backButton', 'forwardButton', 'streak', 'streakCount', 'levelText', 'levelBar', 'token', 'verdict', 'pips', 'explainButton'];
    static values = { puzzle: Object, resultUrl: String, nextUrl: String, analysisUrl: String };

    declare readonly boardTarget: HTMLElement;
    declare readonly arrowsTarget: HTMLElement;
    declare readonly tokenTarget: HTMLElement;
    declare readonly verdictTarget: HTMLElement;
    declare readonly pipsTarget: HTMLElement;
    declare readonly explainButtonTarget: HTMLButtonElement;
    declare readonly coachTarget: HTMLElement;
    declare readonly hasRatingTarget: boolean;
    declare readonly playingTarget: HTMLElement;
    declare readonly failedTarget: HTMLElement;
    declare readonly doneTarget: HTMLElement;
    declare readonly ratingTarget: HTMLElement;
    declare readonly ratingDiffTarget: HTMLElement;
    declare readonly detailsTarget: HTMLElement;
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
    private arrows!: BoardArrows;
    private start!: PuzzleStart;
    private reading: PuzzleReading | null = null;
    private recorded = false;
    private hints = 0;
    /** The moves found by the player, for the pips. */
    private found = 0;
    private verdict: Verdict | null = null;
    /** Michel walks through the solution: each position shown gets his word and his drawings. */
    private explaining = false;
    private address = '';

    connect(): void {
        this.address = pageAddress();
        this.coach = new Coach(this.coachTarget);
        this.start = lichessPuzzleStart(this.puzzleValue);
        const saved = isReturning() ? recall<SavedPuzzle>('puzzle', this.address) : null;
        const back = saved?.id === this.puzzleValue.id ? saved : null;
        this.puzzle = new PuzzleBoard(this.boardTarget, this.start.fen, this.start.moves, {
            onCorrect: (progress) => {
                this.found = progress.found;
                this.renderPips();
                this.coach.say(puzzleCorrect(progress.found, progress.total), { delay: REACTION_DELAY });
            },
            onWrong: () => {
                this.coach.say(puzzleWrong(), { delay: REACTION_DELAY });
                this.show('failed');
                void this.record(false);
            },
            onSolved: () => {
                const clean = !this.puzzle.session.wasHelped();
                this.found = this.puzzle.session.progress.total;
                this.coach.say(puzzleSolved(clean), { delay: REACTION_DELAY });
                if (clean) window.setTimeout(() => confetti(40), REWARD_DELAY);
                this.finish(clean ? 'solved' : 'helped');
                void this.record(true);
            },
            onView: () => this.renderView(),
        }, back ? { replay: back } : {});
        this.arrows = new BoardArrows(this.arrowsTarget, (marks) => this.puzzle.board.paint(marks));
        if (back) {
            // As it was left: the result already sent, the same buttons, Michel's last words (in the snapshot).
            this.recorded = back.recorded;
            this.hints = back.hints;
            this.found = back.found ?? 0;
            this.explaining = back.explaining ?? false;
            if (back.state === 'done') this.finish(back.verdict ?? 'shown');
            else this.show(back.state);
        } else {
            this.coach.say(puzzleStart(this.puzzle.session.playerColor), { animate: false });
        }
        this.renderView();
    }

    disconnect(): void {
        if (this.puzzle) {
            const state = (this.element.dataset.state ?? 'playing') as State;
            remember('puzzle', {
                id: this.puzzleValue.id, line: this.puzzle.line.slice(0, this.puzzle.wrongMove ? -1 : undefined), wrong: this.puzzle.wrongMove,
                shown: this.puzzle.shown, movable: state === 'playing', state, recorded: this.recorded, hints: this.hints,
                verdict: this.verdict, found: this.found, explaining: this.explaining,
            } satisfies SavedPuzzle, this.address);
        }
        this.puzzle?.destroy();
    }

    /**
     * Help, a step at a time: first the idea, in Michel's words (when the puzzle has one he can tell
     * without the move), then the piece to move, then the move's arrow. Each counts as help.
     */
    hint(): void {
        const idea = this.read().hint;
        const steps = idea ? 3 : 2;
        if (this.hints >= steps) return;
        this.hints++;
        if (idea && this.hints === 1) {
            this.puzzle.session.hint();
            this.coach.say(idea);
            return;
        }
        const level = (idea ? this.hints - 1 : this.hints) as 1 | 2;
        this.puzzle.hint(level);
        this.coach.say(puzzleHint(level));
    }

    retry(): void {
        this.puzzle.retry();
        this.show('playing');
        this.coach.say(puzzleRetry());
    }

    async solution(): Promise<void> {
        this.finish('shown');
        this.coach.say(puzzleSolution());
        if (!this.recorded) void this.record(false);
        await this.puzzle.showSolution();
    }

    /**
     * « Comprendre »: Michel walks through the solution from the opponent's move, a move at each tap, then
     * says the idea of the puzzle; at the end, « Revoir » starts again.
     */
    explain(): void {
        const line = this.puzzle.line.length;
        if (!this.explaining || this.puzzle.shown >= line) {
            this.explaining = true;
            if (this.puzzle.shown === 1) this.renderView();
            else this.puzzle.view(1);
            return;
        }
        this.puzzle.forward();
    }

    next(): void {
        // In place of this one: « Retour » leads out of the puzzles, not back through each of them.
        visit(this.nextUrlValue, { action: 'replace' });
    }

    flip(): void {
        this.puzzle.board.flip();
    }

    /** One move back, to look at the opponent's move again; once it is over, Michel tells each move. */
    back(): void {
        this.explainWhenOver();
        this.puzzle.back();
    }

    forward(): void {
        this.explainWhenOver();
        this.puzzle.forward();
    }

    private explainWhenOver(): void {
        if (this.element.dataset.state === 'done') this.explaining = true;
    }

    /** Michel's reading of the puzzle, worked out once (domain/coach/PuzzleCoach.ts). */
    private read(): PuzzleReading {
        this.reading ??= readPuzzle(this.start.fen, this.start.moves, this.puzzleValue.themes ?? [], levelOf(this.puzzleValue.rating));
        return this.reading;
    }

    /** A move played or another position shown: the moves, the pips, the walk-through. */
    private renderView(): void {
        this.renderMoves();
        this.renderPips();
        this.renderExplanation();
    }

    /** Walking through the solution: Michel's word and drawings on the position shown. */
    private renderExplanation(): void {
        const done = this.element.dataset.state === 'done';
        const shown = this.puzzle.shown;
        const end = this.puzzle.line.length;
        const button = this.explainButtonTarget;
        const step = !this.explaining ? 'start' : shown >= end ? 'again' : 'next';
        button.querySelectorAll<HTMLElement>('[data-step]').forEach((part) => (part.hidden = part.dataset.step !== step));
        if (!done || !this.explaining) {
            this.arrows.clear();
            return;
        }
        const said = this.read().steps[shown];
        if (!said) return;
        this.coach.say(said, { animate: false });
        this.arrows.draw(said.shapes, this.puzzle.board.orientation, { delay: 200 });
    }

    /** A pip a move to find: found, missed (the wrong move on the board), or shown by the solution. */
    private renderPips(): void {
        const total = this.puzzle.session.progress.total;
        const missed = this.puzzle.wrongMove !== null;
        const shown = this.verdict === 'shown';
        this.pipsTarget.querySelectorAll('i').forEach((pip, i) => {
            const state = i < this.found ? 'found' : missed && i === this.found ? 'missed' : shown ? 'shown' : null;
            if (state) pip.dataset.state = state;
            else delete pip.dataset.state;
        });
        this.pipsTarget.setAttribute('aria-label', `${this.found} coup${this.found > 1 ? 's' : ''} trouvé${this.found > 1 ? 's' : ''} sur ${total}`);
    }

    /** The puzzle is over: the verdict on the card, the motifs and the level below it, « Comprendre ». */
    private finish(verdict: Verdict): void {
        this.verdict = verdict;
        this.show('done');
        this.tokenTarget.dataset.verdict = verdict;
        this.verdictTarget.textContent = verdict === 'solved' ? 'Réussi du premier coup' : verdict === 'helped' ? 'Réussi avec de l’aide' : 'Solution vue';
        this.detailsTarget.hidden = false;
        this.renderPips();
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
        renderMoveList(this.movesTarget, items, startPly + shown, (ply) => {
            this.explainWhenOver();
            this.puzzle.view(ply - startPly);
        }, startPly);
        this.backButtonTarget.disabled = shown === 0;
        this.forwardButtonTarget.disabled = shown >= line.length;
        // The setup and the moves only: the empty tags would only lengthen the address.
        const pgn = chess.pgn().replace(/^\[(Event|Site|Date|Round|White|Black|Result) "[?.*]+"\]\n/gm, '');
        const params = new URLSearchParams({ pgn, coup: String(shown), orientation: session.playerColor, retour: window.location.pathname });
        this.exploreTarget.href = `${this.analysisUrlValue}?${params}`;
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

    private show(which: State): void {
        this.element.dataset.state = which;
        this.playingTarget.hidden = which !== 'playing';
        this.failedTarget.hidden = which !== 'failed';
        this.doneTarget.hidden = which !== 'done';
        this.exploreTarget.hidden = which === 'playing';
    }
}
