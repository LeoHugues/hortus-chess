import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { PuzzleBoard, type PuzzleReplay } from '../chess/ui/PuzzleBoard.ts';
import { isReturning, pageAddress, recall, remember } from '../chess/ui/history.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';
import { toast } from '../chess/ui/Toast.ts';
import { Coach, lines, REACTION_DELAY } from '../chess/ui/Coach.ts';
import { confetti } from '../chess/ui/Celebration.ts';
import { BoardArrows } from '../chess/ui/BoardArrows.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { SceneBoard } from '../chess/ui/SceneBoard.ts';
import { headline, judged, musing, playedOn, probing, refutation } from '../chess/ui/Telling.ts';
import { StockfishEngine } from '../chess/infrastructure/StockfishEngine.ts';
import { Again, missedIn } from '../chess/domain/coach/Again.ts';
import { escapeHtml, type Line, type PuzzleStreak, puzzleTrait } from '../chess/domain/Speech.ts';
import { puzzleStart, type LichessPuzzleData, type PuzzleStart } from '../chess/domain/LichessPuzzle.ts';
import { puzzleHints, type PuzzleReading, readPuzzle } from '../chess/domain/coach/PuzzleCoach.ts';
import { type Level, LEVELS, levelOf } from '../chess/domain/coach/Pedagogy.ts';
import type { Voice } from '../chess/domain/coach/Voice.ts';
import { lessonText } from '../chess/domain/coach/Words.ts';
import { parseUci, type Uci } from '../chess/domain/types.ts';
import { showSteps } from '../chess/ui/steps.ts';
import { Chess } from 'chess.js';

/**
 * One puzzle from Lichess (the training, a theme, the day, or one to replay). The result is sent once, at
 * the first verdict: solved, or the first mistake (as on Lichess); going on afterwards is for learning
 * only. The server sends it on to Lichess, which moves the rating.
 */
/** The reward (XP, confetti) comes after the square, the sound and the coach (docs/refonte-ui.md, « Retours »). */
const REWARD_DELAY = 450;
/** The coach's word on the streak comes after the one on the puzzle. */
const STREAK_DELAY = 1600;

type State = 'playing' | 'failed' | 'done';
/** How it ended: solved alone, solved with help (a hint, a mistake), or the solution shown. */
type Verdict = 'solved' | 'helped' | 'shown';

/** The verdict, at the top of the bubble once it is over. */
const VERDICT: Record<Verdict, string> = {
    solved: 'Réussi du premier coup',
    helped: 'Réussi avec de l’aide',
    shown: 'Solution vue',
};

/** The puzzle as it was left, to find it so when coming back (from the explorer, say). */
interface SavedPuzzle extends PuzzleReplay {
    id: string;
    state: State;
    recorded: boolean;
    hints: number;
    verdict?: Verdict | null;
    found?: number;
    explaining?: boolean;
    again?: boolean;
}

/** A theme of the puzzle (App\Puzzle\PuzzleThemes::labels), said once it is over. */
interface PuzzleTheme {
    tag: string;
    name: string;
    description: string;
    kind: 'motif' | 'phase';
    /** Its page (puzzle_theme). */
    url: string;
}

interface ResultAnswer {
    rating: number | null;
    ratingDiff: number | null;
    provisional: boolean;
    reward: Reward;
    streak: PuzzleStreak;
}

