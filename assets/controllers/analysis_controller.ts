import { showSteps } from '../chess/ui/steps.ts';
import { Controller } from '@hotwired/stimulus';
import { cache, visit } from '@hotwired/turbo';
import { Chess, type Move, type Square as ChessSquare } from 'chess.js';
import { BoardView } from '../chess/ui/BoardView.ts';
import { frenchSan, renderMoveList } from '../chess/ui/MoveList.ts';
import { renderMoveTable } from '../chess/ui/MoveTable.ts';
import { toWhitePov } from '../chess/ui/EvalBar.ts';
import { StockfishEngine } from '../chess/infrastructure/StockfishEngine.ts';
import { LichessData, pieceCount, type ExplorerResult } from '../chess/infrastructure/LichessData.ts';
import { gameAccuracy, isError, isRecapture, LABELS, review, type MoveClass, type PositionEval, type ReviewedPly } from '../chess/domain/Review.ts';
import { classBadge, frenchEval } from '../chess/ui/ClassBadge.ts';
import { MomentCards, noMoment, progress, ruleCard, type Stop as MomentStop } from '../chess/ui/Moments.ts';
import { keepSeenStops, seenStops } from '../chess/ui/seenStops.ts';
import { keepers, type Moment } from '../chess/domain/coach/Journey.ts';
import { trainingFor } from '../chess/domain/coach/Lessons.ts';
import type { Quiz } from '../chess/domain/coach/Quiz.ts';
import { explainMove } from '../chess/domain/Insight.ts';
import { Again, type Tried } from '../chess/domain/coach/Again.ts';
import { gameIdea } from '../chess/domain/coach/PuzzleCoach.ts';
import type { Demonstration, Question } from '../chess/domain/coach/Demonstration.ts';
import { investigate, keepSeconds, type LineSearch, type PlyEvidence, type ProbeLine } from '../chess/domain/coach/Evidence.ts';
import { type CoachedPly, type CoachOptions, GameCoach } from '../chess/domain/coach/GameCoach.ts';
import { drawnAt } from '../chess/domain/coach/Variants.ts';
import { type Level, LEVELS, levelOf } from '../chess/domain/coach/Pedagogy.ts';
import type { Scene } from '../chess/domain/coach/Staging.ts';
import { freeCorner } from '../chess/ui/arrowGeometry.ts';
import { BoardArrows } from '../chess/ui/BoardArrows.ts';
import { QuizBoard } from '../chess/ui/QuizBoard.ts';
import { SceneBoard, type Shown } from '../chess/ui/SceneBoard.ts';
import { headline, judged, manner, notThatOne, pagesOf, placeOn, playedOn, probing, refutation, staged, TAKEN_BACK } from '../chess/ui/Telling.ts';
import {
    classCount, colorOfPly, estimateSeconds, formatDuration, phaseReport, phaseStarts, SHOWN_CLASSES, suggestedTheme,
    type PhaseStarts, type ReportPly,
} from '../chess/domain/GameReport.ts';
import { formatEvaluation, winPercent } from '../chess/domain/WinningChances.ts';
import { type Color, type Evaluation, turnOf, type Uci } from '../chess/domain/types.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, confetti, type Reward } from '../chess/ui/Celebration.ts';
import { toast } from '../chess/ui/Toast.ts';
import { isReturning, pageAddress, recall, remember } from '../chess/ui/history.ts';
import { Coach, type CoachPart, lines, type PartsOptions, REACTION_DELAY, type SayOptions } from '../chess/ui/Coach.ts';
import { escapeHtml, type Line, momentsText, moveHeadline, type MoveScene, moveScenes } from '../chess/domain/Speech.ts';
import { openSheet } from '../chess/ui/sheets.ts';

/**
 * The analysis screen. For a game: its report first (the result, the coach's verdict, the accuracies, the
 * curve, the key moments, the moves by class, what to do next), computed in the browser with Stockfish
 * the first time; then the review move by move, each move commented by the coach with its badge on the
 * board, the engine, the opening explorer and the tablebase. For a position or a PGN: the free analysis.
 *
 * The board never changes size nor place (review.css): the report is a view laid over it, the coach speaks
 * in a slot of fixed height, and every strip around the board has its own.
 */
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** The evaluation of the starting position (as the engine sees it), for the first move's swing. */
const START_EVAL = { cp: 20, mate: null };

const ORDINALS: readonly string[] = ['', '', 'Deuxième', 'Troisième', 'Quatrième', 'Cinquième', 'Sixième', 'Septième', 'Huitième', 'Neuvième', 'Dixième'];
const LEVEL_NAMES: Record<Level, string> = { debutant: 'débutant', intermediaire: 'intermédiaire', confirme: 'confirmé' };
/** The wide screen of review.css: the options beside the board. */
const WIDE = '(min-width: 960px) and (min-height: 600px)';
/** The height of the row of the two questions (review.css), and the least the rule needs under it (px). */
const QUESTIONS = 56;
const RULE = 72;
/** How far the free analysis plays the engine's best line on, in moves (plies). */
const LINE_LENGTH = 8;
/** The share of the review's progress bar for the evaluations; the rest is for the lines that explain them. */
const SEARCH_SHARE = 80;

/** The timings of the report's reveal and of the review (ms). */
const TIMING = { coach: REACTION_DELAY, ring: 900, ringLight: 600, ringGap: 120, later: 450, celebrate: 2400, holdDelay: 380, holdRepeat: 110, playStep: 700 };

type Accuracy = { white?: number | null; black?: number | null };

/** « À toi »: a move of the player's own to find again, by its ply. */
interface Attempt {
    ply: number;
    /** Who judges the moves tried, and the engine as long as the try lasts. */
    again: Again;
    search: LineSearch;
    /** Waiting for a move, looking at one, showing what a wrong one allows. */
    state: 'open' | 'checking' | 'refuted';
    /** That move, until it is taken back, and the evaluation it leads to. */
    tried: Move | null;
    worth?: Tried['worth'];
}

type View = 'summary' | 'review';
type State = 'offer' | 'progress' | 'done' | 'error';