/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['board', 'arrows', 'coach', 'playing', 'failed', 'done', 'rating', 'ratingDiff', 'explore', 'backButton', 'forwardButton', 'streak', 'streakCount', 'levelNumber', 'xpBar', 'xpText', 'xpNeed', 'explainButton'];
    static values = { puzzle: Object, resultUrl: String, nextUrl: String, analysisUrl: String, themes: Array, reader: Object };

    declare readonly boardTarget: HTMLElement;
    declare readonly arrowsTarget: HTMLElement;
    declare readonly levelNumberTargets: HTMLElement[];
    declare readonly hasXpBarTarget: boolean;
    declare readonly xpBarTarget: HTMLElement;
    declare readonly xpTextTarget: HTMLElement;
    declare readonly xpNeedTarget: HTMLElement;
    declare readonly themesValue: PuzzleTheme[];
    declare readonly explainButtonTarget: HTMLButtonElement;
    declare readonly coachTarget: HTMLElement;
    declare readonly hasRatingTarget: boolean;
    declare readonly playingTarget: HTMLElement;
    declare readonly failedTarget: HTMLElement;
    declare readonly doneTarget: HTMLElement;
    declare readonly ratingTarget: HTMLElement;
    declare readonly ratingDiffTarget: HTMLElement;
    declare readonly exploreTarget: HTMLAnchorElement;
    declare readonly backButtonTarget: HTMLButtonElement;
    declare readonly forwardButtonTarget: HTMLButtonElement;
    declare readonly streakTarget: HTMLElement;
    declare readonly streakCountTarget: HTMLElement;
    declare readonly puzzleValue: LichessPuzzleData;
    declare readonly resultUrlValue: string;
    declare readonly nextUrlValue: string;
    declare readonly analysisUrlValue: string;
    /** The level the player gave, or their rating: the coach speaks as in the review of their games. */
    declare readonly readerValue: { level: string | null; rating: number | null };

    private puzzle!: PuzzleBoard;
    private coach!: Coach;
    private arrows!: BoardArrows;
    private start!: PuzzleStart;
    /** What a wrong move allows, played out on the board. */
    private stage!: SceneBoard;
    /** Started at the first mistake: most puzzles never need it. */
    private engine: StockfishEngine | null = null;
    private reading: PuzzleReading | null = null;
    private recorded = false;
    /** The hints given for the move to find. */
    private hints = 0;
    /** The moves found by the player. */
    private found = 0;
    private verdict: Verdict | null = null;
    /** The coach walks through the solution: each position shown gets its word and its drawings. */
    private explaining = false;
    /** The puzzle done again from the start, once it is over: for learning only, the verdict stays the first one. */
    private again = false;
    private address = '';

    connect(): void {
        this.address = pageAddress();
        this.coach = new Coach(this.coachTarget);
        this.start = puzzleStart(this.puzzleValue);
        const saved = isReturning() ? recall<SavedPuzzle>('puzzle', this.address) : null;
        const back = saved?.id === this.puzzleValue.id ? saved : null;
        this.arrows = new BoardArrows(this.arrowsTarget, () => this.puzzle?.board.ground);
        this.puzzle = this.mount(back ?? undefined);
        if (back) {
            // As it was left: the result already sent, the same buttons, the coach's last words (in the snapshot).
            this.recorded = back.recorded;
            this.hints = back.hints;
            this.found = back.found ?? 0;
            this.explaining = back.explaining ?? false;
            this.again = back.again ?? false;
            if (back.verdict) this.finish(back.verdict);
            if (back.state !== 'done') {
                this.show(back.state);
                if (back.verdict) this.showTrait();
            }
        } else {
            this.coach.say(lines().puzzleStart());
        }
        this.renderView();
    }

    disconnect(): void {
        if (this.puzzle) {
            const state = (this.element.dataset.state ?? 'playing') as State;
            remember('puzzle', {
                id: this.puzzleValue.id, line: this.puzzle.line.slice(0, this.puzzle.wrongMove ? -1 : undefined), wrong: this.puzzle.wrongMove,
                shown: this.puzzle.shown, movable: state === 'playing', state, recorded: this.recorded, hints: this.hints,
                verdict: this.verdict, found: this.found, explaining: this.explaining, again: this.again,
            } satisfies SavedPuzzle, this.address);
        }
        this.stage?.close();
        this.puzzle?.destroy();
        this.engine?.terminate();
        this.engine = null;
    }

    /** The puzzle on the board: from the start, or as it was left (back from the explorer). */
    private mount(replay?: SavedPuzzle): PuzzleBoard {
        const puzzle = new PuzzleBoard(this.boardTarget, this.start.fen, this.start.moves, {
            onCorrect: (progress) => {
                this.found = progress.found;
                this.hints = 0;
                this.coach.say(lines().puzzleCorrect(), { delay: REACTION_DELAY });
            },
            onWrong: (uci) => {
                this.coach.say(lines().puzzleWrong(), { delay: REACTION_DELAY });
                this.show('failed');
                void this.refute(uci);
                void this.record(false);
            },
            onSolved: () => {
                const clean = !this.puzzle.session.wasHelped();
                this.found = this.puzzle.session.progress.total;
                if (this.again) {
                    // Done again: it is said, the first verdict stays.
                    this.coach.say(this.withThemes(lines().puzzleAgain(clean)), { delay: REACTION_DELAY });
                    this.finish(this.verdict ?? 'shown');
                    return;
                }
                this.coach.say(this.withThemes(this.withRule(lines().puzzleSolved(clean))), { delay: REACTION_DELAY });
                if (clean) window.setTimeout(() => confetti(40), REWARD_DELAY);
                this.finish(clean ? 'solved' : 'helped');
                void this.record(true);
            },
            onView: () => this.renderView(),
        }, replay ? { replay } : {});
        this.stage = new SceneBoard(puzzle.board, this.arrows, ({ move }, seen) => {
            if (move && seen) feedback().play(moveCue(move));
        });
        return puzzle;
    }

    /**
     * What the wrong move allows, told as the review of a game would and played out on the board (domain/coach/Again.ts); when
     * the only thing to say of it is the move to find, where to look.
     */
    private async refute(wrong: Uci): Promise<void> {
        const { puzzle } = this;
        const again = Again.of(missedIn(this.start, puzzle.played, wrong), { ...this.voice, varied: true });
        // Tried again, or the solution asked for, meanwhile: it is not wanted any more.
        const wanted = () => this.element.isConnected && this.puzzle === puzzle && puzzle.wrongMove === wrong && this.element.dataset.state === 'failed';
        const { holds, shown, moment } = await judged(again, wrong, probing(() => (this.engine ??= new StockfishEngine()), wanted));
        if (!wanted()) return;
        puzzle.view(puzzle.line.length);
        if (!shown || !moment || holds) {
            const text = again.ask(false)?.wrong(wrong);
            if (text) this.coach.say(musing(text), { titleHtml: headline('Cherche encore') });
            return;
        }
        const { before, lan } = again.played;
        const { way, stops, pages } = refutation(playedOn({ fen: before, last: null }, [lan])[1]!.move!, shown, moment);
        this.stage.open(way, stops, 0);
        this.coach.sayParts(pages, { animate: true, onPart: (index) => this.stage.turnTo(index) });
    }

    /**
     * Help with the move to find, one step at a time, as in the review: what there is to find, where to look, the piece that
     * plays; at last, the move's arrow. Each counts as help.
     */
    hint(): void {
        const hint = puzzleHints(this.start, this.puzzle.played, this.puzzleValue.themes ?? [], this.voice)[this.hints];
        if (!hint) {
            this.puzzle.pointOut();
            this.coach.say(lines().puzzleArrow());
            return;
        }
        this.hints++;
        this.puzzle.hint(hint.marks);
        this.coach.say(musing(hint.text));
    }

    retry(): void {
        this.stage.close();
        this.puzzle.retry();
        this.show('playing');
        this.showTrait();
        this.coach.say(lines().puzzleRetry());
    }

    /** « Refaire », once it is over: the puzzle again from the opponent's move, for learning (the result is kept). */
    restart(): void {
        this.stage.close();
        this.puzzle.destroy();
        this.again = true;
        this.explaining = false;
        this.hints = 0;
        this.found = 0;
        this.arrows.clear();
        this.puzzle = this.mount();
        this.show('playing');
        this.showTrait();
        this.coach.say(lines().puzzleRetry());
        this.renderView();
    }

    async solution(): Promise<void> {
        this.stage.close();
        this.finish('shown');
        this.coach.say(this.withThemes(lines().puzzleSolution()));
        if (!this.recorded) void this.record(false);
        await this.puzzle.showSolution();
    }

    /**
     * « Comprendre »: the coach walks through the solution from the opponent's move, a move at each tap, then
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

    /** One move back, to look at the opponent's move again; once it is over, each move is told. */
    back(): void {
        this.leaveScene();
        this.explainWhenOver();
        this.puzzle.back();
    }

    forward(): void {
        this.leaveScene();
        this.explainWhenOver();
        this.puzzle.forward();
    }

    /** The moves played again: the board is no longer the coach's. */
    private leaveScene(): void {
        this.stage.leave();
        this.stage.close();
    }

    private explainWhenOver(): void {
        if (this.element.dataset.state === 'done') this.explaining = true;
    }

    /** The coach's reading of the puzzle, worked out once (domain/coach/PuzzleCoach.ts). */
    private read(): PuzzleReading {
        this.reading ??= readPuzzle(this.start.fen, this.start.moves, this.puzzleValue.themes ?? [], this.level, playerSettings().coach);
        return this.reading;
    }

    /** Whom the coach speaks to, and which one speaks. */
    private get voice(): Voice {
        return { viewer: this.puzzle.session.playerColor, level: this.level, coach: playerSettings().coach };
    }

    private get level(): Level {
        const { level, rating } = this.readerValue;
        return LEVELS.includes(level as Level) ? (level as Level) : levelOf(rating ?? this.puzzleValue.rating);
    }

    /** The praise, then what to take from it to the next game: the rule of the review, for the same idea. */
    private withRule(line: Line): Line {
        const { rule } = this.read();
        return rule ? { ...line, text: `${lines().FOUND} ${lessonText(rule, playerSettings())}` } : line;
    }

    /** A move played or another position shown: the arrows, the pips, the walk-through. */
    private renderView(): void {
        this.renderMoves();
        this.renderExplanation();
    }

    /** Walking through the solution: the coach's word and drawings on the position shown. */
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

    /**
     * The coach's word at the end, and under it the puzzle's themes, each a way to more puzzles of the same: they would
     * have given it away before.
     */
    private withThemes(line: Line): Line {
        if (!this.themesValue.length) return line;
        const chips = this.themesValue.map((theme) => `<a class="coach-chip" data-kind="${theme.kind}" href="${escapeHtml(theme.url)}" title="${escapeHtml(theme.description)}">${escapeHtml(theme.name)}</a>`);
        return { ...line, text: `${line.text} <span class="coach-chips">${chips.join(' ')}</span>` };
    }

    /** The puzzle is over: the verdict at the top of the bubble, the themes under the board, the level under the header. */
    private finish(verdict: Verdict): void {
        this.verdict = verdict;
        this.show('done');
        // The coach's line comes with its own delay: only the top of the bubble changes here, in the verdict's colour.
        delete this.coachTarget.dataset.trait;
        this.coachTarget.dataset.verdict = verdict;
        this.setTitle(VERDICT[verdict]);
    }

    /** Who has the move, at the top of the bubble again (the puzzle done again). */
    private showTrait(): void {
        const color = this.puzzle.session.playerColor;
        this.coachTarget.dataset.trait = color;
        delete this.coachTarget.dataset.verdict;
        const title = this.coachTarget.querySelector<HTMLElement>('.coach-title');
        if (title) title.innerHTML = `<span class="trait-piece piece-img king ${color}" aria-hidden="true"></span>${escapeHtml(puzzleTrait(color))}`;
    }

    private setTitle(text: string): void {
        const title = this.coachTarget.querySelector<HTMLElement>('.coach-title');
        if (title) title.textContent = text;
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
     * The arrows, as far as the moves go, and the loupe's link: the whole line in the explorer, at the
     * position shown, the explorer leading back here.
     */
    private renderMoves(): void {
        const { session } = this.puzzle;
        const line = this.puzzle.line;
        const chess = new Chess(session.fen);
        line.forEach((uci) => chess.move(parseUci(uci)));
        const shown = this.puzzle.shown;
        showSteps(this.backButtonTarget, this.forwardButtonTarget, shown, line.length);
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
            this.renderXp(answer.reward);
            // After a miss, the coach is explaining it: the streak in the header says it is over.
            const word = solved ? lines().puzzleStreakLine(answer.streak) : null;
            if (word) this.coach.say(this.withThemes(word), { delay: STREAK_DELAY });
            // The reward comes last, once the coach has spoken.
            window.setTimeout(() => celebrate(answer.reward, { later: true }), Math.max(0, REWARD_DELAY - (performance.now() - verdictAt)));
        } catch (error) {
            toast(error instanceof Error ? error.message : 'Le résultat n’a pas été enregistré.', 'error');
        }
    }

    /** The streak in the header: one more (a bump), or back to nothing (a shake, then it goes). */
    private renderStreak(streak: PuzzleStreak): void {
        if (!streak.counted) return;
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

    /** The XP won fills the gauge under the board (over the top: the next level, the gauge starting again). */
    private renderXp(reward: Reward): void {
        if (!reward.xp || !reward.level || !this.hasXpBarTarget) return;
        const { number, into, need } = reward.level;
        window.setTimeout(() => {
            this.levelNumberTargets.forEach((target) => (target.textContent = String(number)));
            this.xpTextTarget.textContent = into.toLocaleString('fr-FR');
            this.xpNeedTarget.textContent = need.toLocaleString('fr-FR');
            this.xpBarTarget.style.width = `${Math.round((into / need) * 100)}%`;
            this.xpBarTarget.closest('.puzzle-panel')?.classList.add('is-gaining');
        }, REWARD_DELAY);
    }

    private show(which: State): void {
        this.element.dataset.state = which;
        this.playingTarget.hidden = which !== 'playing';
        this.failedTarget.hidden = which !== 'failed';
        this.doneTarget.hidden = which !== 'done';
        this.exploreTarget.hidden = which === 'playing';
    }
}