/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['board', 'frame', 'badges', 'arrows', 'bestButton', 'previousButton', 'questions', 'questionButton', 'retryButton', 'nextHint', 'evalBar', 'moves', 'lines', 'topLines', 'engineToggle', 'engineStatus', 'explorer', 'explorerTab', 'tablebase',
        'panelTab', 'panelBody', 'panelArea', 'panelCard', 'moveCard', 'miniGraph', 'coach', 'viewTab', 'reviewView', 'summaryView', 'summaryScroll',
        'graph', 'readout', 'readoutText', 'readoutGo', 'phases', 'accuracyHint', 'moments', 'momentsTitle', 'keepers', 'levelName', 'levelSheet', 'rule', 'progressBar', 'tryLabel', 'dockLabel', 'train', 'trainLabel', 'classBars', 'classTable',
        'nextMistakes', 'nextMistakesText', 'nextTheme', 'nextThemeTitle', 'nextThemeText', 'rerunButton', 'nextButton',
        'estimate', 'progress', 'progressFill', 'progressValue', 'progressText', 'fenInput', 'pgnInput', 'importSheet'];
    static values = { pgn: String, fen: String, orientation: String, analysis: Array, accuracy: Object, saveUrl: String, player: String, result: String, names: Object, autoReview: Boolean, explorerUrl: String, ply: { type: Number, default: -1 }, rating: Number, level: String, levelUrl: String, habits: Object };

    declare readonly boardTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly badgesTarget: HTMLElement;
    declare readonly arrowsTarget: HTMLElement;
    /** The free analysis's: the engine's best line from here. */
    declare readonly bestButtonTarget: HTMLButtonElement;
    declare readonly hasBestButtonTarget: boolean;
    declare readonly nextButtonTarget: HTMLButtonElement;
    /** The free analysis's arrow back, beside « next » in the bar (templates/_ui/game.html.twig, « steps »). */
    declare readonly previousButtonTarget: HTMLButtonElement;
    declare readonly hasPreviousButtonTarget: boolean;
    declare readonly nextHintTarget: HTMLElement;
    declare readonly hasNextHintTarget: boolean;
    /** « Pourquoi ? » and « Que jouer ? », in a row of their own. */
    declare readonly questionsTarget: HTMLElement;
    declare readonly questionButtonTargets: HTMLButtonElement[];
    /** « À toi ». */
    declare readonly retryButtonTarget: HTMLButtonElement;
    declare readonly hasRetryButtonTarget: boolean;
    declare readonly topLinesTarget: HTMLElement;
    declare readonly hasTopLinesTarget: boolean;
    declare readonly explorerUrlValue: string;
    /** The ply to show first (the position the loupe was opened on), or -1. */
    declare readonly plyValue: number;
    declare readonly evalBarTarget: HTMLElement;
    declare readonly movesTarget: HTMLElement;
    declare readonly linesTarget: HTMLElement;
    declare readonly engineToggleTarget: HTMLInputElement;
    declare readonly engineStatusTarget: HTMLElement;
    declare readonly explorerTarget: HTMLElement;
    declare readonly tablebaseTarget: HTMLElement;
    declare readonly panelTabTargets: HTMLButtonElement[];
    declare readonly panelBodyTargets: HTMLElement[];
    declare readonly panelAreaTarget: HTMLElement;
    declare readonly hasMoveCardTarget: boolean;
    declare readonly moveCardTarget: HTMLElement;
    declare readonly miniGraphTarget: HTMLElement;
    declare readonly hasCoachTarget: boolean;
    declare readonly coachTarget: HTMLElement;
    declare readonly viewTabTargets: HTMLButtonElement[];
    declare readonly hasSummaryViewTarget: boolean;
    declare readonly summaryViewTarget: HTMLElement;
    declare readonly summaryScrollTarget: HTMLElement;
    declare readonly hasSummaryScrollTarget: boolean;
    declare readonly graphTarget: HTMLElement;
    declare readonly readoutTextTarget: HTMLElement;
    declare readonly readoutGoTarget: HTMLButtonElement;
    declare readonly phasesTarget: HTMLElement;
    declare readonly accuracyHintTarget: HTMLElement;
    declare readonly momentsTarget: HTMLElement;
    declare readonly momentsTitleTarget: HTMLElement;
    /** The two rules of the game, once its stops have been gone through. */
    declare readonly keepersTarget: HTMLElement;
    declare readonly levelNameTarget: HTMLElement;
    declare readonly levelSheetTarget: HTMLDialogElement;
    /** Under the board: the stop, then its rule. */
    declare readonly ruleTarget: HTMLElement;
    declare readonly progressBarTarget: HTMLElement;
    declare readonly tryLabelTarget: HTMLElement;
    declare readonly dockLabelTarget: HTMLElement;
    declare readonly hasTrainTarget: boolean;
    /** Puzzles on the mistake of the game, once it has been gone through. */
    declare readonly trainTarget: HTMLAnchorElement;
    declare readonly trainLabelTarget: HTMLElement;
    declare readonly classBarsTarget: HTMLElement;
    declare readonly classTableTarget: HTMLElement;
    declare readonly hasNextMistakesTarget: boolean;
    declare readonly nextMistakesTarget: HTMLAnchorElement;
    declare readonly nextMistakesTextTarget: HTMLElement;
    declare readonly hasNextThemeTarget: boolean;
    declare readonly nextThemeTarget: HTMLAnchorElement;
    declare readonly nextThemeTitleTarget: HTMLElement;
    declare readonly nextThemeTextTarget: HTMLElement;
    declare readonly rerunButtonTargets: HTMLButtonElement[];
    declare readonly hasEstimateTarget: boolean;
    declare readonly estimateTarget: HTMLElement;
    declare readonly progressTarget: HTMLElement;
    declare readonly progressFillTarget: HTMLElement;
    declare readonly progressValueTarget: HTMLElement;
    declare readonly progressTextTarget: HTMLElement;
    declare readonly fenInputTarget: HTMLInputElement;
    declare readonly pgnInputTarget: HTMLTextAreaElement;
    declare readonly importSheetTarget: HTMLDialogElement;
    declare readonly pgnValue: string;
    declare readonly fenValue: string;
    declare readonly orientationValue: Color;
    declare readonly analysisValue: ReportPly[];
    declare readonly accuracyValue: Accuracy;
    declare readonly saveUrlValue: string;
    declare readonly autoReviewValue: boolean;
    declare readonly playerValue: string; // the reviewed player's colour ("white"/"black"), or "" for a free analysis
    declare readonly resultValue: string;
    declare readonly ratingValue: number; // the reviewed player's rating then, 0 if unknown (the coach speaks to their level)
    declare levelValue: string; // the level the reader says is theirs, "" if they never did
    declare readonly levelUrlValue: string;
    declare readonly namesValue: { me?: string; opponent?: string };
    /** How many times over the month before this game the player has made each mistake (App\Repository\MistakeRepository). */
    declare readonly habitsValue: Record<string, number>;

    private board!: BoardView;
    private arrows!: BoardArrows;
    /** The scenes of the move shown, and the board that turns to each. */
    private scenes: MoveScene[] = [];
    private stage!: SceneBoard;
    /** His answer to a question about that move, as long as it is on the board; `found`: the move was found by the player. */
    private answer: (Demonstration & { found: Move | null }) | null = null;
    private lineId = 0;
    /** The stop shown (its place on the way, domain/coach/Journey.ts), or null between two of them. */
    private stopAt: number | null = null;
    /** The question asked at that stop. */
    private quiz: QuizBoard | null = null;
    /** What has been shown of the stop. */
    private readonly shownThere = new Set<Question>();
    /** The stops gone through to their rule. */
    private readonly passed = new Set<number>();
    /** They all had been when the page was opened. */
    private overBefore = false;
    /** Whether the rule of the stop shown is on its card. */
    private ruled = false;
    private cards: MomentCards | null = null;
    private coach: Coach | null = null;
    private engine: StockfishEngine | null = null;
    private lichessData!: LichessData;
    /** The line on the board: the starting position, then the moves (the game's, then a variation's). */
    private startFen = START;
    private moves: Move[] = [];
    /** The game itself: the moves played, which a variation never replaces. */
    private gameMoves: Move[] = [];
    /** Where a variation leaves the game (the ply it starts from), or null on the game's own line. */
    private variationFrom: number | null = null;
    private engineBeforeVariation = false;
    private current = 0; // the ply shown (0: the start)
    private address = ''; // the page's, to note where the review was left (chess/ui/history.ts)
    /** What has just been said of a move, but for the rule that may follow it (lastWord). */
    private words: CoachPart[] | null = null;
    private path = ''; // the same without its query: the game's, to note the stops gone through (chess/ui/seenStops.ts)
    private reviewed: CoachedPly[] | null = null;
    /** The coach's reading of the review (domain/coach), for the review it was made from. */
    private coachCache: { for: CoachedPly[]; coach: GameCoach | null } | null = null;
    private accuracy: Accuracy = {};
    private phases: PhaseStarts = { middlegame: null, endgame: null };
    private explorerDb: 'masters' | 'lichess' = 'lichess';
    private panelShown = 'engine';
    private searchId = 0;
    private reviewing = false;
    private viewShown: View = 'review';
    /** Whether the line is still the game's own (a review is saved only then). */
    private pristine = true;
    private commentTimer = 0;
    private holdTimer = 0;
    /** « Suivant » playing the moves one by one up to a moment: where it stops, and its timer. */
    private playTarget: number | null = null;
    private playTimer = 0;
    /** The engine's best move from the position on the board. */
    private engineMove: Uci | null = null;
    /** « À toi »: the player's move to find again. */
    private retrying: Attempt | null = null;
    private held = false;
    private selected: number | null = null;
    private timers: number[] = [];
    private resizeObserver: ResizeObserver | null = null;
    private verdictSaid = false;
    private verdict: Line | null = null;
    /** Where the coach stands in the review, over the board: the report takes it into its page (placeCoach()). */
    private coachSlot: Comment | null = null;

    connect(): void {
        this.address = pageAddress();
        this.path = window.location.pathname;
        const token = document.querySelector<HTMLMetaElement>('meta[name="lichess-token"]')?.content ?? null;
        this.lichessData = new LichessData(token);
        this.load(this.pgnValue, this.fenValue);
        this.gameMoves = this.moves;
        if (this.hasCoachTarget) {
            this.coachSlot = document.createComment(' coach ');
            this.coachTarget.before(this.coachSlot);
            this.coach = new Coach(this.coachTarget);
        }
        this.board = new BoardView(this.boardTarget, {
            fen: this.fenAt(this.current),
            orientation: this.orientationValue || 'white',
            movable: 'both',
            settings: playerSettings(),
            onMove: (_uci, move) => this.onMove(move),
            onTouch: (square) => this.touched(square),
        });
        this.arrows = new BoardArrows(this.arrowsTarget, () => this.board.ground);
        this.stage = new SceneBoard(this.board, this.arrows, (shown, seen) => this.restaged(shown, seen));
        if (this.analysisValue.length && this.analysisValue.length <= this.moves.length) {
            this.reviewed = this.analysisValue;
            this.accuracy = this.accuracyValue;
        }
        this.phases = phaseStarts([this.startFen, ...this.gameMoves.map((m) => m.after)]);
        // The engine runs by itself on a free analysis; on a game, the coach's review comes first.
        this.engineToggleTarget.checked = !this.isGame;
        this.selectPanel('engine');
        this.element.addEventListener('keydown', this.onKey);
        // A phone: the options open over the board; a wide screen shows them beside it (layout()).
        this.resizeObserver = new ResizeObserver(() => this.layout());
        this.resizeObserver.observe(this.element);
        // The room under the board also changes with the coach over it, who is in the page of the report at first.
        this.resizeObserver.observe(this.panelAreaTarget.parentElement!);
        // A touch on the board closes the panel opened over it.
        this.frameTarget.addEventListener('pointerdown', () => this.closePanel());
        if (this.hasSummaryViewTarget) this.resizeObserver.observe(this.graphTarget);

        this.viewShown = this.isGame ? 'summary' : 'review';
        this.show(this.current, true, false);
        if (!this.isGame) {
            this.viewShown = 'review';
            return;
        }
        this.setView('summary', false);
        const seen = seenStops(this.path);
        this.moments.forEach(({ index }, i) => seen.includes(index) && this.passed.add(i));
        this.overBefore = this.journeyDone;
        // Back from the explorer (the loupe) or another page: the review where it was left.
        const left = isReturning() ? recall<{ view: View; ply: number }>('review') : null;
        if (this.reviewed && left?.view === 'review') {
            this.setState('done');
            this.renderSummary('light');
            this.show(Math.min(left.ply, this.gameMoves.length), true, false);
            this.setView('review', false);
        } else if (this.reviewed) {
            this.setState('done');
            this.renderSummary('light');
        } else if (this.autoReviewValue && this.moves.length) {
            void this.runReview();
        } else {
            this.setState('offer');
            const estimate = formatDuration(estimateSeconds(this.moves.length + 1));
            if (this.hasEstimateTarget) this.estimateTarget.textContent = `≈ ${estimate}`;
            this.speak(lines().reviewOffer(estimate), this.plainTitle('Analyse de la partie'), { animate: false });
        }
    }

    disconnect(): void {
        if (this.isGame) remember('review', { view: this.viewShown, ply: this.moves === this.gameMoves ? this.current : 0 }, this.address);
        this.engine?.terminate();
        this.stage?.close();
        this.board?.destroy();
        this.cards?.destroy();
        this.resizeObserver?.disconnect();
        this.timers.forEach((t) => window.clearTimeout(t));
        window.clearTimeout(this.commentTimer);
        window.clearTimeout(this.holdTimer);
        window.clearTimeout(this.playTimer);
        this.element.removeEventListener('keydown', this.onKey);
    }

    /**
     * The coach at the top of the report, a part of its page that scrolls away with it; in the review, in its place
     * over the board, which never moves.
     */
    private placeCoach(view: View): void {
        if (!this.hasCoachTarget || !this.hasSummaryScrollTarget || !this.coachSlot) return;
        if (view === 'summary') this.summaryScrollTarget.prepend(this.coachTarget);
        else this.coachSlot.after(this.coachTarget);
    }

    /** The free analysis's layout (eval bar and engine lines over the board, score sheet, toolbar). */
    private get isBoardLayout(): boolean {
        return this.element.dataset.layout === 'board';
    }

    private get isGame(): boolean {
        return this.playerValue !== '';
    }

    private get player(): Color {
        return this.playerValue === 'black' ? 'black' : 'white';
    }

    private get firstColor(): Color {
        return this.startFen.split(' ')[1] === 'b' ? 'black' : 'white';
    }

    // —— The two views: the report and the review ——

    view(event: Event): void {
        const view = (event.currentTarget as HTMLElement).dataset.view === 'summary' ? 'summary' : 'review';
        if (view === this.viewShown) return;
        feedback().play('select');
        this.setView(view);
    }

    /** From the report to the first stop not seen yet; once they all are, to the first one again. */
    startReview(): void {
        this.leaveVariation();
        if (!this.moments.length) {
            this.show(0, true, false);
            this.setView('review');
            return;
        }
        const next = this.moments.findIndex((_, i) => !this.passed.has(i));
        this.setView('review', false);
        this.goThrough(Math.max(0, next));
    }

    /** A stop, from its card in the report. */
    openStop(event: Event): void {
        this.setView('review', false);
        this.goThrough(Number((event.currentTarget as HTMLElement).dataset.stop ?? 0));
    }

    openAtSelection(): void {
        if (this.selected === null) return;
        this.leaveVariation();
        this.show(this.selected, true, false);
        this.setView('review');
    }

    private setView(view: View, speak = true): void {
        this.viewShown = view;
        this.element.dataset.view = view;
        this.viewTabTargets.forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.view === view)));
        this.placeCoach(view);
        if (view === 'review') {
            this.closePanel();
            this.element.focus({ preventScroll: true });
            if (speak && (this.asking || this.retrying)) this.askOn();
            else if (speak) this.renderComment(0);
        } else {
            this.takeBack();
            window.clearTimeout(this.commentTimer);
            this.coach?.silence();
            if (speak) this.sayVerdict(false);
        }
    }

    private setState(state: State): void {
        this.element.dataset.state = state;
    }

    // —— Navigation ——

    first(): void { this.show(0); }
    last(): void { this.show(this.moves.length); }

    previous(): void {
        if (this.consumeHold()) return;
        this.show(Math.max(0, this.current - 1));
    }

    next(): void {
        if (this.consumeHold()) return;
        this.show(Math.min(this.moves.length, this.current + 1));
    }

    /**
     * « Suivant »: what the coach is showing, up to its end; then the moves, played one by one, slowly enough to follow the game,
     * up to the next moment where he has something to say (a slip, a feat); else the next move. Tapped again while the moves
     * go by, it goes straight to that moment.
     */
    nextMoment(): void {
        if (this.playTarget !== null) {
            const target = this.playTarget;
            this.stopPlayback();
            const to = this.nextOnTheWay();
            if (to !== null) this.goThrough(to);
            else this.show(target);
            return;
        }
        if (this.goesOn) {
            if (!this.stage.finish()) this.coach?.next();
            return;
        }
        if (this.asking) {
            this.giveUp();
            return;
        }
        const step = this.nextStep();
        if (step) {
            this.showAnswer(this.answerTo(step)!);
            return;
        }
        const target = this.nextStop();
        if (target === null) {
            if (this.moments.length) this.finishJourney();
            return;
        }
        const to = this.nextOnTheWay();
        const arrive = () => (to !== null ? this.goThrough(to) : this.show(target));
        if (target <= this.current + 1) {
            arrive();
            return;
        }
        this.playTarget = target;
        this.element.classList.add('is-playing');
        window.clearTimeout(this.commentTimer);
        this.speak({ text: `Regarde la partie jusqu’à <strong>${escapeHtml(this.moveName(target - 1))}</strong>…`, mood: 'think' }, this.plainTitle('La partie défile'), { animate: false });
        this.renderActions();
        const run = () => {
            if (this.playTarget === null) return;
            const ply = this.current + 1;
            if (ply >= target) {
                this.stopPlayback();
                arrive();
                return;
            }
            this.show(ply, true, true, true);
            this.playTimer = window.setTimeout(run, TIMING.playStep);
        };
        run();
    }

    /** Whether the coach has not finished what he is showing: a stop, an answer, or what a wrong move allows. */
    private get goesOn(): boolean {
        const told = this.retrying?.state === 'refuted' || (!this.asking && (!!this.answer || this.stopAt !== null));
        return told && (this.stage.walking || !!this.coach?.more);
    }

    /** Whether a question waits for its answer. */
    private get asking(): boolean {
        return !!this.quiz && !this.quiz.over;
    }

    private stopPlayback(): void {
        if (this.playTarget === null) return;
        window.clearTimeout(this.playTimer);
        this.playTarget = null;
        this.element.classList.remove('is-playing');
    }

    private nextStop(): number | null {
        if (this.variationFrom !== null || !this.reviewed || !this.isGame || !this.moments.length) return this.current < this.moves.length ? this.current + 1 : null;
        const next = this.nextOnTheWay();
        return next === null ? null : this.boardOf(this.moments[next]!);
    }

    // —— The way through the game: its stops (domain/coach/Journey.ts) ——

    private get moments(): readonly Moment[] {
        return (this.isGame && this.gameCoach()?.moments) || [];
    }

    private get moment(): Moment | null {
        return this.stopAt === null ? null : this.moments[this.stopAt] ?? null;
    }

    /** The ply a stop starts from: before the move when it is asked about it. */
    private boardOf({ index, quiz }: Moment): number {
        return quiz && !quiz.after.length ? index : index + 1;
    }

    /** The next stop, from the one shown or from the move shown. */
    private nextOnTheWay(): number | null {
        const next = this.stopAt !== null ? this.stopAt + 1 : this.moments.findIndex((moment) => this.boardOf(moment) >= Math.max(1, this.current));
        return next >= 0 && next < this.moments.length ? next : null;
    }

    /** What « Suivant » shows of the stop before it goes on: why, then what to play. */
    private nextStep(): Question | null {
        const { moment } = this;
        if (!moment || moment.kind === 'fine') return null;
        // The move found is what there was to play; one that is only named is left for who asks.
        const steps: Question[] = moment.quiz?.shown === 'play' ? ['play'] : moment.remedy === null ? ['why'] : ['why', 'play'];
        return steps.find((step) => !this.shownThere.has(step) && this.answerTo(step)) ?? null;
    }

    /** A stop: its question first, when there is one. */
    private goThrough(at: number): void {
        const moment = this.moments[at];
        if (!moment) return;
        this.leaveVariation();
        this.show(this.boardOf(moment), true, this.current === this.boardOf(moment) - 1);
        this.stopAt = at;
        this.shownThere.clear();
        this.ruled = false;
        if (moment.quiz) this.askQuiz(moment, moment.quiz);
        else if (moment.kind !== 'fine') this.introduce(moment);
        else this.renderComment(0);
        this.renderStop();
        this.renderActions();
    }

    /** A mistake there is no question about: the move, then « Suivant » shows why. */
    private introduce({ kind, teaser }: Moment): void {
        window.clearTimeout(this.commentTimer);
        this.stage.open([this.shown(this.current)], [{ at: 0, shapes: [] }]);
        this.speak(lines().stopIntro(escapeHtml(frenchSan(this.moves[this.current - 1]!.san)), kind === 'chance'), this.plainTitle(teaser));
    }

    private askQuiz({ index }: Moment, quiz: Quiz): void {
        if (!quiz.after.length) {
            this.startTry(index + 1, quiz);
            return;
        }
        window.clearTimeout(this.commentTimer);
        // The answer of the opponent's one has to see, played on the board.
        const way = playedOn(this.shown(this.current), quiz.after.slice(1));
        this.stage.open(way, [{ at: way.length - 1, shapes: [] }]);
        this.pose(quiz);
        this.askOn();
    }

    private pose(quiz: Quiz): void {
        this.quiz = new QuizBoard(quiz, this.board, (line, title) => this.speak(line, headline(title)));
        this.element.classList.add('is-asking');
        this.badgesTarget.replaceChildren();
        this.board.setMovable(quiz.does === 'touch' ? 'none' : quiz.side === 'w' ? 'white' : 'black');
    }

    /** What is asked, on its board: the first time, after a wrong move, or back from the report. */
    private askOn(): void {
        this.takeBack();
        if (this.asking) this.quiz!.ask();
        else this.speak(lines().retryStart(escapeHtml(frenchSan(this.gameMoves[this.current]!.san))), headline('À toi'));
        this.renderActions();
    }

    /** A square touched while the coach asks for a piece. */
    private touched(square: string): void {
        const { quiz } = this;
        if (!quiz || quiz.over || quiz.quiz.does !== 'touch' || !new Chess(this.shownFen).get(square as ChessSquare)) return;
        if (quiz.touch(square)) this.settle(square);
    }

    /** A move played on a board that is not the player's own turn: the opponent's answer, or the rest of a combination. */
    private combined(move: Move): void {
        const { quiz } = this;
        if (!quiz) return;
        const { answers, after, shown } = quiz.quiz;
        if (!quiz.play(move.lan)) {
            this.later(() => this.quiz === quiz && !quiz.over && this.board.setPosition(this.shownFen, after.at(-1) ?? null), TAKEN_BACK);
            return;
        }
        // The coach goes on from the move just found, when it is the one shown.
        const answer = shown && move.lan === answers[0] ? this.answerTo(shown) : null;
        if (answer) this.showAnswer(answer, move);
        else this.settle(move.lan);
    }

    private giveUp(): void {
        const { shown } = this.quiz?.quiz ?? {};
        const answer = shown && this.answerTo(shown);
        if (answer) this.showAnswer(answer);
        else this.settle(null);
    }

    /** The answer to a question, drawn on its board. @param found what the player has answered; null once he gives up */
    private settle(found: string | null): void {
        const { quiz } = this;
        if (!quiz) return;
        this.takeBack();
        const { way, stops, page } = quiz.answer(this.shown(this.current), quiz.quiz.after.slice(1), found);
        const here = placeOn(way, this.board.chess.fen());
        this.board.setShapes([]);
        this.endQuiz();
        this.stage.open(way, stops, here);
        this.sayWithRule([page]);
        this.renderStop();
        this.renderActions();
    }

    private endQuiz(): void {
        if (!this.quiz) return;
        this.quiz.over = true;
        this.element.classList.remove('is-asking');
        this.board.setMovable('both');
    }

    /** The way is over: the report again, with the two rules of the game once every stop has been gone through. */
    private finishJourney(): void {
        feedback().play(this.journeyDone ? 'success' : 'select');
        this.renderMoments();
        this.setView('summary');
        this.summaryScrollTarget.scrollTo({ top: 0 });
    }

    /** Under the board: the stop, then its rule; and the way, under the header. */
    private renderStop(): void {
        if (!this.isGame) return;
        const { moment } = this;
        const left = !moment && this.element.classList.contains('is-at-stop');
        this.element.classList.toggle('is-at-stop', moment !== null);
        // Hidden at a moment, the curve had no size to be drawn at.
        if (left) this.renderMiniCurve();
        this.progressBarTarget.replaceChildren(...progress(this.moments.length, this.stopAt, this.passed));
        if (moment && this.stopAt !== null) {
            const place = `Moment ${this.stopAt + 1} sur ${this.moments.length}`;
            this.ruleTarget.replaceChildren(ruleCard(moment, place, this.ruled));
        }
    }

    // —— The player's level ——

    private get level(): Level {
        const chosen = this.levelValue as Level;
        return LEVELS.includes(chosen) ? chosen : levelOf(this.isGame ? this.ratingValue : null);
    }

    openLevels(): void {
        this.levelSheetTarget.querySelectorAll<HTMLInputElement>('input').forEach((input) => (input.checked = input.value === this.level));
        openSheet(this.levelSheetTarget);
    }

    /** The level corrected by the player: the review is told again at once, and the next ones will be too. */
    chooseLevel(event: Event): void {
        this.levelValue = (event.currentTarget as HTMLInputElement).value;
        feedback().play('select');
        // The pages kept by Turbo still speak at the level before.
        postJson(this.levelUrlValue, { level: this.levelValue }).then(() => cache.clear(), () => toast('Ton niveau n’a pas été enregistré : il ne vaut que pour cette fois.', 'error'));
        this.coachCache = null;
        this.verdictSaid = false;
        this.forgetStops();
        this.show(this.current, true, false);
        this.stopAt = null;
        this.renderMoments();
        this.sayVerdict(false);
        window.setTimeout(() => this.levelSheetTarget.close(), 220);
    }

    // —— « Pourquoi ? », « Que jouer ? », « À toi » ——

    /** A question about the move shown: the coach plays the answer on the board; asked again, from the start. */
    async ask(event: Event): Promise<void> {
        const question = (event.currentTarget as HTMLElement).dataset.question as Question;
        const answer = this.answerTo(question);
        feedback().play('select');
        if (answer) this.showAnswer(answer);
        else if (question === 'play') await this.playEngineMove();
    }

    /** The answer kept with the review: the same reasons as in the bubble, at once. An older one kept none: during a try, they have been read since. */
    private answerTo(question: Question): Demonstration | null {
        const { retrying } = this;
        const at = retrying?.ply ?? this.current;
        if (this.reviewing || !this.isGame || !this.plyAt(at)) return null;
        return this.gameCoach()?.demonstrate(at - 1, question) ?? retrying?.again.demonstrate(question) ?? null;
    }

    /** @param found the move just found by the player: it is on the board already */
    private showAnswer(answer: Demonstration, found: Move | null = null): void {
        this.stopPlayback();
        window.clearTimeout(this.commentTimer);
        const at = this.retrying?.ply ?? this.current;
        const { way, stops } = staged(this.shown(at), answer);
        if (!found) this.takeBack();
        // During a try, the board is back before the move: it is played again, unless the answer starts from there.
        const here = found ? way.findIndex(({ move }) => move?.lan === found.lan) : this.retrying ? way.findIndex(({ fen }, i) => i < stops[0]!.at && fen === this.fenAt(at - 1)) : undefined;
        this.endTry();
        this.endQuiz();
        this.shownThere.add(answer.question);
        this.answer = { ...answer, found };
        if (this.current !== at) {
            this.current = at;
            this.renderMoves();
            this.renderMoveCard();
            this.renderCursor();
        }
        this.engineMove = null;
        this.board.setShapes([]);
        this.badgesTarget.replaceChildren();
        this.stage.open(way, stops, here);
        this.sayAnswer(true);
        this.renderActions();
    }

    /** The answer in the bubble, a page for each of its steps: turned, it goes on on the board. */
    private sayAnswer(animate = false): void {
        const { answer, moment } = this;
        const ply = this.plyAt(this.current);
        if (!answer || !ply) return;
        const { question, found } = answer;
        // Off the way, a mistake has the title of its verdict.
        const told = manner(moment ?? { lesson: '', remedy: null }, question, found && frenchSan(found.san));
        // Straight from the question: the move played comes first.
        const own = question === 'why' && this.quiz && !this.quiz.quiz.after.length ? `Tu as joué <strong>${escapeHtml(frenchSan(ply.san))}</strong>.` : '';
        this.sayWithRule(pagesOf(answer, this.answerTitle(answer, ply, told.title), told, told.first || own), { animate });
    }

    private sayWithRule(parts: CoachPart[], options: Pick<PartsOptions, 'animate'> = {}): void {
        this.sayParts([...parts, ...this.lastWord()], options);
        this.words = parts;
    }

    /** Where there is no room for the card under the board, the rule of a moment is the last thing said there. */
    private lastWord(): CoachPart[] {
        const { moment } = this;
        if (!moment || this.nextStep() || !this.element.classList.contains('is-ruleless')) return [];
        return [{ line: { text: moment.rule, mood: 'happy', tone: 'sun' }, titleHtml: this.plainTitle('À retenir'), colour: 'reply' }];
    }

    /** Above an answer: the verdict on the move, or whose move is shown instead; and the evaluation it leads to. */
    private answerTitle({ about, found, question }: Demonstration & { found: Move | null }, ply: ReportPly, title: string): string {
        const san = frenchSan(ply.san);
        const { moment } = this;
        if (moment) {
            const at = about === 'move' || about === 'answer' ? this.current : this.current - 1;
            // Nearly as good is not as good: the evaluation is that of the best move.
            const other = !!found && about === 'instead' && found.lan !== ply.best;
            // The sign of the move beside what it costs; not where the lines compared say it already.
            const sign = question === 'why' ? classBadge(ply.class, false).outerHTML : '';
            return `${headline(title)}${other ? '' : moment.compared.length && this.level === 'confirme' ? sign : this.shownEval(at) || sign}`;
        }
        const heads = { move: this.verdictHead(ply), instead: this.plainTitle(`À la place de ${san}`), answer: this.plainTitle('Ta réponse'), chance: this.plainTitle('L’occasion') };
        const from = about === 'instead' || about === 'chance' ? this.current - 1 : this.current;
        const evaluation = found && found.lan !== ply.best ? '' : frenchEval(this.evalAfter(from));
        return `${found ? this.plainTitle(title) : heads[about]}<span class="coach-head-eval">${evaluation}</span>`;
    }

    /** Off the review (a variation, a game not analysed yet), the engine answers « Que jouer ? »: its move, played on. */
    private async playEngineMove(): Promise<void> {
        const fen = this.shownFen;
        if (this.reviewing || new Chess(fen).isGameOver()) return;
        const id = ++this.lineId;
        let uci = this.engineMove;
        if (!uci) {
            this.setLineBusy(true);
            try {
                this.engine ??= new StockfishEngine();
                uci = (await this.engine.search(fen, { depth: 16, movetime: 1200 })).best;
            } catch {
                // Without the engine, nothing to play.
            }
            this.setLineBusy(false);
        }
        if (uci && id === this.lineId && this.element.isConnected && fen === this.shownFen) this.playUci(uci);
    }

    /**
     * « À toi »: back before one's own mistake, to find a better move, as in « Mes erreurs ». While the coach asks, the key
     * gives a hint; after a wrong move, it takes it back.
     */
    retry(): void {
        if (this.asking && this.retrying?.state !== 'refuted') {
            this.quiz!.hint();
            this.renderActions();
            return;
        }
        if (this.retrying) {
            feedback().play('select');
            this.askOn();
            return;
        }
        if (!this.retryable()) return;
        feedback().play('select');
        const { current, stopAt } = this;
        this.show(current - 1, true, false);
        this.stopAt = stopAt;
        this.renderStop();
        this.startTry(current);
    }

    /** The player's turn to look: nothing is shown on the board. @param quiz what the coach asks at a stop; else there is only the board */
    private startTry(ply: number, quiz?: Quiz): void {
        const again = Again.at(ply - 1, this.reviewed!, this.gameMoves, this.phases, this.coachOptions());
        const attempt: Attempt = { ply, again, state: 'open', tried: null, search: probing(() => (this.engine ??= new StockfishEngine()), () => this.retrying === attempt) };
        this.retrying = attempt;
        window.clearTimeout(this.commentTimer);
        this.stage.close();
        this.badgesTarget.replaceChildren();
        const asked = quiz ?? again.ask(false);
        if (asked) this.pose(asked);
        else {
            // A review older than the engine's lines has not kept them: they are asked for meanwhile, and the hints come with them.
            void again.prepare(attempt.search).then(() => {
                const later = this.retrying === attempt ? again.ask(false) : null;
                if (!later) return;
                this.pose(later);
                if (attempt.state !== 'open') this.board.setMovable('none');
                this.renderActions();
            }, () => undefined);
        }
        this.askOn();
    }

    /** A move played during a try: a good one, and what it is for; or another, and what it allows, unless that gives the move to find away. */
    private async tried(move: Move): Promise<void> {
        const attempt = this.retrying!;
        const { again } = attempt;
        attempt.state = 'checking';
        attempt.tried = move;
        this.board.setMovable('none');
        this.renderActions();
        const { holds, shown, moment, worth } = await judged(again, move.lan, attempt.search, () => attempt.tried === move && this.speak(lines().mistakeChecking(), headline(frenchSan(move.san))));
        // Left meanwhile.
        if (this.retrying !== attempt || attempt.tried !== move || !this.element.isConnected) return;
        feedback().play(holds ? 'success' : 'error');
        if (holds) {
            if (shown) this.showAnswer(shown, move);
            else {
                this.endTry();
                this.endQuiz();
                this.speak(lines().mistakeFound(), headline(lines().foundTitle(frenchSan(move.san))));
                this.renderActions();
            }
            return;
        }
        this.board.markWrong(move.lan);
        if (shown && moment) {
            const { way, stops, pages } = refutation(move, shown, moment);
            attempt.state = 'refuted';
            attempt.worth = worth;
            this.stage.open([this.shown(this.current), ...way], stops.map(({ at, shapes }) => ({ at: at + 1, shapes })), 1);
            this.sayParts(pages, { animate: true });
        } else {
            this.speak(notThatOne(move, again, this.asking ? this.quiz!.quiz : null), headline('Cherche encore'));
            this.later(() => {
                if (this.retrying !== attempt || attempt.tried !== move) return;
                this.takeBack();
                this.renderActions();
            }, TAKEN_BACK);
        }
        this.renderActions();
    }

    /** The board of a move tried, and of what it allows, is left. */
    private takeBack(): void {
        const { retrying } = this;
        if (!retrying || retrying.state === 'open') return;
        const { fen, last } = this.shown(this.current);
        retrying.state = 'open';
        retrying.tried = null;
        this.stage.close();
        this.board.setShapes([]);
        this.board.setPosition(fen, last);
        this.board.setMovable(turnOf(fen));
        this.analyse();
    }

    private endTry(): void {
        if (!this.retrying) return;
        this.retrying = null;
        this.board.setMovable('both');
    }

    private retryable(): boolean {
        const ply = this.plyAt(this.current);
        return !!ply && this.isGame && this.isMine(this.current - 1) && isError(ply.class) && !!ply.best;
    }

    /** The loupe: this position on the analysis board, to try one's own lines (on that board, its explorer). */
    openExplorer(): void {
        if (!this.isGame || !this.explorerUrlValue) {
            this.selectPanel('explorer');
            if (this.element.classList.contains('is-compact')) this.element.classList.add('is-panel-open');
            feedback().play('select');
            return;
        }
        // The whole game, shown at this move: « Suivant » goes on through the game.
        const chess = new Chess(this.startFen);
        this.moves.forEach((m) => chess.move(m.san));
        const params = new URLSearchParams({ pgn: chess.pgn(), coup: String(this.shownPly), orientation: this.board.orientation, retour: window.location.pathname });
        visit(`${this.explorerUrlValue}?${params}`);
    }

    /** The free analysis, « Meilleur coup »: the engine's best line from here, played on; what followed is replaced. */
    async playBest(): Promise<void> {
        const ply = this.plyAt(this.current);
        const better = ply?.best && ply.best !== this.moves[this.current - 1]?.lan ? ply.best : null;
        const from = better ? this.current - 1 : this.current;
        const fen = this.fenAt(from);
        if (new Chess(fen).isGameOver()) return;
        const id = ++this.lineId;
        feedback().play('select');
        this.setLineBusy(true);
        const chess = new Chess(fen);
        const line: Move[] = [];
        const add = (uci: Uci) => line.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }));
        try {
            if (better) add(better);
            this.engine ??= new StockfishEngine();
            const result = await this.engine.search(chess.fen(), { depth: 16, movetime: 1200 });
            for (const uci of (result.lines[0]?.pv ?? (result.best ? [result.best] : [])).slice(0, LINE_LENGTH - line.length)) add(uci);
        } catch {
            // Without the engine, the first move alone.
        }
        this.setLineBusy(false);
        if (id !== this.lineId || !this.element.isConnected || !line.length) return;
        this.moves = [...this.moves.slice(0, from), ...line];
        this.gameMoves = this.moves;
        this.pristine = false;
        if (this.reviewed && this.reviewed.length > from) this.reviewed = this.reviewed.slice(0, from);
        this.show(from + 1);
    }

    private setLineBusy(busy: boolean): void {
        this.element.classList.toggle('is-searching', busy);
        const button = this.hasBestButtonTarget ? this.bestButtonTarget : this.questionButtonTargets.find((b) => b.dataset.question === 'play');
        button?.setAttribute('aria-busy', String(busy));
    }

    /** The actions that depend on the move shown, and on what the coach is showing of it. */
    private renderActions(): void {
        if (!this.hasNextHintTarget) {
            // The free analysis: « Suivant » is the next move.
            this.bestButtonTarget.disabled = new Chess(this.fenAt(this.current)).isGameOver();
            if (this.hasPreviousButtonTarget) showSteps(this.previousButtonTarget, this.nextButtonTarget, this.current, this.moves.length);
            else this.nextButtonTarget.disabled = this.current >= this.moves.length;
            return;
        }
        this.renderQuestions();
        this.learn();
        if (this.goesOn) {
            this.sayNext('la suite', 'Suivant : la suite de l’explication');
            return;
        }
        if (this.asking) {
            this.sayNext('la réponse', 'Suivant : la réponse');
            return;
        }
        if (this.playTarget !== null) {
            this.nextButtonTarget.disabled = false;
            this.nextHintTarget.textContent = 'passer';
            this.nextButtonTarget.setAttribute('aria-label', `Aller directement à ${this.moveName(this.playTarget - 1)}`);
            return;
        }
        const step = this.nextStep();
        if (step) {
            // The move to find has been seen: the one played, now.
            const text = step === 'play' ? 'que jouer ?' : this.quiz ? `et ${frenchSan(this.gameMoves[this.moment!.index]!.san)} ?` : 'pourquoi ?';
            this.sayNext(text, `Suivant : ${text}`);
            return;
        }
        if (this.moments.length && this.variationFrom === null) {
            const next = this.nextOnTheWay();
            const text = next !== null ? `moment ${next + 1}` : this.moments.some((_, i) => i !== this.stopAt && !this.passed.has(i)) ? 'le bilan' : 'à retenir';
            this.sayNext(text, `Suivant : ${text}`);
            return;
        }
        this.nextButtonTarget.disabled = this.nextStop() === null;
        this.nextHintTarget.textContent = '';
        this.nextButtonTarget.setAttribute('aria-label', 'Coup suivant');
    }

    private sayNext(text: string, label: string): void {
        this.nextButtonTarget.disabled = false;
        this.nextHintTarget.textContent = text;
        this.nextButtonTarget.setAttribute('aria-label', label);
    }

    /** A stop shown to its end: its rule appears under the board. */
    private learn(): void {
        const { stopAt } = this;
        if (stopAt === null || this.ruled || this.asking || this.stage.walking || this.coach?.more || this.nextStep()) return;
        this.passed.add(stopAt);
        keepSeenStops(this.path, this.moments.flatMap(({ index }, i) => (this.passed.has(i) ? [index] : [])));
        this.ruled = true;
        this.renderStop();
    }

    /** Other moments, or others words for them: the way starts again. */
    private forgetStops(): void {
        this.passed.clear();
        this.overBefore = false;
        keepSeenStops(this.path, []);
    }

    /** Which questions the coach can answer about the move shown, the one being answered, and whether it is done. */
    private renderQuestions(): void {
        const { answer } = this;
        const over = !this.stage.walking && !this.coach?.more;
        for (const button of this.questionButtonTargets) {
            const question = button.dataset.question as Question;
            const asked = answer?.question === question;
            button.setAttribute('aria-pressed', String(asked));
            // Read to its end: it can be seen again.
            button.classList.toggle('is-read', asked && over);
            button.disabled = !asked && !this.answerTo(question) && !(question === 'play' && this.engineAnswers());
        }
        const { state } = this.retrying ?? {};
        const asking = this.asking && state !== 'refuted';
        // The hints given, there is the answer left: « Suivant ».
        this.retryButtonTarget.disabled = state === 'checking' || (asking ? !this.quiz!.hasHint : !this.retryable() && !this.retrying);
        this.retryButtonTarget.setAttribute('aria-pressed', String(!asking && state === 'open'));
        this.retryButtonTarget.classList.toggle('is-hint', asking);
        this.tryLabelTarget.textContent = asking ? 'Indice' : 'À toi';
    }

    /** Off the review, « Que jouer ? » is for the engine. */
    private engineAnswers(): boolean {
        return !this.reviewing && this.current > 0 && !this.plyAt(this.current) && !this.retrying && !new Chess(this.fenAt(this.current)).isGameOver();
    }

    /** A long press on « previous » or « next » goes on by itself, a move every 110 ms. */
    holdStart(event: PointerEvent): void {
        const step = Number((event.currentTarget as HTMLElement).dataset.step ?? 0);
        window.clearTimeout(this.holdTimer);
        this.held = false;
        this.holdTimer = window.setTimeout(() => {
            this.held = true;
            const tick = () => {
                const target = this.current + step;
                if (target < 0 || target > this.moves.length) return;
                this.show(target);
                this.holdTimer = window.setTimeout(tick, TIMING.holdRepeat);
            };
            tick();
        }, TIMING.holdDelay);
    }

    holdEnd(): void {
        window.clearTimeout(this.holdTimer);
    }

    private consumeHold(): boolean {
        if (!this.held) return false;
        this.held = false;
        return true;
    }

    flip(): void {
        this.board.flip();
        this.renderBadge(false);
        this.stage.redraw(false);
        this.renderEvalSide();
    }

    toggleEngine(): void {
        this.analyse();
    }

    panel(event: Event): void {
        this.selectPanel((event.currentTarget as HTMLElement).dataset.panel ?? 'engine');
        feedback().play('select');
    }

    openPanel(): void {
        this.element.classList.toggle('is-panel-open');
    }

    closePanel(): void {
        this.element.classList.remove('is-panel-open');
    }

    explorerSource(event: Event): void {
        this.explorerDb = (event.currentTarget as HTMLElement).dataset.db === 'masters' ? 'masters' : 'lichess';
        this.element.querySelectorAll<HTMLElement>('[data-db]').forEach((tab) => tab.classList.toggle('is-active', tab.dataset.db === this.explorerDb));
        void this.explore();
    }

    openImport(): void {
        openSheet(this.importSheetTarget);
    }

    /** A PGN or a FEN pasted by the player. */
    import(event: Event): void {
        event.preventDefault();
        const pgn = this.pgnInputTarget.value.trim();
        const fen = this.fenInputTarget.value.trim();
        try {
            this.load(pgn, fen);
        } catch {
            toast('Ce PGN ou cette FEN n’est pas valide.', 'error');
            return;
        }
        this.gameMoves = this.moves;
        this.reviewed = null;
        this.pristine = false;
        this.importSheetTarget.close();
        this.show(0);
    }

    copyFen(): void {
        void navigator.clipboard?.writeText(this.shownFen).then(() => toast('FEN copiée.'));
    }

    copyPgn(): void {
        const chess = new Chess(this.startFen);
        this.moves.forEach((m) => chess.move(m.san));
        void navigator.clipboard?.writeText(chess.pgn()).then(() => toast('PGN copié.'));
    }

    /** Back to the game from a variation, at the move it left from. */
    leaveVariation(): void {
        if (this.variationFrom === null) return;
        const from = this.variationFrom;
        this.moves = this.gameMoves;
        this.variationFrom = null;
        this.lineId++;
        this.element.classList.remove('is-variation');
        this.engineToggleTarget.checked = this.engineBeforeVariation;
        this.show(from, true, false);
    }

    // —— The review of the game by the coach and Stockfish ——

    async runReview(): Promise<void> {
        if (!this.gameMoves.length || this.reviewing) return;
        this.leaveVariation();
        this.endTry();
        this.reviewing = true;
        this.engine ??= new StockfishEngine();
        this.engine.stop();
        this.engineToggleTarget.checked = false;
        this.engineToggleTarget.disabled = true;
        this.rerunButtonTargets.forEach((b) => (b.disabled = true));
        this.clearTimers();
        this.reviewed = null;
        this.verdictSaid = false;
        this.forgetStops();
        this.analyse();
        this.setState('progress');
        this.setView('summary', false);
        this.summaryScrollTarget.scrollTo({ top: 0, behavior: 'smooth' });
        this.resetSummary();

        const positions = [this.startFen, ...this.gameMoves.map((m) => m.after)];
        const evals: PositionEval[] = [];
        // The engine's best line in each position: what the coach reads the moves with (domain/coach/Evidence.ts).
        const probes: Array<ProbeLine | null> = [];
        // The engine's second choice: a simpler move nearly as good, offered after a mistake.
        const seconds: Array<ProbeLine | null> = [];
        // The opening books are read meanwhile (the explorer), for the « théorique » moves.
        const book = this.bookMoves(this.gameMoves);
        const started = performance.now();
        let stage = -1;
        try {
            for (const [i, fen] of positions.entries()) {
                const progress = Math.round((i / positions.length) * SEARCH_SHARE);
                const newStage = progress < 30 ? 0 : progress < 70 ? 1 : 2;
                if (newStage !== stage) {
                    stage = newStage;
                    this.speak(lines().analysing(progress), this.plainTitle('Analyse en cours'));
                }
                this.renderProgress(progress, i, positions.length, performance.now() - started);
                const chess = new Chess(fen);
                if (chess.isCheckmate()) {
                    // Mated: from White's point of view, lost if White is to move, won otherwise.
                    evals.push({ cp: null, mate: chess.turn() === 'w' ? -1 : 1, best: null });
                    probes.push(null);
                    seconds.push(null);
                } else if (chess.isGameOver()) {
                    evals.push({ cp: 0, mate: null, best: null });
                    probes.push(null);
                    seconds.push(null);
                } else {
                    // Two lines: the second tells whether the best move was the only good one (« très bien »).
                    const result = await this.engine.search(fen, { depth: 14, movetime: 1500, multipv: 2 });
                    const line = result.lines[0];
                    const second = result.lines[1];
                    const white = line ? toWhitePov(line, chess.turn()) : { cp: 0, mate: null };
                    const bestSan = result.best ? new Chess(fen).move({ from: result.best.slice(0, 2), to: result.best.slice(2, 4), promotion: result.best[4] }).san : null;
                    evals.push({ ...white, best: result.best, bestSan, second: second ? toWhitePov(second, chess.turn()) : null });
                    probes.push(line?.pv.length ? { moves: line.pv, ...white } : null);
                    seconds.push(second?.pv.length ? { moves: second.pv.slice(0, 10), ...toWhitePov(second, chess.turn()) } : null);
                }
                if (!this.element.isConnected) return;
                this.drawCurve(this.graphTarget, evals.map((e) => winPercent(e)), positions.length, { live: true });
            }
        } catch {
            this.reviewing = false;
            this.engineToggleTarget.disabled = false;
            this.rerunButtonTargets.forEach((b) => (b.disabled = false));
            this.setState('error');
            this.speak(lines().reviewFailed(), this.plainTitle('Analyse interrompue'));
            feedback().play('error');
            return;
        }
        const known = await Promise.race([book, new Promise<boolean[]>((resolve) => window.setTimeout(() => resolve([]), 4000))]);
        const plies = this.gameMoves.map((move, i) => ({
            san: move.san,
            uci: move.lan,
            fen: move.before,
            legalMoves: new Chess(move.before).moves().length,
            book: known[i] ?? false,
            recapture: isRecapture(this.gameMoves[i - 1] ?? null, move),
        }));
        const reviewedPlies = review(plies, evals);
        const evidence = keepSeconds(reviewedPlies, await this.investigate(reviewedPlies, probes), seconds);
        if (!this.element.isConnected) return;
        this.renderProgress(100, positions.length, positions.length, performance.now() - started);
        this.accuracy = { white: gameAccuracy(reviewedPlies, evals, 'white'), black: gameAccuracy(reviewedPlies, evals, 'black') };
        this.reviewed = reviewedPlies.map((p, i) => ({ san: p.san, cp: p.cp, mate: p.mate, best: p.best, bestSan: p.bestSan, class: p.class, loss: p.loss, evidence: evidence[i] }));
        this.reviewing = false;
        this.engineToggleTarget.disabled = false;
        this.rerunButtonTargets.forEach((b) => (b.disabled = false));
        feedback().play('success');
        this.setState('done');
        this.renderSummary('full');
        this.show(this.current, true, false);
        if (this.saveUrlValue && this.pristine) {
            try {
                const feats = this.isGame ? (this.gameCoach()?.feats(this.player).map((f) => f.code) ?? []) : [];
                const answer = await postJson<{ reward: Reward; mistakes: number }>(this.saveUrlValue, { plies: reviewedPlies.map((p, i) => toPayload(p, evidence[i], reviewedPlies[i - 1], this.isGame && isError(p.class) ? this.gameCoach()?.lessonOf(i) : null)), accuracy: this.accuracy, feats });
                this.renderNext(answer.mistakes);
                // The rewards come once the report has shown itself.
                this.later(() => celebrate(answer.reward), TIMING.celebrate);
            } catch (error) {
                toast(error instanceof Error ? error.message : 'L’analyse n’a pas été enregistrée.', 'error');
            }
        }
    }

    /**
     * After the evaluations, the lines that explain the moves (domain/coach/Evidence.ts): the threat each
     * move makes, the recaptures that lose. Without them, the moves have their verdicts alone.
     */
    private async investigate(plies: ReviewedPly[], probes: Array<ProbeLine | null>): Promise<Array<PlyEvidence | undefined>> {
        const search = probing(() => (this.engine ??= new StockfishEngine()), () => this.element.isConnected);
        try {
            return await investigate(plies.map((p) => ({ fen: p.fen, uci: p.uci, class: p.class })), probes, search, (done, total) => {
                if (!this.element.isConnected) throw new Error('gone');
                const progress = SEARCH_SHARE + Math.round((done / total) * (100 - SEARCH_SHARE));
                this.progressFillTarget.style.transform = `scaleX(${progress / 100})`;
                this.progressValueTarget.textContent = `${progress} %`;
                this.progressTarget.setAttribute('aria-valuenow', String(progress));
                this.progressTextTarget.textContent = `${lines().NAME} cherche les idées de chaque coup…`;
            });
        } catch {
            return [];
        }
    }

    /**
     * The moves of the opening books, from the start until the first one out of them: known when the masters
     * played it (5 games or more) or, failing that, the Lichess players often (500 games or more).
     */
    private async bookMoves(moves: Move[]): Promise<boolean[]> {
        const known: boolean[] = [];
        for (const move of moves.slice(0, 30)) {
            const games = (m: { white: number; draws: number; black: number } | undefined) => (m ? m.white + m.draws + m.black : 0);
            const masters = await this.lichessData.explorer(move.before, 'masters');
            let inBook = games(masters?.moves.find((m) => m.san === move.san)) >= 5;
            if (!inBook) {
                const lichess = await this.lichessData.explorer(move.before, 'lichess');
                inBook = games(lichess?.moves.find((m) => m.san === move.san)) >= 500;
            }
            if (!inBook) break;
            known.push(true);
        }
        return known;
    }

    private renderProgress(progress: number, done: number, total: number, elapsed: number): void {
        this.progressFillTarget.style.transform = `scaleX(${progress / 100})`;
        this.progressValueTarget.textContent = `${progress} %`;
        this.progressTarget.setAttribute('aria-valuenow', String(progress));
        const left = done >= 3 ? (elapsed / done) * (total - done) / 1000 : estimateSeconds(total - done);
        this.progressTextTarget.textContent = progress >= 100 ? 'C’est prêt !' : `Coup ${Math.min(total - 1, done)} sur ${total - 1} · encore ${formatDuration(left)}`;
    }

    // —— Internals ——

    private load(pgn: string, fen: string): void {
        const chess = new Chess();
        if (pgn) {
            chess.loadPgn(pgn);
            const setUp = chess.getHeaders()['FEN'];
            this.startFen = setUp ?? START;
            this.moves = chess.history({ verbose: true });
            this.current = this.moves.length && (this.analysisValue.length || this.playerValue) ? 0 : this.moves.length;
            // The first load only (not a PGN imported later): the position the loupe was opened on.
            if (this.plyValue >= 0 && !this.playerValue && !this.board) this.current = Math.min(this.plyValue, this.moves.length);
        } else {
            this.startFen = fen ? new Chess(fen).fen() : START;
            this.moves = [];
            this.current = 0;
        }
    }

    private onMove(move: Move): void {
        if (this.asking && this.quiz!.quiz.after.length) {
            this.combined(move);
            return;
        }
        if (this.retrying?.state === 'checking') return;
        feedback().play(moveCue(move));
        if (this.retrying?.state === 'open') {
            void this.tried(move);
            return;
        }
        if (this.stage.here > 0) {
            // On from a position the coach was showing: a variation, by the moves that led there.
            const { ply, since } = this.standing;
            this.stage.close();
            if (since.length) {
                this.openVariation(ply);
                this.moves = [...this.moves.slice(0, ply), ...since];
            }
            this.current = ply + since.length;
        }
        const next = this.moves[this.current];
        if (next && next.lan === move.lan) {
            this.show(this.current + 1, false);
            return;
        }
        if (!this.isGame) {
            // The free analysis: the line goes on from here (what followed is replaced).
            this.moves = [...this.moves.slice(0, this.current), move];
            this.gameMoves = this.moves;
            this.pristine = false;
            if (this.reviewed && this.reviewed.length > this.current) this.reviewed = this.reviewed.slice(0, this.current);
            this.show(this.current + 1, false);
            return;
        }
        // A game: a move of one's own opens a variation, the game stays as it was.
        this.openVariation(this.current);
        this.moves = [...this.moves.slice(0, this.current), move];
        this.engineToggleTarget.checked = true;
        this.show(this.current + 1, false);
    }

    private openVariation(from: number): void {
        if (this.variationFrom !== null && from >= this.variationFrom) return;
        if (this.variationFrom === null) this.engineBeforeVariation = this.engineToggleTarget.checked;
        this.variationFrom = from;
        this.element.classList.add('is-variation');
    }

    /** Shows a ply. `passing`: a move « Suivant » plays on its way to a moment (no word, no drawing). */
    private show(ply: number, setBoard = true, sound = true, passing = false): void {
        if (!passing) this.stopPlayback();
        this.endTry();
        const ahead = ply > this.shownPly;
        if (setBoard) {
            const [fen, last] = this.position(ply);
            // From an answer of the coach's, back on the game first, so that only the last move is seen.
            if (fen !== this.stage.fen) this.stage.leave();
            this.board.setPosition(fen, last);
            if (sound && ahead && ply > 0) feedback().play(moveCue(this.moves[ply - 1]!));
        }
        this.stage.close();
        this.answer = null;
        this.endQuiz();
        this.quiz = null;
        this.current = ply;
        const stop = passing || this.variationFrom !== null ? -1 : this.moments.findIndex(({ index }) => index + 1 === ply);
        this.stopAt = stop >= 0 ? stop : null;
        // Come to by the moves, a stop has no question any more: its rule is there at once.
        this.ruled = this.stopAt !== null;
        this.engineMove = null;
        this.board.setShapes([]);
        this.renderMoves();
        if (passing) this.badgesTarget.replaceChildren();
        else {
            this.scenes = this.scenesOf(ply);
            this.stage.open([this.shown(ply)], this.scenes.map(({ shapes }) => ({ at: 0, shapes })));
            this.renderComment();
            this.renderBadge(true);
        }
        this.renderMoveCard();
        this.renderCursor();
        this.renderStop();
        this.renderActions();
        this.analyse();
        if (this.panelShown === 'explorer') void this.explore();
        void this.tablebase();
    }

    /**
     * The moves: a game's review writes them in a strip, a variation's in its colour; the free analysis
     * on a score sheet.
     */
    private renderMoves(): void {
        const from = this.variationFrom;
        if (!this.isBoardLayout) {
            const limit = from ?? Infinity;
            renderMoveList(this.movesTarget, this.moves.map((m, i) => ({ san: m.san, badge: i < limit ? this.reviewed?.[i]?.class ?? null : null })), this.current, (p) => this.show(p));
            if (from !== null) this.movesTarget.querySelectorAll<HTMLElement>('.move').forEach((button, i) => i >= limit && button.classList.add('is-variation'));
            return;
        }
        renderMoveTable(this.movesTarget, {
            game: this.gameMoves.map((m, i) => ({ san: m.san, badge: this.reviewed?.[i]?.class ?? null })),
            variation: from === null ? null : { from, moves: this.moves.slice(from).map((m) => ({ san: m.san })) },
            current: this.current,
            blackFirst: this.firstColor === 'black',
            onGame: (ply) => {
                if (this.variationFrom !== null && ply > this.variationFrom) this.leaveVariation();
                this.show(ply);
            },
            onVariation: (ply) => this.show(ply),
            onLeave: () => this.leaveVariation(),
        });
    }

    /** The board has come to another position of what the coach shows: what goes with a position follows. */
    private restaged({ move }: Shown, seen: boolean): void {
        if (move && seen) feedback().play(moveCue(move));
        this.engineMove = null;
        this.renderEngineArrow();
        this.renderBadge(true);
        if (this.hasNextHintTarget) this.renderActions();
        this.analyse();
        if (this.panelShown === 'explorer') void this.explore();
        void this.tablebase();
    }

    /** Where the board stands: the ply of the game it comes from, and the moves the coach has played since. */
    private get standing(): { ply: number; since: Move[] } {
        let ply = this.current;
        let since: Move[] = [];
        for (const { move } of this.stage?.passed ?? []) {
            if (move) since.push(move);
            else {
                // The move shown, taken back.
                ply = this.current - 1;
                since = [];
            }
        }
        return { ply, since };
    }

    /** The ply of the game the board stands on, or comes from. */
    private get shownPly(): number {
        return this.standing.ply;
    }

    /** The position on the board. */
    private get shownFen(): string {
        return this.stage?.fen ?? this.fenAt(this.current);
    }

    private shown(ply: number): Shown {
        return { fen: this.fenAt(ply), last: ply > 0 ? this.moves[ply - 1]!.lan : null, move: this.moves[ply - 1] };
    }

    private position(ply: number): [fen: string, last: Uci | null] {
        const { fen, last } = this.shown(ply);
        return [fen, last];
    }

    private fenAt(ply: number): string {
        return ply === 0 ? this.startFen : this.moves[ply - 1]!.after;
    }

    /** The review of the move shown, if it is one of the game's. */
    private plyAt(ply: number): ReportPly | null {
        if (ply === 0 || !this.reviewed) return null;
        if (this.variationFrom !== null && ply > this.variationFrom) return null;
        return this.reviewed[ply - 1] ?? null;
    }

    private isMine(index: number): boolean {
        return !this.isGame || colorOfPly(index, this.firstColor) === this.player;
    }

    private moveName(index: number): string {
        const number = Math.floor((index + (this.firstColor === 'black' ? 1 : 0)) / 2) + 1;
        return `${number}${colorOfPly(index, this.firstColor) === 'white' ? '.' : '…'} ${frenchSan(this.moves[index]?.san ?? this.reviewed?.[index]?.san ?? '')}`;
    }

    private evalAfter(ply: number): { cp: number | null; mate: number | null } {
        const stored = this.plyAt(ply);
        return stored ? { cp: stored.cp, mate: stored.mate } : START_EVAL;
    }

    /**
     * What is said of a move as one comes to it. In the review, its scenes (domain/coach), read in the engine's lines: a review
     * made before they were kept has its verdicts alone. Off it, what the move does, as the position shows it (domain/Insight.ts).
     */
    private reading(at: number): Scene[] {
        const move = this.moves[at - 1];
        if (!move) return [];
        if (this.plyAt(at)) return this.gameCoach()?.commentAt(at - 1)?.scenes ?? [];
        return explainMove(move.before, move.lan, { viewer: this.isGame ? this.player : null, coach: playerSettings().coach, last: this.moves[at - 2] ?? null }).scenes;
    }

    /**
     * The scenes of a move. A move of the review has them all; off the game, or on a board without the coach's bubble to turn
     * them, there is one: the first drawing on the position shown.
     */
    private scenesOf(at: number): MoveScene[] {
        const ply = this.plyAt(at);
        const praise = ply && this.coach ? this.moments.find(({ index }) => index + 1 === at)?.praise : null;
        if (praise) return [{ text: praise.text, mood: 'cheer', tone: 'good', shapes: praise.shapes }];
        const scenes = this.reading(at);
        if (ply && this.coach) return moveScenes(lines().commentMove(ply.class, frenchSan(ply.san), this.isMine(at - 1), this.drawnAt(at)), scenes);
        return scenes.filter((scene) => scene.shapes.length).slice(0, 1).map((scene) => ({ ...scene, text: scene.phrases.join(' '), mood: 'think' }));
    }

    /** What is drawn for a move: the same each time the game is opened again. */
    private drawnAt(at: number): () => number {
        const move = this.moves[at - 1];
        return drawnAt({ fen: move?.before ?? '', uci: move?.lan ?? '' });
    }

    private gameCoach(): GameCoach | null {
        if (!this.reviewed) return null;
        if (this.coachCache?.for !== this.reviewed) {
            this.coachCache = { for: this.reviewed, coach: GameCoach.of(this.reviewed, this.gameMoves, this.phases, this.coachOptions()) };
        }
        return this.coachCache.coach;
    }

    private coachOptions(): CoachOptions {
        return { viewer: this.isGame ? this.player : null, level: this.level, coach: playerSettings().coach, varied: true, habits: this.habitsValue, result: this.result, first: this.firstColor };
    }

    /**
     * The coach speaks in the review's bubble: a headline (the move's quality and the evaluation, or what the line is), then
     * the words. In the review and the report they are read, move after move: they are there at once, with the board, not
     * written word by word.
     */
    private speak(line: Line, title: string, options: SayOptions = {}): void {
        this.words = null;
        this.coach?.say(line, { ...options, animate: false, titleHtml: title });
    }

    /** The parts in the bubble, from the first; as the reader turns to one, the board shows it. */
    private sayParts(parts: CoachPart[], options: Pick<PartsOptions, 'animate'> = {}): void {
        this.words = null;
        this.coach?.sayParts(parts, {
            ...options,
            onPart: (index) => {
                this.stage.turnTo(index);
                this.renderEngineArrow();
            },
            onPage: () => this.renderActions(),
        });
    }

    /** Above a move of the review: its badge, « e6 est le meilleur ». */
    private verdictHead(ply: ReportPly): string {
        return `${classBadge(ply.class, false).outerHTML}<span class="coach-head-text" data-class="${ply.class}">${escapeHtml(moveHeadline(ply.class, frenchSan(ply.san)))}</span>`;
    }

    /** A scene in the bubble: the verdict on the move and the evaluation above it. */
    private scenePart(scene: MoveScene, ply: ReportPly): CoachPart {
        const head = this.moment ? this.plainTitle(this.moment.lesson) : this.verdictHead(ply);
        return { line: scene, titleHtml: `${head}${this.shownEval(this.current)}`, colour: scene.shapes[0]?.tone };
    }

    /** The evaluation beside a title: a beginner reads words, not figures. */
    private shownEval(ply: number): string {
        return this.level === 'debutant' ? '' : `<span class="coach-head-eval">${frenchEval(this.evalAfter(ply))}</span>`;
    }

    private plainTitle(text: string): string {
        return `<span class="coach-head-text">${escapeHtml(text)}</span>`;
    }

    /**
     * The coach's word on the move shown, with the board; while a long press runs through the moves, once they
     * stop going by (120 ms).
     */
    private renderComment(delay = this.held ? TIMING.coach : 0): void {
        window.clearTimeout(this.commentTimer);
        if (!this.coach || this.viewShown !== 'review') return;
        this.commentTimer = window.setTimeout(() => {
            if (!this.coach) return;
            if (this.answer) {
                this.sayAnswer();
                return;
            }
            if (this.variationFrom !== null && this.current > this.variationFrom) {
                this.speak(lines().reviewVariation(frenchSan(this.moves[this.current - 1]!.san), this.scenes[0]?.text), this.plainTitle(`Ta variante · ${this.moveName(this.current - 1)}`));
                return;
            }
            if (!this.reviewed) {
                const [scene] = this.scenes;
                this.speak(scene ?? lines().reviewUnanalysed(), this.current > 0 ? this.plainTitle(this.moveName(this.current - 1)) : '');
                return;
            }
            if (this.current === 0) {
                this.speak(lines().reviewStart(this.moments.length > 0), this.plainTitle('Position de départ'));
                return;
            }
            const ply = this.plyAt(this.current);
            if (!ply) {
                this.speak({ text: 'Ce coup n’est pas dans l’analyse : le moteur te dira ce qu’il en pense.', mood: 'think' }, this.plainTitle(this.moveName(this.current - 1)));
                return;
            }
            this.sayWithRule(this.scenes.map((scene) => this.scenePart(scene, ply)));
            if (ply.class === 'blunder' && this.isMine(this.current - 1)) feedback().play('heavy');
        }, delay);
    }

    /** The badge of the move's class, dropped on the square it went to once the piece is there. */
    private renderBadge(animate: boolean): void {
        this.badgesTarget.replaceChildren();
        const ply = this.plyAt(this.current);
        const move = this.moves[this.current - 1];
        if (!ply || !move || this.stage.here > 0) return;
        const file = move.to.charCodeAt(0) - 97;
        const rank = Number(move.to[1]);
        const white = this.board.orientation === 'white';
        const [column, row] = white ? [file, 8 - rank] : [7 - file, rank - 1];
        // In the corner of the square where it hides none of the coach's arrows; inside the square along the board's edge.
        const strokes = this.stage.onMove.filter((shape) => shape.kind !== 'ring');
        const { left, low } = freeCorner(move.to, strokes, this.board.orientation);
        const holder = document.createElement('div');
        holder.className = 'square-badge';
        holder.style.left = `${column * 12.5}%`;
        holder.style.top = `${row * 12.5}%`;
        holder.classList.toggle('is-left', left);
        holder.classList.toggle('is-low', low);
        holder.classList.toggle('is-edge', column === (left ? 0 : 7));
        holder.classList.toggle('is-rim', row === (low ? 7 : 0));
        holder.append(classBadge(ply.class, animate));
        this.badgesTarget.append(holder);
    }

    /** The panel's « Partie » tab: the move shown and what it is worth. */
    private renderMoveCard(): void {
        if (!this.hasMoveCardTarget) return;
        const card = this.moveCardTarget;
        card.replaceChildren();
        const ply = this.plyAt(this.current);
        const head = document.createElement('div');
        head.className = 'move-card-head';
        const title = document.createElement('p');
        title.className = 'move-card-title';
        const evaluation = document.createElement('span');
        evaluation.className = 'move-card-eval';
        if (this.current === 0) {
            title.textContent = 'Position de départ';
            evaluation.textContent = '';
        } else if (!ply) {
            title.innerHTML = `<span class="move-card-tag">Variante</span> ${escapeHtml(this.moveName(this.current - 1))}`;
            evaluation.textContent = '';
        } else {
            const badge = classBadge(ply.class, false);
            const name = document.createElement('strong');
            name.textContent = this.moveName(this.current - 1);
            const label = document.createElement('span');
            label.className = 'move-card-class';
            label.dataset.class = ply.class;
            label.textContent = LABELS[ply.class];
            title.append(badge, name, label);
            evaluation.textContent = frenchEval(this.evalAfter(this.current));
        }
        head.append(title, evaluation);
        card.append(head);
    }

    /** The engine's live lines for the position shown, when it is on. */
    private analyse(): void {
        const at = this.shownPly;
        const fen = this.shownFen;
        const id = ++this.searchId;
        if (this.reviewing) {
            // The engine is the coach's for now: the bar shows nothing yet.
            this.renderEval(null);
            return;
        }
        if (!this.engineToggleTarget.checked) {
            this.engine?.stop();
            this.linesTarget.replaceChildren();
            this.renderTopLinesOff();
            this.engineStatusTarget.textContent = 'Stockfish 19, dans ton téléphone';
            const stored = (this.retrying?.state === 'refuted' && this.retrying.worth) || this.plyAt(at);
            this.renderEval(stored ? { cp: stored.cp, mate: stored.mate } : at === 0 && this.reviewed ? START_EVAL : null);
            return;
        }
        const chess = new Chess(fen);
        if (chess.isGameOver()) {
            const line = document.createElement('p');
            line.className = 'engine-end';
            line.textContent = chess.isCheckmate() ? 'Échec et mat.' : 'Partie nulle.';
            this.linesTarget.replaceChildren(line);
            if (this.hasTopLinesTarget) this.topLinesTarget.replaceChildren(line.cloneNode(true));
            this.renderEval(chess.isCheckmate() ? { cp: null, mate: chess.turn() === 'w' ? -1 : 1 } : { cp: 0, mate: null });
            return;
        }
        this.engine ??= new StockfishEngine();
        this.engineStatusTarget.textContent = 'Stockfish réfléchit…';
        void this.engine.search(fen, { depth: 22, multipv: 3 }, (lines) => {
            if (id !== this.searchId) return;
            this.renderLines(fen, lines);
        });
    }

    /**
     * The evaluation. A game's review: a gauge against the board's left edge, White's share from White's
     * side (the bottom, or the top when the board is turned). The free analysis: a bar over the board,
     * White's share from the left. The score is written at the leader's end.
     */
    private renderEval(whitePov: { cp: number | null; mate: number | null } | null): void {
        const bar = this.evalBarTarget;
        const fill = bar.querySelector<HTMLElement>('[data-fill]')!;
        const label = bar.querySelector<HTMLElement>('[data-label]')!;
        this.renderEvalSide();
        if (!whitePov) {
            bar.classList.add('is-idle');
            fill.style.transform = this.isBoardLayout ? 'scaleX(.5)' : 'scaleY(.5)';
            label.textContent = '';
            return;
        }
        bar.classList.remove('is-idle');
        const share = winPercent(whitePov);
        fill.style.transform = this.isBoardLayout ? `scaleX(${share / 100})` : `scaleY(${share / 100})`;
        label.textContent = this.isBoardLayout ? frenchEval(whitePov) : frenchEval(whitePov).replace(/^\+/, '');
        bar.classList.toggle('is-black-ahead', share < 50);
    }

    private renderEvalSide(): void {
        this.evalBarTarget.classList.toggle('is-flipped', this.board?.orientation === 'black');
    }

    private renderLines(fen: string, lines: Evaluation[]): void {
        const turn = fen.split(' ')[1] as 'w' | 'b';
        const best = lines[0];
        if (best) this.renderEval(toWhitePov(best, turn));
        this.engineStatusTarget.textContent = `Profondeur ${best?.depth ?? 0} · Stockfish 19`;
        const rows = lines.map((line) => {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'engine-line';
            const chess = new Chess(fen);
            const sans: string[] = [];
            for (const uci of line.pv.slice(0, 8)) {
                try {
                    sans.push(frenchSan(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san));
                } catch {
                    break;
                }
            }
            const score = document.createElement('strong');
            score.textContent = frenchEval(toWhitePov(line, turn));
            const text = document.createElement('span');
            text.textContent = sans.join(' ');
            row.append(score, text);
            row.addEventListener('click', () => line.pv[0] && this.playUci(line.pv[0]));
            return row;
        });
        // Over the board, the two best lines; in the options, all three.
        if (this.hasTopLinesTarget) {
            this.topLinesTarget.replaceChildren(...rows.slice(0, 2).map((row) => {
                const copy = row.cloneNode(true) as HTMLButtonElement;
                copy.addEventListener('click', () => row.click());
                return copy;
            }));
        }
        this.linesTarget.replaceChildren(...rows);
        this.engineMove = best?.pv[0] ?? null;
        this.renderEngineArrow();
    }

    /** The engine's move, on a board where the coach shows nothing: one message at a time. */
    private renderEngineArrow(): void {
        const free = !!this.engineMove && !this.stage.drawn && !this.answer;
        this.board.setShapes(free ? [this.board.arrow(this.engineMove!, 'hint')] : [], false);
    }

    /** The engine off: over the board, a button to turn it on. */
    private renderTopLinesOff(): void {
        if (!this.hasTopLinesTarget) return;
        const on = document.createElement('button');
        on.type = 'button';
        on.className = 'engine-peek-off';
        on.textContent = 'Moteur éteint · l’allumer';
        on.addEventListener('click', () => {
            this.engineToggleTarget.checked = true;
            feedback().play('select');
            this.analyse();
        });
        this.topLinesTarget.replaceChildren(on);
    }

    private playUci(uci: Uci): void {
        const chess = new Chess(this.shownFen);
        const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        this.board.play(uci);
        this.onMove(move);
    }

    private selectPanel(name: string): void {
        const available = this.panelTabTargets.find((tab) => tab.dataset.panel === name && !tab.hidden) ? name : 'engine';
        this.panelShown = available;
        this.panelTabTargets.forEach((tab) => {
            tab.classList.toggle('is-active', tab.dataset.panel === available);
            tab.setAttribute('aria-selected', String(tab.dataset.panel === available));
        });
        this.panelBodyTargets.forEach((body) => (body.hidden = body.dataset.panel !== available));
        if (available === 'explorer') void this.explore();
    }

    /**
     * Where the options go. The free analysis: a sheet over the board on a phone, beside it on a wide
     * screen. A game's review: under the two questions when they fit, else over the board from the last button; on
     * the shortest screens, the questions share the row of the bar.
     */
    private layout(): void {
        this.element.classList.toggle('is-compact', !window.matchMedia(WIDE).matches);
        this.fitRoom();
        if (!this.element.classList.contains('is-compact')) this.closePanel();
        if (this.reviewed && this.hasSummaryViewTarget) this.renderCurves();
    }

    /** The room between the moves and the bar, however it is used now: for the questions, and for the rule under them. */
    private fitRoom(): void {
        // Behind the report, the review has not its own height.
        if (this.isBoardLayout || this.viewShown !== 'review') return;
        const rest = this.panelAreaTarget.parentElement!;
        const own: Element[] = [this.panelAreaTarget, this.questionsTarget, this.ruleTarget.parentElement!];
        const room = [...rest.children].reduce((left, row) => (own.includes(row) ? left : left - (row as HTMLElement).offsetHeight), rest.clientHeight);
        this.element.classList.toggle('is-tight', room < QUESTIONS);
        const ruleless = room - QUESTIONS < RULE;
        if (ruleless === this.element.classList.contains('is-ruleless')) return;
        this.element.classList.toggle('is-ruleless', ruleless);
        // The rule goes from its card to the bubble, or back.
        if (this.words) this.sayWithRule(this.words, { animate: false });
    }

    private async explore(): Promise<void> {
        const fen = this.shownFen;
        if (this.shownPly > 40) {
            this.explorerTarget.textContent = 'L’explorateur couvre les 20 premiers coups.';
            return;
        }
        if (!this.explorerTarget.childElementCount) this.explorerTarget.textContent = 'Chargement…';
        const result = await this.lichessData.explorer(fen, this.explorerDb);
        if (fen !== this.shownFen) return;
        this.renderExplorer(result);
    }

    private renderExplorer(result: ExplorerResult | null): void {
        if (!result || result.moves.length === 0) {
            this.explorerTarget.textContent = result ? 'Plus de parties connues dans cette position.' : 'L’explorateur Lichess ne répond pas (il demande parfois un compte Lichess relié).';
            return;
        }
        const header = document.createElement('p');
        header.className = 'explorer-opening';
        header.textContent = result.opening ? `${result.opening.eco} · ${result.opening.name}` : '';
        const rows = result.moves.slice(0, 8).map((move) => {
            const total = move.white + move.draws + move.black;
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'explorer-row';
            const pct = (n: number) => `${Math.round((n / total) * 100)}%`;
            row.innerHTML = `<strong></strong><span class="explorer-count"></span><span class="explorer-bar"><i class="w" style="width:${pct(move.white)}"></i><i class="d" style="width:${pct(move.draws)}"></i><i class="b" style="width:${pct(move.black)}"></i></span>`;
            row.querySelector('strong')!.textContent = frenchSan(move.san);
            row.querySelector('.explorer-count')!.textContent = total >= 1000 ? `${Math.round(total / 1000)} k` : String(total);
            row.addEventListener('click', () => this.playUci(move.uci));
            return row;
        });
        this.explorerTarget.replaceChildren(header, ...rows);
    }

    private async tablebase(): Promise<void> {
        const fen = this.shownFen;
        if (pieceCount(fen) > 7) {
            this.tablebaseTarget.hidden = true;
            return;
        }
        const result = await this.lichessData.tablebase(fen);
        if (!result || fen !== this.shownFen) return;
        const verdict: Record<string, string> = { win: 'Gagnant', loss: 'Perdant', draw: 'Nulle', 'cursed-win': 'Gain (mais 50 coups)', 'blessed-loss': 'Perte (sauvée par les 50 coups)', unknown: 'Inconnu' };
        const side = fen.split(' ')[1] === 'w' ? 'les Blancs' : 'les Noirs';
        this.tablebaseTarget.hidden = false;
        this.tablebaseTarget.textContent = `Table de finales : ${verdict[result.category] ?? result.category} pour ${side}${result.dtm ? `, mat en ${Math.ceil(Math.abs(result.dtm) / 2)}` : ''}.`;
    }

    // —— The report ——

    /** Before (and during) a review: the numbers wait, the curve is empty. */
    private resetSummary(): void {
        for (const color of ['white', 'black'] as Color[]) {
            const ring = this.element.querySelector<HTMLElement>(`.acc-ring[data-side="${color}"]`);
            if (!ring) continue;
            ring.style.removeProperty('--ring');
            ring.classList.add('is-empty');
            ring.querySelector<SVGCircleElement>('.value')!.style.strokeDashoffset = '100';
            ring.querySelector('strong')!.textContent = '—';
        }
        this.accuracyHintTarget.textContent = `${lines().NAME} compte…`;
        this.phasesTarget.replaceChildren();
        this.phasesTarget.classList.add('is-waiting');
        this.graphTarget.replaceChildren();
        this.readoutTextTarget.innerHTML = '<span class="readout-hint">Elle se dessine pendant l’analyse…</span>';
        this.readoutGoTarget.disabled = true;
        this.selected = null;
        this.cards?.destroy();
        this.momentsTarget.replaceChildren();
    }

    /**
     * The report, revealed in order: the coach speaks at once, the rings fill and count (0 ms, then 120 ms),
     * the mistakes pop on the curve from left to right (up to 600 ms), the phases, then the moments and
     * the counts rise below (from 120 ms: nothing to read waits long). « light » when the page opens on a
     * report already made.
     */
    private renderSummary(mode: 'full' | 'light'): void {
        if (!this.hasSummaryViewTarget || !this.reviewed) return;
        const player = this.player;
        const opponent: Color = player === 'white' ? 'black' : 'white';
        this.element.style.setProperty('--reveal', mode === 'full' ? '1' : '0');
        this.element.classList.toggle('is-revealing', mode === 'full');
        this.accuracyHintTarget.textContent = '';
        // The coach's verdict.
        this.sayVerdict(false);
        // The rings fill up, and the numbers count.
        ([player, opponent] as Color[]).forEach((color, index) => {
            const ring = this.element.querySelector<HTMLElement>(`.acc-ring[data-side="${color}"]`)!;
            const value = this.accuracy[color] ?? null;
            ring.style.setProperty('--ring', accuracyColor(value));
            ring.classList.toggle('is-empty', value === null);
            ring.style.setProperty('--ring-duration', `${mode === 'full' ? TIMING.ring : TIMING.ringLight}ms`);
            ring.style.setProperty('--ring-delay', `${index * TIMING.ringGap}ms`);
            const circle = ring.querySelector<SVGCircleElement>('.value')!;
            circle.style.transition = 'none';
            circle.style.strokeDashoffset = '100';
            void circle.getBoundingClientRect();
            circle.style.transition = '';
            requestAnimationFrame(() => (circle.style.strokeDashoffset = String(100 - (value ?? 0))));
            this.later(() => countUp(ring.querySelector('strong')!, value, mode === 'full' ? TIMING.ring : TIMING.ringLight), index * TIMING.ringGap);
        });
        if (mode === 'full' && (this.accuracy[player] ?? 0) >= 85) this.later(() => confetti(50), TIMING.ring);
        this.renderPhases();
        this.renderCurves(mode === 'full' ? 'reveal' : 'draw');
        this.readoutTextTarget.innerHTML = '<span class="readout-hint">Touche un point de la courbe</span>';
        this.renderMoments();
        this.renderClasses();
        this.renderNext(null);
        this.later(() => this.element.classList.remove('is-revealing'), 2000);
    }

    private sayVerdict(animate: boolean): void {
        if (!this.coach) return;
        const state = this.element.dataset.state as State;
        if (state === 'offer') {
            this.speak(lines().reviewOffer(formatDuration(estimateSeconds(this.gameMoves.length + 1, 1.1))), this.plainTitle('Analyse de la partie'), { animate });
            return;
        }
        if (state === 'error') {
            this.speak(lines().reviewFailed(), this.plainTitle('Analyse interrompue'), { animate });
            return;
        }
        if (state === 'progress' || !this.reviewed) return;
        const mine = this.reviewed.filter((_, i) => this.isMine(i));
        const { result } = this;
        // The verdict is drawn once; going back to the report shows it again as it was.
        if (this.journeyDone) {
            this.speak(lines().journeyOver(this.keptStops().length, this.overBefore), this.plainTitle(lines().journeyOverTitle(this.overBefore)), { animate });
            return;
        }
        if (this.passed.size) {
            this.speak(lines().journeyLeft(this.moments.length - this.passed.size), this.plainTitle('On continue ?'), { animate });
            return;
        }
        if (!this.verdictSaid) this.verdict = lines().reviewSummary(this.accuracy[this.player] ?? null, mine.filter((p) => p.class === 'blunder').length, mine.filter((p) => p.class === 'mistake').length, result, this.drawnAt(this.moves.length));
        const story = this.gameCoach()?.story(this.player, result, this.firstColor);
        if (story) {
            const sentences = story.text.match(/(?:[^.!?]|\.(?=\S))+[.!?]+(?:\s|$)/g) ?? [story.text];
            // Two sentences, and the answer if the second one asks.
            const word = sentences.slice(0, /\?\s*$/.test(sentences[1] ?? '') ? 3 : 2).join('').trim();
            const told = this.moments.find(({ index }) => index === story.ply);
            const chosen = this.moments.length ? ` J’ai choisi ${momentsText(this.moments.length)} à revoir.` : '';
            this.speak({ text: `${word}${chosen}`, mood: story.mood, tone: null }, this.plainTitle(this.level === 'debutant' && told?.kind === 'fine' ? told.lesson : story.title), { animate: animate && !this.verdictSaid });
        } else this.speak(this.verdict!, this.plainTitle('Le bilan'), { animate: animate && !this.verdictSaid });
        this.verdictSaid = true;
    }

    /** How the game ended for the player it is reviewed for. */
    private get result(): 'win' | 'loss' | 'draw' | null {
        return ['win', 'loss', 'draw'].includes(this.resultValue) ? this.resultValue as 'win' | 'loss' | 'draw' : null;
    }

    private get journeyDone(): boolean {
        return this.moments.length > 0 && this.moments.every((_, i) => this.passed.has(i));
    }

    /** The rules to take away, with the stops they come from. */
    private keptStops(): Moment[] {
        return keepers(this.moments);
    }

    /**
     * The accuracy of each phase, face to face: the player's on the left, the opponent's on the right, a
     * bar for each that meets the other at the phase's name; the better of the two stands out.
     */
    private renderPhases(): void {
        if (!this.reviewed) return;
        this.phasesTarget.classList.remove('is-waiting');
        const reports = phaseReport(this.reviewed, this.phases, this.firstColor);
        const opponent: Color = this.player === 'white' ? 'black' : 'white';
        const rows: HTMLElement[] = reports.map((report, index) => {
            const row = document.createElement('div');
            row.className = 'phase-vs';
            row.style.setProperty('--i', String(index));
            const mine = report.accuracy[this.player];
            const theirs = report.accuracy[opponent];
            const side = (value: number | null, who: 'mine' | 'theirs') => {
                const cell = document.createElement('span');
                cell.className = `phase-side is-${who}`;
                const ahead = value !== null && (who === 'mine' ? theirs === null || value >= theirs : mine === null || value > mine);
                cell.classList.toggle('is-ahead', ahead);
                const number = document.createElement('strong');
                number.textContent = value === null ? '—' : String(Math.round(value));
                if (value !== null) number.style.color = accuracyColor(value);
                const bar = document.createElement('i');
                bar.className = 'phase-bar';
                bar.style.setProperty('--v', String((value ?? 0) / 100));
                if (value !== null) bar.style.setProperty('--c', accuracyColor(value));
                cell.append(number, bar);
                return cell;
            };
            const label = document.createElement('span');
            label.className = 'phase-label';
            label.textContent = report.phase === 'middlegame' ? 'Milieu' : report.phase === 'opening' ? 'Ouverture' : 'Finale';
            row.append(side(mine, 'mine'), label, side(theirs, 'theirs'));
            return row;
        });
        if (reports.length < 2) {
            const note = document.createElement('p');
            note.className = 'phase-note';
            note.textContent = 'Partie trop courte pour la découper en phases : tout s’est joué dans l’ouverture.';
            rows.push(note);
        }
        this.phasesTarget.replaceChildren(...rows);
    }

    /** Both curves: the report's and the panel's, at their sizes. */
    private renderCurves(mode: 'reveal' | 'draw' | 'still' = 'still'): void {
        if (!this.reviewed) return;
        const points = [winPercent(START_EVAL), ...this.reviewed.map((p) => winPercent({ cp: p.cp, mate: p.mate }))];
        this.drawCurve(this.graphTarget, points, points.length, { dots: true, phases: true, mode });
        this.bindScrub(this.graphTarget, points.length, (ply) => this.select(ply));
        this.renderMiniCurve();
    }

    private renderMiniCurve(): void {
        if (!this.reviewed || !this.isGame) return;
        const points = [winPercent(START_EVAL), ...this.reviewed.map((p) => winPercent({ cp: p.cp, mate: p.mate }))];
        this.drawCurve(this.miniGraphTarget, points, points.length, { dots: true });
        this.bindScrub(this.miniGraphTarget, points.length, (ply) => {
            if (this.variationFrom !== null) this.leaveVariation();
            if (ply !== this.current) this.show(ply, true, false);
        });
        this.renderCursor();
    }

    /**
     * A curve of White's winning chances, drawn at the element's size: White's share in light from the
     * bottom, Black's in dark above, the middle dashed, the mistakes as dots of their class's colour.
     * live: the curve of a review under way (its head pulses); points beyond are yet to come.
     */
    private drawCurve(target: HTMLElement, points: number[], total: number, options: { dots?: boolean; phases?: boolean; live?: boolean; mode?: 'reveal' | 'draw' | 'still' } = {}): void {
        const width = Math.max(1, target.clientWidth);
        const height = Math.max(1, target.clientHeight);
        const pad = 6;
        const step = (width - pad * 2) / Math.max(1, total - 1);
        const x = (i: number) => pad + i * step;
        const y = (w: number) => pad + (1 - w / 100) * (height - pad * 2);
        const line = points.map((w, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(w).toFixed(1)}`).join(' ');
        const last = points.length - 1;
        const area = points.length ? `${line} L${x(last).toFixed(1)} ${height} L${x(0).toFixed(1)} ${height} Z` : '';
        let extra = '';
        if (options.phases) {
            const near = this.phases.middlegame !== null && this.phases.endgame !== null && x(this.phases.endgame) - x(this.phases.middlegame) < 64 && x(this.phases.middlegame) > 60;
            for (const [phase, label] of [['middlegame', 'Milieu'], ['endgame', 'Finale']] as const) {
                const start = this.phases[phase];
                if (start === null || start <= 0 || start >= total - 1 || (phase === 'middlegame' && start === this.phases.endgame)) continue;
                // Two phases that start near each other: their names on either side of their lines, not one over the other.
                const left = near && phase === 'middlegame';
                extra += `<line class="curve-phase" x1="${x(start).toFixed(1)}" x2="${x(start).toFixed(1)}" y1="0" y2="${height}"/><text class="curve-phase-label" x="${(x(start) + (left ? -4 : 4)).toFixed(1)}" y="14"${left ? ' text-anchor="end"' : ''}>${label}</text>`;
            }
        }
        let dots = '';
        if (options.dots && this.reviewed) {
            this.reviewed.forEach((p, i) => {
                if (!isError(p.class) || (!this.isMine(i) && p.class === 'inaccuracy')) return;
                const r = p.class === 'blunder' ? 5 : p.class === 'mistake' ? 4.5 : 3.5;
                const delay = options.mode === 'reveal' ? Math.round(150 + ((i + 1) / total) * 450) : 0;
                dots += `<circle class="curve-dot ${this.isMine(i) ? 'is-mine' : 'is-theirs'}" data-class="${p.class}" cx="${x(i + 1).toFixed(1)}" cy="${y(points[i + 1]!).toFixed(1)}" r="${r}" style="--d:${delay}ms"/>`;
            });
        }
        const head = options.live && points.length ? `<circle class="curve-head" cx="${x(last).toFixed(1)}" cy="${y(points[last]!).toFixed(1)}" r="4"/>` : '';
        target.dataset.mode = options.mode ?? (options.live ? 'live' : 'still');
        target.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">`
            + `<rect class="curve-bg" x="0" y="0" width="${width}" height="${height}"/>`
            + `<path class="curve-area" d="${area}"/>`
            + `<line class="curve-mid" x1="0" x2="${width}" y1="${(height / 2).toFixed(1)}" y2="${(height / 2).toFixed(1)}"/>`
            + extra
            + `<g class="curve-cursor" style="opacity:0"><line x1="0" x2="0" y1="0" y2="${height}"/><circle cx="0" cy="0" r="5"/></g>`
            + dots + head + '</svg>';
        target.dataset.step = String(step);
        target.dataset.pad = String(pad);
    }

    /** A finger on a curve picks the nearest move, and follows it while sliding. */
    private bindScrub(target: HTMLElement, count: number, pick: (ply: number) => void): void {
        let last = -1;
        const at = (event: PointerEvent) => {
            const box = target.getBoundingClientRect();
            const pad = Number(target.dataset.pad ?? 0);
            const ply = Math.max(0, Math.min(count - 1, Math.round(((event.clientX - box.left - pad) / Math.max(1, box.width - pad * 2)) * (count - 1))));
            if (ply !== last) {
                last = ply;
                pick(ply);
                feedback().play('tick');
            }
        };
        target.onpointerdown = (event) => {
            target.setPointerCapture(event.pointerId);
            last = -1;
            at(event);
            target.onpointermove = at;
        };
        target.onpointerup = target.onpointercancel = () => (target.onpointermove = null);
    }

    /** A move picked on the report's curve: told above the curve, with a button to see it. */
    private select(ply: number): void {
        this.selected = ply;
        if (ply !== this.current) this.show(ply, true, false);
        const p = this.plyAt(ply);
        this.readoutTextTarget.replaceChildren();
        if (ply === 0 || !p) {
            this.readoutTextTarget.textContent = 'Position de départ';
        } else {
            const name = document.createElement('strong');
            name.textContent = this.moveName(ply - 1);
            const evaluation = document.createElement('span');
            evaluation.className = 'readout-eval';
            evaluation.textContent = frenchEval({ cp: p.cp, mate: p.mate });
            const parts: Node[] = [name];
            if (isError(p.class) || p.class === 'best') {
                const label = document.createElement('span');
                label.className = 'move-card-class';
                label.dataset.class = p.class;
                label.textContent = LABELS[p.class];
                parts.unshift(classBadge(p.class, false));
                parts.push(label);
            }
            parts.push(evaluation);
            this.readoutTextTarget.append(...parts);
        }
        this.readoutGoTarget.disabled = false;
    }

    /** The cursor of the move shown, on both curves. */
    private renderCursor(): void {
        if (!this.reviewed) return;
        const ply = this.variationFrom !== null ? Math.min(this.current, this.variationFrom) : this.current;
        const curves = this.hasSummaryViewTarget ? [this.graphTarget, this.miniGraphTarget] : [];
        for (const target of curves) {
            const cursor = target.querySelector<SVGGElement>('.curve-cursor');
            if (!cursor) continue;
            const step = Number(target.dataset.step ?? 0);
            const pad = Number(target.dataset.pad ?? 0);
            const height = target.clientHeight;
            const w = ply === 0 ? winPercent(START_EVAL) : winPercent({ cp: this.reviewed[ply - 1]?.cp ?? 0, mate: this.reviewed[ply - 1]?.mate ?? null });
            const cx = pad + ply * step;
            const cy = pad + (1 - w / 100) * (height - pad * 2);
            cursor.style.opacity = target === this.graphTarget && this.selected === null ? '0' : '1';
            cursor.style.transform = `translateX(${cx.toFixed(1)}px)`;
            cursor.querySelector('circle')?.setAttribute('cy', cy.toFixed(1));
        }
    }

    /** The stops of the game: cards with their board and their question; once they are all seen, its two rules above them. */
    private renderMoments(): void {
        if (!this.reviewed) return;
        this.cards?.destroy();
        this.cards = new MomentCards(this.player, this.level);
        const { moments } = this;
        const done = this.journeyDone;
        this.element.dataset.journey = done ? 'done' : 'open';
        this.element.dataset.level = this.level;
        this.levelNameTarget.textContent = LEVEL_NAMES[this.level];
        this.momentsTitleTarget.textContent = done || !moments.length ? 'Les moments' : moments.length > 1 ? `${moments.length} moments à revoir` : 'Un moment à revoir';
        this.dockLabelTarget.textContent = `${this.passed.size && !done ? 'Continuer' : 'Revoir'} avec ${lines().NAME}`;
        const stops = moments.map((moment, i) => this.cardOf(moment, i));
        this.keepersTarget.replaceChildren(...(done ? this.keptStops().map((moment) => this.cards!.keeper(stops[moments.indexOf(moment)]!, moments.indexOf(moment), this.habitOf(moment))) : []));
        if (moments.length) this.momentsTarget.replaceChildren(...this.cards.list(stops));
        // Reviewed before the engine's lines were read, or nothing there that can be explained, or nothing wrong.
        else this.momentsTarget.replaceChildren(noMoment(!this.gameCoach() ? 'old' : this.reviewed.some((ply, i) => this.isMine(i) && isError(ply.class) && ply.class !== 'inaccuracy') ? 'subtle' : 'clean'));
        this.renderTraining();
    }

    /** What to train on, from the mistake of the game that counts most. */
    private renderTraining(): void {
        if (!this.hasTrainTarget) return;
        const faults = this.moments.filter(({ kind }) => kind !== 'fine').sort((a, b) => b.score - a.score);
        const [theme, name] = faults.flatMap(({ key }) => [trainingFor(key) ?? []].filter((training) => training.length))[0] ?? [];
        this.trainTarget.href = `${this.trainTarget.dataset.base}${theme ? `/${theme}` : ''}`;
        this.trainLabelTarget.textContent = theme ? `S’entraîner : ${name}` : 'S’entraîner avec des problèmes';
    }

    private cardOf(moment: Moment, at: number): MomentStop {
        const { index, quiz } = moment;
        const ply = this.reviewed![index]!;
        const seen = this.passed.has(at);
        // A stop asked about shows the board of its question; and, as any mistake not seen yet, nothing that gives it away.
        const asked = !!quiz && !seen;
        const board = this.shown(asked ? this.boardOf(moment) : index + 1);
        const shapes = asked || (!seen && moment.kind !== 'fine') ? [] : this.scenesOf(index + 1).find((scene) => scene.shapes.length)?.shapes ?? [];
        return {
            moment, seen,
            move: this.moveName(index),
            class: ply.class,
            before: this.evalAfter(moment.gift ? index - 1 : index),
            after: { cp: ply.cp, mate: ply.mate },
            board: { fen: board.fen, last: board.last, shapes },
        };
    }

    /** « Troisième fois en un mois »: a mistake that comes back. */
    private habitOf({ times }: Moment): string {
        return times > 1 ? `${ORDINALS[times] ?? `${times}e`} fois en un mois` : '';
    }

    /** The moves by class: a bar of each side's moves, then the counts side by side. */
    private renderClasses(): void {
        if (!this.reviewed) return;
        const player = this.player;
        const opponent: Color = player === 'white' ? 'black' : 'white';
        const counts = { [player]: classCount(this.reviewed, player, this.firstColor), [opponent]: classCount(this.reviewed, opponent, this.firstColor) } as Record<Color, Record<MoveClass, number>>;
        const names = { [player]: this.namesValue.me ?? 'Toi', [opponent]: this.namesValue.opponent ?? 'Adversaire' } as Record<Color, string>;
        this.classBarsTarget.replaceChildren(...([player, opponent] as Color[]).map((color, index) => {
            const row = document.createElement('div');
            row.className = 'class-bar-row';
            const who = document.createElement('span');
            who.className = 'class-bar-name';
            who.innerHTML = `<i class="side-dot" data-color="${color}"></i>`;
            who.append(names[color]);
            const bar = document.createElement('span');
            bar.className = 'class-bar';
            bar.style.setProperty('--i', String(index));
            const total = SHOWN_CLASSES.reduce((sum, cls) => sum + counts[color][cls], 0) + counts[color].forced;
            for (const cls of [...SHOWN_CLASSES, 'forced'] as MoveClass[]) {
                if (!counts[color][cls]) continue;
                const part = document.createElement('i');
                part.dataset.class = cls;
                part.style.flexGrow = String(counts[color][cls]);
                part.title = `${LABELS[cls]} : ${counts[color][cls]}`;
                bar.append(part);
            }
            if (!total) bar.classList.add('is-empty');
            row.append(who, bar);
            return row;
        }));
        const head = ['', names[player], names[opponent]].map((text, i) => {
            const cell = document.createElement('span');
            cell.className = `head ${i === 1 ? 'is-mine' : ''}`;
            cell.textContent = text;
            return cell;
        });
        const rows = SHOWN_CLASSES.map((cls, index) => {
            const row = document.createElement('div');
            row.className = 'class-row';
            row.style.setProperty('--i', String(index));
            const name = document.createElement('span');
            name.className = 'name';
            name.append(classBadge(cls, false), LABELS[cls]);
            const cell = (color: Color) => {
                const n = counts[color][cls];
                const span = document.createElement('span');
                span.className = `n ${color === player ? 'mine' : 'theirs'} ${n === 0 ? 'is-zero' : ''}`;
                span.textContent = String(n);
                return span;
            };
            row.append(name, cell(player), cell(opponent));
            return row;
        });
        this.classTableTarget.replaceChildren(...head, ...rows);
    }

    /** What to do next: the mistakes to find again, a theme of puzzles. */
    private renderNext(saved: number | null): void {
        if (!this.reviewed) return;
        if (this.hasNextMistakesTarget) {
            const count = saved ?? this.reviewed.filter((p, i) => this.isMine(i) && ['mistake', 'blunder'].includes(p.class) && p.best).length;
            this.nextMistakesTarget.hidden = count === 0;
            this.nextMistakesTextTarget.textContent = `${count} position${count > 1 ? 's' : ''} de cette partie à retrouver`;
        }
        if (this.hasNextThemeTarget) {
            const theme = suggestedTheme(this.reviewed, this.player, this.firstColor, this.phases);
            this.nextThemeTarget.hidden = theme === null;
            if (theme) {
                const titles: Record<string, [string, string]> = {
                    mate: ['Problèmes : les mats', 'Un mat t’a échappé : entraîne ton œil'],
                    opening: ['Problèmes : l’ouverture', 'Ta phase la plus fragile dans cette partie'],
                    middlegame: ['Problèmes : le milieu de partie', 'Ta phase la plus fragile dans cette partie'],
                    endgame: ['Problèmes : les finales', 'Ta phase la plus fragile dans cette partie'],
                };
                this.nextThemeTarget.href = `${this.nextThemeTarget.dataset.base}/${theme}`;
                this.nextThemeTitleTarget.textContent = titles[theme]?.[0] ?? 'Problèmes';
                this.nextThemeTextTarget.textContent = titles[theme]?.[1] ?? '';
            }
        }
    }

    private later(callback: () => void, delay: number): void {
        this.timers.push(window.setTimeout(callback, delay));
    }

    private clearTimers(): void {
        this.timers.forEach((t) => window.clearTimeout(t));
        this.timers = [];
    }

    private onKey = (event: KeyboardEvent): void => {
        if ((event.target as HTMLElement).matches('input, textarea')) return;
        if (this.viewShown !== 'review') return;
        if (event.key === 'ArrowLeft') this.show(Math.max(0, this.current - 1));
        else if (event.key === 'ArrowRight') this.show(Math.min(this.moves.length, this.current + 1));
        else if (event.key === 'ArrowUp') this.first();
        else if (event.key === 'ArrowDown') this.last();
        else if (event.key === 'f') this.flip();
        else return;
        event.preventDefault();
    };
}

function accuracyColor(value: number | null): string {
    if (value === null) return 'var(--color-faint)';
    return value >= 85 ? 'var(--color-sage)' : value >= 70 ? 'var(--color-teal)' : value >= 55 ? 'var(--color-sun)' : 'var(--color-coral)';
}

/** A number that counts up to its value ("87,4"). */
function countUp(element: Element, value: number | null, duration: number): void {
    if (value === null) {
        element.textContent = '—';
        return;
    }
    const format = (n: number) => (n >= 99.95 ? '100' : n.toFixed(1).replace('.', ','));
    if (!duration || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        element.textContent = format(value);
        return;
    }
    const start = performance.now();
    const step = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        element.textContent = format(value * (1 - (1 - t) ** 3));
        if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

/**
 * What the server keeps of a move: with, for an error, the idea it missed (« Mes erreurs », the session's motifs), and
 * what it teaches, to be told again when it comes back in another game.
 */
function toPayload(ply: ReviewedPly, evidence: PlyEvidence | undefined, before: ReviewedPly | undefined, lesson: string | null | undefined): Record<string, unknown> {
    const missed = before && evidence?.best && isError(ply.class) ? gameIdea(before.fen, [before.uci, ...evidence.best.moves]) : null;
    return { fen: ply.fen, san: ply.san, uci: ply.uci, cp: ply.cp, mate: ply.mate, best: ply.best, bestSan: ply.bestSan, class: ply.class, loss: ply.loss, ...(evidence ? { evidence } : {}), ...(missed ? { motif: missed } : {}), ...(lesson ? { lesson } : {}) };
}
