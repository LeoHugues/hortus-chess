import { showSteps } from '../chess/ui/steps.ts';
import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { Chess, type Move } from 'chess.js';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import { BoardView } from '../chess/ui/BoardView.ts';
import { frenchSan, renderMoveList } from '../chess/ui/MoveList.ts';
import { renderMoveTable } from '../chess/ui/MoveTable.ts';
import { toWhitePov } from '../chess/ui/EvalBar.ts';
import { StockfishEngine } from '../chess/infrastructure/StockfishEngine.ts';
import { LichessData, pieceCount, type ExplorerResult } from '../chess/infrastructure/LichessData.ts';
import { gameAccuracy, LABELS, review, type MoveClass, type PositionEval, type ReviewedPly } from '../chess/domain/Review.ts';
import { explainMistake, explainMove, isRecapture } from '../chess/domain/Insight.ts';
import { gameIdea } from '../chess/domain/coach/PuzzleCoach.ts';
import { type Demonstration, type LineKind, worthSaying } from '../chess/domain/coach/Demonstration.ts';
import { investigate, type LineSearch, type PlyEvidence, type ProbeLine } from '../chess/domain/coach/Evidence.ts';
import { type CoachedPly, type CoachOptions, commentLineMove, GameCoach } from '../chess/domain/coach/GameCoach.ts';
import { levelOf } from '../chess/domain/coach/Pedagogy.ts';
import { readLine } from '../chess/domain/coach/LineReading.ts';
import type { Idea } from '../chess/domain/coach/Reasoning.ts';
import { lineScenes, type Scene, served } from '../chess/domain/coach/Staging.ts';
import { betterReason } from '../chess/domain/coach/Words.ts';
import { freeCorner } from '../chess/ui/arrowGeometry.ts';
import { BoardArrows } from '../chess/ui/BoardArrows.ts';
import { SceneBoard, type Shown } from '../chess/ui/SceneBoard.ts';
import {
    classCount, colorOfPly, estimateSeconds, formatDuration, keyMoments, phaseReport, phaseStarts, SHOWN_CLASSES, suggestedTheme,
    type KeyMoment, type PhaseStarts, type ReportPly,
} from '../chess/domain/GameReport.ts';
import { formatEvaluation, winPercent } from '../chess/domain/WinningChances.ts';
import type { Color, Evaluation, Uci } from '../chess/domain/types.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, confetti, type Reward } from '../chess/ui/Celebration.ts';
import { toast } from '../chess/ui/Toast.ts';
import { isReturning, pageAddress, recall, remember } from '../chess/ui/history.ts';
import { Coach, type CoachPart, REACTION_DELAY, type SayOptions } from '../chess/ui/Coach.ts';
import { analysing, commentLine, escapeHtml, moveHeadline, moveScenes, type Line, type MoveScene, reviewFailed, reviewOffer, reviewStart, reviewSummary, reviewUnanalysed, reviewVariation } from '../chess/domain/Michel.ts';
import { openSheet } from '../chess/ui/sheets.ts';

/**
 * The analysis screen. For a game: its report first (the result, Michel's verdict, the accuracies, the
 * curve, the key moments, the moves by class, what to do next), computed in the browser with Stockfish
 * the first time; then the review move by move, each move commented by Michel with its badge on the
 * board, the engine, the opening explorer and the tablebase. For a position or a PGN: the free analysis.
 *
 * The board never changes size nor place (review.css): the report is a view laid over it, Michel speaks
 * in a slot of fixed height, and every strip around the board has its own.
 */
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** The evaluation of the starting position (as the engine sees it), for the first move's swing. */
const START_EVAL = { cp: 20, mate: null };

/** The sign of each class, as on the badges (and in chess books); the book and the thumb are drawn (ICONS). */
export const GLYPHS: Record<MoveClass, string> = { great: '!', best: '★', excellent: '', good: '✓', book: '', inaccuracy: '?!', mistake: '?', miss: '✕', blunder: '??', forced: '→' };
const ICONS: Partial<Record<MoveClass, string>> = {
    excellent: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M7.5 10.5v9H4.75a1.25 1.25 0 0 1-1.25-1.25v-6.5c0-.69.56-1.25 1.25-1.25zm2 9.1V10l3.62-6.04a1.6 1.6 0 0 1 2.93 1.1l-.8 3.94h4.2a2 2 0 0 1 1.97 2.36l-1.27 6.9A2.4 2.4 0 0 1 17.8 20.2H11a1.5 1.5 0 0 1-1.5-.6z"/></svg>',
    book: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M3 5.6c2.9-1 5.9-.9 8 .7v13.1c-2.1-1.5-5.1-1.6-8-.6zM21 5.6c-2.9-1-5.9-.9-8 .7v13.1c2.1-1.5 5.1-1.6 8-.6z"/></svg>',
};
const ERRORS: MoveClass[] = ['inaccuracy', 'mistake', 'miss', 'blunder'];
/** Where « Suivant » stops: the player's slips and feats, the opponent's real mistakes. */
const STOPS_MINE: MoveClass[] = ['great', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const STOPS_THEIRS: MoveClass[] = ['great', 'mistake', 'miss', 'blunder'];
/** The wide screen of review.css: the options beside the board. */
const WIDE = '(min-width: 960px) and (min-height: 600px)';
/** How long a line shown by Michel runs, in moves (plies), when the engine has to look for it. */
const LINE_LENGTH = 8;
const LINE_TITLES: Record<LineKind, string> = { best: 'La meilleure suite', explain: 'Pourquoi ?', chance: 'L’occasion' };
/** The share of the review's progress bar for the evaluations; the rest is for the lines that explain them. */
const SEARCH_SHARE = 80;

/** The timings of the report's reveal and of the review (ms). */
const TIMING = { coach: REACTION_DELAY, ring: 900, ringLight: 600, ringGap: 120, later: 450, celebrate: 2400, holdDelay: 380, holdRepeat: 110, playStep: 700 };

type Accuracy = { white?: number | null; black?: number | null };
type View = 'summary' | 'review';
type State = 'offer' | 'progress' | 'done' | 'error';

/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['board', 'frame', 'badges', 'arrows', 'bestButton', 'previousButton', 'explainButton', 'retryButton', 'nextHint', 'evalBar', 'moves', 'lines', 'topLines', 'engineToggle', 'engineStatus', 'explorer', 'explorerTab', 'tablebase',
        'panelTab', 'panelBody', 'panelArea', 'panelCard', 'moveCard', 'miniGraph', 'coach', 'viewTab', 'reviewView', 'summaryView', 'summaryScroll',
        'graph', 'readout', 'readoutText', 'readoutGo', 'phases', 'accuracyHint', 'moments', 'momentsHint', 'classBars', 'classTable',
        'nextMistakes', 'nextMistakesText', 'nextTheme', 'nextThemeTitle', 'nextThemeText', 'rerunButton', 'nextButton',
        'estimate', 'progress', 'progressFill', 'progressValue', 'progressText', 'fenInput', 'pgnInput', 'importSheet'];
    static values = { pgn: String, fen: String, orientation: String, analysis: Array, accuracy: Object, saveUrl: String, player: String, result: String, names: Object, autoReview: Boolean, explorerUrl: String, ply: { type: Number, default: -1 }, rating: Number };

    declare readonly boardTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly badgesTarget: HTMLElement;
    declare readonly arrowsTarget: HTMLElement;
    declare readonly bestButtonTarget: HTMLButtonElement;
    declare readonly nextButtonTarget: HTMLButtonElement;
    /** The free analysis's arrow back, beside « next » in the bar (templates/_ui/game.html.twig, « steps »). */
    declare readonly previousButtonTarget: HTMLButtonElement;
    declare readonly hasPreviousButtonTarget: boolean;
    declare readonly nextHintTarget: HTMLElement;
    declare readonly hasNextHintTarget: boolean;
    declare readonly explainButtonTarget: HTMLButtonElement;
    declare readonly hasExplainButtonTarget: boolean;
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
    declare readonly momentsHintTarget: HTMLElement;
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
    declare readonly ratingValue: number; // the reviewed player's rating then, 0 if unknown (Michel speaks to their level)
    declare readonly namesValue: { me?: string; opponent?: string };

    private board!: BoardView;
    private arrows!: BoardArrows;
    /** Michel's scenes for the move shown, and the board that turns to each. */
    private scenes: MoveScene[] = [];
    private stage!: SceneBoard;
    /** The line Michel shows (the best one, the punishment of a mistake, the chance missed), when there is one. */
    private line: Demonstration | null = null;
    private lineId = 0;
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
    private reviewed: CoachedPly[] | null = null;
    /** Michel's reading of the review (domain/coach), for the review it was made from. */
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
    /** The ply of the move just found again (« Réessayer »), as long as it is shown: Michel praises it. */
    private praised: number | null = null;
    /** The engine's best move from the position on the board. */
    private engineMove: Uci | null = null;
    /** « Réessayer »: the player's move to find again (its ply, and the move to find). */
    private retrying: { ply: number; best: Uci; bestSan: string; played: string } | null = null;
    private held = false;
    private selected: number | null = null;
    private miniBoards: Api[] = [];
    private timers: number[] = [];
    private resizeObserver: ResizeObserver | null = null;
    private verdictSaid = false;
    private verdict: ReturnType<typeof reviewSummary> | null = null;
    /** Where Michel stands in the review, over the board: the report takes him into its page (placeCoach()). */
    private coachSlot: Comment | null = null;

    connect(): void {
        this.address = pageAddress();
        const token = document.querySelector<HTMLMetaElement>('meta[name="lichess-token"]')?.content ?? null;
        this.lichessData = new LichessData(token);
        this.load(this.pgnValue, this.fenValue);
        this.gameMoves = this.moves;
        if (this.hasCoachTarget) {
            this.coachSlot = document.createComment(' Michel ');
            this.coachTarget.before(this.coachSlot);
            this.coach = new Coach(this.coachTarget);
        }
        this.board = new BoardView(this.boardTarget, {
            fen: this.fenAt(this.current),
            orientation: this.orientationValue || 'white',
            movable: 'both',
            settings: playerSettings(),
            onMove: (_uci, move) => this.onMove(move),
        });
        this.arrows = new BoardArrows(this.arrowsTarget, () => this.board.ground);
        this.stage = new SceneBoard(this.board, this.arrows, () => this.restaged());
        if (this.analysisValue.length && this.analysisValue.length <= this.moves.length) {
            this.reviewed = this.analysisValue;
            this.accuracy = this.accuracyValue;
        }
        this.phases = phaseStarts([this.startFen, ...this.gameMoves.map((m) => m.after)]);
        // The engine runs by itself on a free analysis; on a game, Michel's review comes first.
        this.engineToggleTarget.checked = !this.isGame;
        this.selectPanel(this.isGame && this.reviewed ? 'move' : 'engine');
        this.element.addEventListener('keydown', this.onKey);
        // A phone: the options open over the board; a wide screen shows them beside it (layout()).
        this.resizeObserver = new ResizeObserver(() => this.layout());
        this.resizeObserver.observe(this.element);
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
            this.speak(reviewOffer(estimate), this.plainTitle('Analyse de la partie'), { animate: false });
        }
    }

    disconnect(): void {
        if (this.isGame) remember('review', { view: this.viewShown, ply: this.moves === this.gameMoves ? this.current : 0 }, this.address);
        this.engine?.terminate();
        this.stage?.close();
        this.board?.destroy();
        this.destroyMiniBoards();
        this.resizeObserver?.disconnect();
        this.timers.forEach((t) => window.clearTimeout(t));
        window.clearTimeout(this.commentTimer);
        window.clearTimeout(this.holdTimer);
        window.clearTimeout(this.playTimer);
        this.element.removeEventListener('keydown', this.onKey);
    }

    /**
     * Michel at the top of the report, a part of its page that scrolls away with it; in the review, in his place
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

    /** From the report to the game, move by move, from the start. */
    startReview(): void {
        this.leaveVariation();
        this.show(0, true, false);
        this.setView('review');
    }

    /** A key moment, or the move picked on the curve: the review at that move. */
    openAt(event: Event): void {
        const ply = Number((event.currentTarget as HTMLElement).dataset.ply ?? 0);
        this.leaveVariation();
        this.show(ply, true, false);
        this.setView('review');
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
            if (speak) this.renderComment(0);
        } else {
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
     * « Suivant »: the moves are played one by one, slowly enough to follow the game, up to the next moment
     * where Michel has something to say (a slip, a feat); else the next move. Tapped again while the moves
     * go by, it goes straight to that moment.
     */
    nextMoment(): void {
        if (this.playTarget !== null) {
            const target = this.playTarget;
            this.stopPlayback();
            this.show(target);
            return;
        }
        const target = this.nextStop();
        if (target === null) return;
        if (target === this.current + 1) {
            this.show(target);
            return;
        }
        this.playTarget = target;
        this.element.classList.add('is-playing');
        window.clearTimeout(this.commentTimer);
        this.speak({ text: `Regarde la partie jusqu’à <strong>${escapeHtml(this.moveName(target - 1))}</strong>…`, mood: 'think' }, this.plainTitle('La partie défile'), { animate: false });
        this.renderActions();
        const step = () => {
            if (this.playTarget === null) return;
            const ply = this.current + 1;
            if (ply >= target) {
                this.stopPlayback();
                this.show(target);
                return;
            }
            this.show(ply, true, true, true);
            this.playTimer = window.setTimeout(step, TIMING.playStep);
        };
        step();
    }

    private stopPlayback(): void {
        if (this.playTarget === null) return;
        window.clearTimeout(this.playTimer);
        this.playTarget = null;
        this.element.classList.remove('is-playing');
    }

    private explainable(): boolean {
        const ply = this.plyAt(this.current);
        return !!ply && ERRORS.includes(ply.class);
    }

    private nextStop(): number | null {
        if (this.current >= this.moves.length) return null;
        if (this.variationFrom !== null || !this.reviewed || !this.isGame) return this.current + 1;
        for (let ply = this.current + 1; ply <= this.moves.length; ply++) {
            const reviewed = this.reviewed[ply - 1];
            if (!reviewed) return ply;
            if ((this.isMine(ply - 1) ? STOPS_MINE : STOPS_THEIRS).includes(reviewed.class)) return ply;
        }
        return this.moves.length;
    }

    /** « Meilleur »: the move to play and the line after it; after the opponent's mistake, the answer to it. */
    async playBest(): Promise<void> {
        if (this.playDemonstration('best')) return;
        const ply = this.plyAt(this.current);
        const played = this.moves[this.current - 1]?.lan;
        if (this.theirMistake()) await this.playLine(this.current, this.answer()?.uci ?? null, 'best');
        else if (ply?.best && ply.best !== played) await this.playLine(this.current - 1, ply.best, 'best');
        else await this.playLine(this.current, null, 'best');
    }

    /** « Expliquer »: after a mistake, the answer that punishes it, or the chance it misses, played out. */
    async explain(): Promise<void> {
        if (!this.explainable() || this.playDemonstration('explain')) return;
        await this.playLine(this.current, this.answer()?.uci ?? null, 'explain');
    }

    /** The line Michel's words are about, kept with the review: the same moves and the same gain as in the bubble, at once. */
    private playDemonstration(kind: 'best' | 'explain'): boolean {
        const shown = this.demonstration(kind);
        if (!shown) return false;
        this.lineId++;
        window.clearTimeout(this.commentTimer);
        // Played on from the move shown, the first move has its own sound.
        if (shown.from < this.current) feedback().play('select');
        this.showLine(shown);
        return true;
    }

    private demonstration(kind: 'best' | 'explain'): Demonstration | null {
        if (this.reviewing || !this.plyAt(this.current)) return null;
        return this.gameCoach()?.demonstrate(this.current - 1, kind) ?? null;
    }

    /** Whether the move shown is a mistake of the opponent: what matters then is the player's answer. */
    private theirMistake(): boolean {
        const ply = this.plyAt(this.current);
        return !!ply && !this.isMine(this.current - 1) && ERRORS.includes(ply.class);
    }

    /** The best answer to the move shown, from the review, and whether it is the one the game went on with. */
    private answer(): { uci: Uci; san: string; played: boolean } | null {
        return this.answerTo(this.current);
    }

    private answerTo(at: number): { uci: Uci; san: string; played: boolean } | null {
        const next = this.plyAt(at) ? this.reviewed?.[at] : undefined;
        return next?.best && next.bestSan ? { uci: next.best, san: next.bestSan, played: next.best === this.gameMoves[at]?.lan } : null;
    }

    /**
     * « Réessayer »: back before one's own mistake, to find a better move. The right one is praised and
     * played as a variation; another is taken back.
     */
    retry(): void {
        const ply = this.plyAt(this.current);
        if (!this.retryable() || !ply?.best || !ply.bestSan) return;
        this.stopPlayback();
        const target = this.current;
        this.show(target - 1, true, false);
        this.retrying = { ply: target, best: ply.best, bestSan: ply.bestSan, played: ply.san };
        this.element.classList.add('is-retrying');
        // The player's turn to look: nothing is shown on the board.
        this.stage.close();
        feedback().play('select');
        window.clearTimeout(this.commentTimer);
        this.speak({ text: `À toi de jouer : trouve mieux que <strong>${escapeHtml(frenchSan(ply.san))}</strong>.`, mood: 'think', tone: 'sun' }, this.plainTitle('Nouvelle tentative'));
        this.renderActions();
    }

    /** A move played during « Réessayer »: the right one, or another try. */
    private tried(move: Move): boolean {
        const attempt = this.retrying;
        if (!attempt || this.current !== attempt.ply - 1) return false;
        if (move.lan === attempt.best) {
            this.retrying = null;
            this.element.classList.remove('is-retrying');
            feedback().play('success');
            return false; // played on as a variation, then praised (renderComment)
        }
        if (move.lan === this.gameMoves[attempt.ply - 1]?.lan) {
            this.speak({ text: `C’est le coup de la partie, <strong>${escapeHtml(frenchSan(attempt.played))}</strong> : cherche autre chose !`, mood: 'think', tone: 'sun' }, this.plainTitle('Nouvelle tentative'));
        } else {
            this.speak({ text: `<strong>${escapeHtml(frenchSan(move.san))}</strong> ? Pas tout à fait… Essaie encore.`, mood: 'oops', tone: 'sun' }, this.plainTitle('Nouvelle tentative'));
        }
        feedback().play('error');
        window.setTimeout(() => this.board.setPosition(this.fenAt(this.current), this.current > 0 ? this.moves[this.current - 1]!.lan : null), 450);
        return true;
    }

    private retryable(): boolean {
        const ply = this.plyAt(this.current);
        return !!ply && this.isGame && this.isMine(this.current - 1) && ERRORS.includes(ply.class) && !!ply.best;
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

    /** Plays a line as a variation from a ply: a first move (if known), then the engine's best line. */
    private async playLine(from: number, first: Uci | null, kind: 'best' | 'explain'): Promise<void> {
        if (this.reviewing) return;
        const fen = this.fenAt(from);
        if (new Chess(fen).isGameOver()) return;
        const id = ++this.lineId;
        feedback().play('select');
        window.clearTimeout(this.commentTimer);
        this.speak({ text: kind === 'best' ? 'Je cherche la meilleure suite…' : 'Regarde bien, je te montre…', mood: 'think' }, this.plainTitle(LINE_TITLES[kind]), { animate: false });
        this.setLineBusy(true);
        let ucis: Uci[] = first ? [first] : [];
        let end: { cp: number | null; mate: number | null } | null = null;
        try {
            this.engine ??= new StockfishEngine();
            const start = first ? new Chess(fen) : null;
            start?.move({ from: first!.slice(0, 2), to: first!.slice(2, 4), promotion: first![4] });
            const searched = start ? start.fen() : fen;
            const result = await this.engine.search(searched, { depth: 16, movetime: 1200 });
            const pv = result.lines[0]?.pv ?? (result.best ? [result.best] : []);
            if (result.lines[0]) end = toWhitePov(result.lines[0], new Chess(searched).turn());
            ucis = [...ucis, ...pv];
        } catch {
            // Without the engine, the first move alone.
        }
        this.setLineBusy(false);
        if (id !== this.lineId || !this.element.isConnected) return;
        // Read on the moves shown, so that « à la fin » is where the player arrives.
        const moves = ucis.slice(0, LINE_LENGTH);
        this.showLine({ kind, from, moves, outcome: worthSaying(readLine(fen, moves, end, from > 0 ? this.fenAt(from - 1) : fen), fen) });
    }

    /** A line of Michel's on the board, from a ply: its first move is played, « Suivant » goes on. */
    private showLine(shown: Demonstration): void {
        const { from } = shown;
        const chess = new Chess(this.fenAt(from));
        const line: Move[] = [];
        for (const uci of shown.moves) {
            try {
                line.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }));
            } catch {
                break;
            }
        }
        if (!line.length) {
            this.renderComment(0);
            return;
        }
        if (!this.isGame) {
            this.moves = [...this.moves.slice(0, from), ...line];
            this.gameMoves = this.moves;
            this.pristine = false;
            if (this.reviewed && this.reviewed.length > from) this.reviewed = this.reviewed.slice(0, from);
            this.show(from + 1);
            return;
        }
        if (this.variationFrom === null) this.engineBeforeVariation = this.engineToggleTarget.checked;
        this.variationFrom = this.variationFrom === null ? from : Math.min(this.variationFrom, from);
        this.moves = [...this.moves.slice(0, from), ...line];
        this.line = { ...shown, moves: line.map((m) => m.lan) };
        this.element.classList.add('is-variation');
        // The line speaks for itself: the engine's own arrow would cover Michel's.
        this.engineToggleTarget.checked = false;
        this.show(from + 1);
    }

    private setLineBusy(busy: boolean): void {
        this.element.classList.toggle('is-searching', busy);
        this.bestButtonTarget.setAttribute('aria-busy', String(busy));
    }

    /** The actions that depend on the move shown: what « Meilleur », « Expliquer » and « Suivant » can do. */
    private renderActions(): void {
        const ply = this.plyAt(this.current);
        const over = new Chess(this.fenAt(this.current)).isGameOver();
        const played = this.moves[this.current - 1]?.lan;
        const theirs = this.theirMistake();
        const better = !theirs && ply?.best && ply.best !== played;
        this.bestButtonTarget.disabled = !better && over;
        this.bestButtonTarget.title = better ? 'Jouer le meilleur coup et sa suite' : theirs ? 'Ta meilleure réponse et sa suite' : 'La meilleure suite depuis ici';
        // The game over on that move (a stalemate): there is something to show only if a chance was missed.
        if (this.hasExplainButtonTarget) this.explainButtonTarget.disabled = !this.explainable() || (over && !this.demonstration('explain'));
        if (this.hasRetryButtonTarget) {
            this.retryButtonTarget.disabled = !this.retryable() && !this.retrying;
            this.retryButtonTarget.classList.toggle('is-active', this.retrying !== null);
        }
        if (!this.hasNextHintTarget) {
            // The free analysis: « Suivant » is the next move.
            if (this.hasPreviousButtonTarget) showSteps(this.previousButtonTarget, this.nextButtonTarget, this.current, this.moves.length);
            else this.nextButtonTarget.disabled = this.current >= this.moves.length;
            return;
        }
        if (this.playTarget !== null) {
            this.nextButtonTarget.disabled = false;
            this.nextHintTarget.textContent = `Passer → ${this.moveName(this.playTarget - 1)}`;
            this.nextButtonTarget.setAttribute('aria-label', `Aller directement à ${this.moveName(this.playTarget - 1)}`);
            return;
        }
        const target = this.nextStop();
        this.nextButtonTarget.disabled = target === null;
        this.nextHintTarget.textContent = target !== null && target > this.current + 1 ? this.moveName(target - 1) : '';
        this.nextButtonTarget.setAttribute('aria-label', target !== null && target > this.current + 1 ? `Suivant : les coups jusqu’à ${this.moveName(target - 1)}` : 'Coup suivant');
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
        void navigator.clipboard?.writeText(this.fenAt(this.shownPly)).then(() => toast('FEN copiée.'));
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
        this.line = null;
        this.lineId++;
        this.element.classList.remove('is-variation');
        this.engineToggleTarget.checked = this.engineBeforeVariation;
        this.show(from, true, false);
    }

    // —— The review of the game by Michel and Stockfish ——

    async runReview(): Promise<void> {
        if (!this.gameMoves.length || this.reviewing) return;
        this.leaveVariation();
        this.reviewing = true;
        this.engine ??= new StockfishEngine();
        this.engine.stop();
        this.engineToggleTarget.checked = false;
        this.engineToggleTarget.disabled = true;
        this.rerunButtonTargets.forEach((b) => (b.disabled = true));
        this.clearTimers();
        this.reviewed = null;
        this.verdictSaid = false;
        this.analyse();
        this.setState('progress');
        this.setView('summary', false);
        this.summaryScrollTarget.scrollTo({ top: 0, behavior: 'smooth' });
        this.resetSummary();

        const positions = [this.startFen, ...this.gameMoves.map((m) => m.after)];
        const evals: PositionEval[] = [];
        // The engine's best line in each position: what Michel reads the moves with (domain/coach/Evidence.ts).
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
                    this.speak(analysing(progress), this.plainTitle('Analyse en cours'));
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
            this.speak(reviewFailed(), this.plainTitle('Analyse interrompue'));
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
        const evidence = await this.investigate(reviewedPlies, probes);
        reviewedPlies.forEach((p, i) => {
            if (ERRORS.includes(p.class) && seconds[i]) evidence[i] = { ...(evidence[i] ?? {}), second: seconds[i]! };
        });
        if (!this.element.isConnected) return;
        this.renderProgress(100, positions.length, positions.length, performance.now() - started);
        this.accuracy = { white: gameAccuracy(reviewedPlies, evals, 'white'), black: gameAccuracy(reviewedPlies, evals, 'black') };
        this.reviewed = reviewedPlies.map((p, i) => ({ san: p.san, cp: p.cp, mate: p.mate, best: p.best, bestSan: p.bestSan, class: p.class, loss: p.loss, evidence: evidence[i] }));
        this.reviewing = false;
        this.engineToggleTarget.disabled = false;
        this.rerunButtonTargets.forEach((b) => (b.disabled = false));
        feedback().play('success');
        this.setState('done');
        this.panelTabTargets.forEach((tab) => tab.dataset.panel === 'move' && (tab.hidden = false));
        this.selectPanel('move');
        this.renderSummary('full');
        this.show(this.current, true, false);
        if (this.saveUrlValue && this.pristine) {
            try {
                const feats = this.isGame ? (this.gameCoach()?.feats(this.player).map((f) => f.code) ?? []) : [];
                const answer = await postJson<{ reward: Reward; mistakes: number }>(this.saveUrlValue, { plies: reviewedPlies.map((p, i) => toPayload(p, evidence[i], reviewedPlies[i - 1])), accuracy: this.accuracy, feats });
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
     * move makes, the recaptures that lose. Without them, Michel comments the old way.
     */
    private async investigate(plies: ReviewedPly[], probes: Array<ProbeLine | null>): Promise<Array<PlyEvidence | undefined>> {
        const engine = this.engine;
        if (!engine) return [];
        const search: LineSearch = async (fen, options) => {
            const line = (await engine.search(fen, options)).lines[0];
            return line ? { cp: line.cp, mate: line.mate, pv: line.pv } : null;
        };
        try {
            return await investigate(plies.map((p) => ({ fen: p.fen, uci: p.uci, class: p.class })), probes, search, (done, total) => {
                if (!this.element.isConnected) throw new Error('gone');
                const progress = SEARCH_SHARE + Math.round((done / total) * (100 - SEARCH_SHARE));
                this.progressFillTarget.style.transform = `scaleX(${progress / 100})`;
                this.progressValueTarget.textContent = `${progress} %`;
                this.progressTarget.setAttribute('aria-valuenow', String(progress));
                this.progressTextTarget.textContent = 'Michel cherche les idées de chaque coup…';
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
        if (this.stage.on === 'before') {
            // On the position before the move shown: the move Michel gives there goes on with its line, another replaces the
            // game's.
            const ply = this.plyAt(this.current);
            if (ply?.best === move.lan && this.isMine(this.current - 1)) {
                feedback().play(moveCue(move));
                void this.playBest();
                return;
            }
            this.current--;
            this.stage.close();
        }
        const found = this.retrying !== null && this.current === this.retrying.ply - 1 && move.lan === this.retrying.best;
        if (this.tried(move)) return;
        feedback().play(moveCue(move));
        if (found) this.praised = this.current + 1;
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
        this.line = null;
        // A game: a move of one's own opens a variation, the game stays as it was.
        if (this.variationFrom === null || this.current < this.variationFrom) {
            if (this.variationFrom === null) this.engineBeforeVariation = this.engineToggleTarget.checked;
            this.variationFrom = this.current;
        }
        this.moves = [...this.moves.slice(0, this.current), move];
        this.element.classList.add('is-variation');
        this.engineToggleTarget.checked = true;
        this.show(this.current + 1, false);
    }

    /** Shows a ply. `passing`: a move « Suivant » plays on its way to a moment (no word, no drawing). */
    private show(ply: number, setBoard = true, sound = true, passing = false): void {
        if (!passing) this.stopPlayback();
        if (this.retrying && ply !== this.retrying.ply - 1) {
            this.retrying = null;
            this.element.classList.remove('is-retrying');
        }
        const ahead = ply > this.shownPly;
        if (setBoard) {
            // Gone back before the move to show a better one: the game's comes first, so that only the next one is seen to move.
            if (this.stage.on === 'before' && ply > this.current) this.board.setPosition(...this.position(this.current));
            this.board.setPosition(...this.position(ply));
            if (sound && ahead && ply > 0) feedback().play(moveCue(this.moves[ply - 1]!));
        }
        this.stage.close();
        this.current = ply;
        if (this.praised !== ply) this.praised = null;
        this.engineMove = null;
        this.board.setShapes([]);
        this.renderMoves();
        if (passing) this.badgesTarget.replaceChildren();
        else {
            this.scenes = this.scenesOf(ply);
            this.stage.open(this.scenes, { after: this.shown(ply), before: this.shown(Math.max(0, ply - 1)) }, { settled: !sound });
            this.renderComment();
            this.renderBadge(true);
        }
        this.renderMoveCard();
        this.renderCursor();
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

    /** The board has gone back before the move shown, or returned to it: what goes with a position follows. */
    private restaged(): void {
        this.engineMove = null;
        this.renderEngineArrow();
        this.renderBadge(true);
        this.analyse();
        if (this.panelShown === 'explorer') void this.explore();
        void this.tablebase();
    }

    /** The ply on the board: the one before the move shown, while Michel shows what to play instead. */
    private get shownPly(): number {
        return this.stage?.on === 'before' ? this.current - 1 : this.current;
    }

    private shown(ply: number): Shown {
        return { fen: this.fenAt(ply), last: ply > 0 ? this.moves[ply - 1]!.lan : null };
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
     * What to see at the move shown: after one's own error, the move it should have been; after the
     * opponent's, the move that punishes it; after a good move, a better one if there was.
     */
    private idea(): { uci: Uci; san: string; label: string; from: number } | null {
        const ply = this.plyAt(this.current);
        if (!ply || ply.class === 'forced') return null;
        const played = this.moves[this.current - 1]?.lan;
        const answer = this.theirMistake() ? this.answer() : null;
        if (answer) return { uci: answer.uci, san: answer.san, label: answer.played ? 'Bien répondu :' : 'Ta meilleure réponse :', from: this.current };
        if (!ply.best || !ply.bestSan || ply.best === played) return null;
        return { uci: ply.best, san: ply.bestSan, label: ERRORS.includes(ply.class) ? 'Mieux :' : 'Encore mieux :', from: this.current - 1 };
    }

    /**
     * What Michel reads in a move: his scenes (domain/coach), with the ideas behind them when the review kept the engine's
     * lines; else what the position alone tells (domain/Insight.ts), and, after a mistake, the answer that punishes it.
     */
    private reading(at: number): { scenes: Scene[]; phrases: string[]; ideas?: readonly Idea[] } {
        const move = this.moves[at - 1];
        if (!move) return { scenes: [], phrases: [] };
        const viewer = this.isGame ? this.player : null;
        // The same when one comes back to the game from a line he has just shown.
        const coach = this.gameCoach();
        const ply = this.plyAt(at);
        const commentary = coach && ply ? coach.commentAt(at - 1) : null;
        if (commentary) return commentary;
        if (coach && this.line && at > this.line.from) return commentLineMove(this.moves, at - 1, this.phases, this.coachOptions(), this.line.beyond);
        if (ply && ERRORS.includes(ply.class)) return explainMistake(move.before, move.lan, this.answerTo(at)?.uci ?? null, { viewer });
        return explainMove(move.before, move.lan, { viewer });
    }

    /**
     * The scenes of a move. A move of the review has them all, the better move included; off the game, or on a board
     * without Michel's bubble to turn them, there is one: the first drawing on the position shown.
     */
    private scenesOf(at: number): MoveScene[] {
        if (this.praised === at) return [this.praise(at)];
        if (this.coach && this.line && at > this.line.from) return this.lineScenes(this.line, at);
        const ply = this.plyAt(at);
        const { scenes } = this.reading(at);
        if (ply && this.coach) {
            const best = ply.best && ply.bestSan ? { uci: ply.best, san: frenchSan(ply.bestSan) } : null;
            return moveScenes(ply.class, frenchSan(ply.san), best, this.isMine(at - 1), this.moves[at - 1]!.before, scenes);
        }
        return scenes.filter((scene) => scene.on === 'after' && scene.shapes.length).slice(0, 1).map((scene) => ({ ...scene, text: scene.phrases.join(' '), mood: 'think' }));
    }

    /** The scenes of a move of the line he plays out. */
    private lineScenes(line: Demonstration, at: number): MoveScene[] {
        const move = this.moves[at - 1]!;
        const step = at - 1 - line.from;
        const voice = this.coachOptions();
        const own = commentLine(line.kind, frenchSan(move.san), step === 0, line.better ? betterReason(line.better, voice) : '');
        return lineScenes(line, step, own.text, this.reading(at), move, voice).map(({ on, phrases, shapes }) => ({ ...own, text: phrases.join(' '), on, shapes }));
    }

    /** The praise of a move found again: the reason Michel had given for it, or what it does. */
    private praise(at: number): MoveScene {
        const move = this.moves[at - 1]!;
        const san = `<strong>${escapeHtml(frenchSan(move.san))}</strong>`;
        const better = this.gameCoach()?.betterAt(at - 1);
        const why = better ? betterReason(better, this.coachOptions()) : '';
        const praise = { mood: 'cheer', tone: 'good', on: 'after' } as const;
        if (better && why) return { ...praise, text: `Bravo, c’était ${san}, ${why}.`, shapes: served(better, move.after) };
        const [scene] = this.reading(at).scenes;
        return { ...praise, text: [`Bravo, ${san} ! C’était le coup à jouer.`, ...(scene?.phrases ?? [])].join(' '), shapes: scene?.shapes ?? [] };
    }

    private gameCoach(): GameCoach | null {
        if (!this.reviewed) return null;
        if (this.coachCache?.for !== this.reviewed) {
            this.coachCache = { for: this.reviewed, coach: GameCoach.of(this.reviewed, this.gameMoves, this.phases, this.coachOptions()) };
        }
        return this.coachCache.coach;
    }

    private coachOptions(): CoachOptions {
        return { viewer: this.isGame ? this.player : null, level: levelOf(this.isGame ? this.ratingValue : null) };
    }

    /**
     * Michel speaks in the review's bubble: a headline (the move's quality and the evaluation, or what
     * the line is), then his words.
     */
    /**
     * Michel's words in the review and the report are read, move after move: they are there at once, with
     * the board, not written word by word.
     */
    private speak(line: Line, title: string, options: SayOptions = {}): void {
        this.coach?.say(line, { ...options, animate: false, titleHtml: title });
    }

    /** The scenes in the bubble, from the first; as the reader turns to one, the board shows it. */
    private sayScenes(parts: CoachPart[]): void {
        this.stage.rewind();
        this.coach?.sayParts(parts, (index) => {
            this.stage.turnTo(index);
            this.renderEngineArrow();
        });
    }

    /**
     * A scene in the bubble. Its headline: the move's badge, « e6 est le meilleur »; what to play « à la place de e6 » when
     * that comes next; and the evaluation of the position shown.
     */
    private scenePart(scene: MoveScene, index: number, ply: ReportPly): CoachPart {
        const san = frenchSan(ply.san);
        const instead = index > 0 && scene.on === 'before';
        const head = instead
            ? `<span class="coach-head-text">À la place de ${escapeHtml(san)}</span>`
            : `${classBadge(ply.class, false).outerHTML}<span class="coach-head-text" data-class="${ply.class}">${escapeHtml(moveHeadline(ply.class, san))}</span>`;
        const evaluation = frenchEval(this.evalAfter(scene.on === 'before' ? this.current - 1 : this.current));
        const [sign] = scene.shapes;
        return { line: scene, titleHtml: `${head}<span class="coach-head-eval">${evaluation}</span>`, colour: sign?.tone };
    }

    private plainTitle(text: string): string {
        return `<span class="coach-head-text">${escapeHtml(text)}</span>`;
    }

    /**
     * Michel's word on the move shown, with the board; while a long press runs through the moves, once they
     * stop going by (120 ms).
     */
    private renderComment(delay = this.held ? TIMING.coach : 0): void {
        window.clearTimeout(this.commentTimer);
        if (!this.coach || this.viewShown !== 'review') return;
        this.commentTimer = window.setTimeout(() => {
            if (!this.coach) return;
            if (this.praised === this.current && this.scenes[0]) {
                this.speak(this.scenes[0], this.plainTitle('Trouvé !'));
                return;
            }
            if (this.variationFrom !== null && this.current > this.variationFrom) {
                const { line } = this;
                const title = this.plainTitle(`${line ? LINE_TITLES[line.kind] : 'Ta variante'} · ${this.moveName(this.current - 1)}`);
                if (line && this.current > line.from) this.sayScenes(this.scenes.map((scene) => ({ line: scene, titleHtml: title, colour: scene.shapes[0]?.tone })));
                else this.speak(reviewVariation(frenchSan(this.moves[this.current - 1]!.san), this.scenes[0]?.text), title);
                return;
            }
            if (!this.reviewed) {
                const [scene] = this.scenes;
                this.speak(scene ?? reviewUnanalysed(), this.current > 0 ? this.plainTitle(this.moveName(this.current - 1)) : '');
                return;
            }
            if (this.current === 0) {
                this.speak(reviewStart(), this.plainTitle('Position de départ'));
                return;
            }
            const ply = this.plyAt(this.current);
            if (!ply) {
                this.speak({ text: 'Ce coup n’est pas dans l’analyse : le moteur te dira ce qu’il en pense.', mood: 'think' }, this.plainTitle(this.moveName(this.current - 1)));
                return;
            }
            this.sayScenes(this.scenes.map((scene, i) => this.scenePart(scene, i, ply)));
            if (ply.class === 'blunder' && this.isMine(this.current - 1)) feedback().play('heavy');
        }, delay);
    }

    /** The badge of the move's class, dropped on the square it went to once the piece is there. */
    private renderBadge(animate: boolean): void {
        this.badgesTarget.replaceChildren();
        const ply = this.plyAt(this.current);
        const move = this.moves[this.current - 1];
        if (!ply || !move || this.stage.on === 'before') return;
        const file = move.to.charCodeAt(0) - 97;
        const rank = Number(move.to[1]);
        const white = this.board.orientation === 'white';
        const [column, row] = white ? [file, 8 - rank] : [7 - file, rank - 1];
        // In the corner of the square where it hides none of Michel's arrows; inside the square along the board's edge.
        const strokes = this.scenes.flatMap(({ on, shapes }) => (on === 'after' ? shapes.filter((shape) => shape.kind !== 'ring') : []));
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

    /** The panel's « Partie » tab: the move shown, what it cost and what was better. */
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
        const best = document.createElement('div');
        best.className = 'move-card-best';
        const idea = this.idea();
        if (idea) {
            const text = document.createElement('span');
            text.innerHTML = `${idea.label} <strong>${escapeHtml(frenchSan(idea.san))}</strong>`;
            const tryIt = document.createElement('button');
            tryIt.type = 'button';
            tryIt.className = 'move-card-try';
            tryIt.textContent = 'Essayer';
            tryIt.addEventListener('click', () => {
                if (idea.from !== this.current) this.show(idea.from, true, false);
                this.playUci(idea.uci);
            });
            best.append(text, tryIt);
        } else {
            const text = document.createElement('span');
            text.className = 'muted';
            text.textContent = this.current === 0 ? 'Touche la courbe pour aller à un coup.' : ply ? (ply.class === 'forced' ? 'Le seul coup possible.' : 'Rien de mieux à jouer.')
                : this.line ? 'La ligne de Michel : « Suivant » la déroule, la croix te ramène à la partie.' : 'Hors de la partie : le moteur juge.';
            best.append(text);
        }
        card.append(best);
    }

    /** The engine's live lines for the position shown, when it is on. */
    private analyse(): void {
        const at = this.shownPly;
        const fen = this.fenAt(at);
        const id = ++this.searchId;
        if (this.reviewing) {
            // The engine is Michel's for now: the bar shows nothing yet.
            this.renderEval(null);
            return;
        }
        if (!this.engineToggleTarget.checked) {
            this.engine?.stop();
            this.linesTarget.replaceChildren();
            this.renderTopLinesOff();
            this.engineStatusTarget.textContent = 'Stockfish 19, dans ton téléphone';
            const stored = this.plyAt(at);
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

    /** The engine's move, on a board where Michel shows nothing: one message at a time. */
    private renderEngineArrow(): void {
        const free = !!this.engineMove && !this.stage.drawn && this.praised === null;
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
        const chess = new Chess(this.fenAt(this.shownPly));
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
        if (available === 'move') this.renderMiniCurve();
    }

    /**
     * Where the options go. The free analysis: a sheet over the board on a phone, beside it on a wide
     * screen. A game's review: under the board when they fit, else over it from the last button.
     */
    private layout(): void {
        const compact = this.isBoardLayout ? !window.matchMedia(WIDE).matches : this.panelAreaTarget.clientHeight < 96;
        this.element.classList.toggle('is-compact', compact);
        if (!compact) this.closePanel();
        if (this.reviewed && this.hasSummaryViewTarget) this.renderCurves();
    }

    private async explore(): Promise<void> {
        const fen = this.fenAt(this.shownPly);
        if (this.shownPly > 40) {
            this.explorerTarget.textContent = 'L’explorateur couvre les 20 premiers coups.';
            return;
        }
        if (!this.explorerTarget.childElementCount) this.explorerTarget.textContent = 'Chargement…';
        const result = await this.lichessData.explorer(fen, this.explorerDb);
        if (fen !== this.fenAt(this.shownPly)) return;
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
        const fen = this.fenAt(this.shownPly);
        if (pieceCount(fen) > 7) {
            this.tablebaseTarget.hidden = true;
            return;
        }
        const result = await this.lichessData.tablebase(fen);
        if (!result || fen !== this.fenAt(this.shownPly)) return;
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
        this.accuracyHintTarget.textContent = 'Michel compte…';
        this.phasesTarget.replaceChildren();
        this.phasesTarget.classList.add('is-waiting');
        this.graphTarget.replaceChildren();
        this.readoutTextTarget.innerHTML = '<span class="readout-hint">Elle se dessine pendant l’analyse…</span>';
        this.readoutGoTarget.disabled = true;
        this.selected = null;
        this.destroyMiniBoards();
        this.momentsTarget.replaceChildren();
    }

    /**
     * The report, revealed in order: Michel speaks at once, the rings fill and count (0 ms, then 120 ms),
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
        // Michel's verdict.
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
            this.speak(reviewOffer(formatDuration(estimateSeconds(this.gameMoves.length + 1, 1.1))), this.plainTitle('Analyse de la partie'), { animate });
            return;
        }
        if (state === 'error') {
            this.speak(reviewFailed(), this.plainTitle('Analyse interrompue'), { animate });
            return;
        }
        if (state === 'progress' || !this.reviewed) return;
        const mine = this.reviewed.filter((_, i) => this.isMine(i));
        const result = (['win', 'loss', 'draw'].includes(this.resultValue) ? this.resultValue : null) as 'win' | 'loss' | 'draw' | null;
        // The verdict is drawn once; going back to the report shows it again as it was.
        if (!this.verdictSaid) this.verdict = this.withStory(reviewSummary(this.accuracy[this.player] ?? null, mine.filter((p) => p.class === 'blunder').length, mine.filter((p) => p.class === 'mistake').length, result), result);
        this.speak(this.verdict!, this.plainTitle('Le bilan'), { animate: animate && !this.verdictSaid });
        this.verdictSaid = true;
    }

    /** The word of the game and the player's fine moves (domain/coach), before the accuracy. */
    private withStory(summary: Line, result: 'win' | 'loss' | 'draw' | null): Line {
        const coach = this.isGame ? this.gameCoach() : null;
        const story = coach?.story(this.player, result, this.firstColor);
        if (!coach || !story) return summary;
        const feats = coach.feats(this.player);
        const mentions = feats.length ? ` ${feats.length > 1 ? 'Tes beaux coups' : 'Ton beau coup'} : ${feats.map((f) => `${f.label.toLowerCase()} (${escapeHtml(this.moveName(f.ply))})`).join(', ')}.` : '';
        return { text: `<strong>${escapeHtml(story.title)}.</strong> ${story.text}${mentions} ${summary.text}`, mood: story.mood, tone: summary.tone ?? null };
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
        if (!this.reviewed || this.panelShown !== 'move') return;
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
            for (const [phase, label] of [['middlegame', 'Milieu'], ['endgame', 'Finale']] as const) {
                const start = this.phases[phase];
                if (start === null || start <= 0 || start >= total - 1 || (phase === 'middlegame' && start === this.phases.endgame)) continue;
                extra += `<line class="curve-phase" x1="${x(start).toFixed(1)}" x2="${x(start).toFixed(1)}" y1="0" y2="${height}"/><text class="curve-phase-label" x="${(x(start) + 4).toFixed(1)}" y="14">${label}</text>`;
            }
        }
        let dots = '';
        if (options.dots && this.reviewed) {
            this.reviewed.forEach((p, i) => {
                if (!ERRORS.includes(p.class) || (!this.isMine(i) && p.class === 'inaccuracy')) return;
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
            if (ERRORS.includes(p.class) || p.class === 'best') {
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

    /** The key moments: cards with the position, the move played and the one to play. */
    private renderMoments(): void {
        if (!this.reviewed) return;
        this.destroyMiniBoards();
        const moments = keyMoments(this.reviewed, (i) => this.isMine(i));
        const mine = moments.filter((m) => m.mine && m.class !== 'inaccuracy').length;
        const gifts = moments.filter((m) => !m.mine).length;
        this.momentsHintTarget.textContent = [mine ? `${mine} à revoir` : '', gifts ? `${gifts} cadeau${gifts > 1 ? 'x' : ''} adverse${gifts > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
        if (moments.length === 0) {
            const clean = document.createElement('div');
            clean.className = 'sheet moment-clean';
            clean.innerHTML = '<span class="next-icon tone-sage" aria-hidden="true">★</span><p><strong>Aucune erreur grave.</strong><br><span class="muted">Pas une gaffe, pas une erreur : une partie propre de bout en bout. Chapeau !</span></p>';
            this.momentsTarget.replaceChildren(clean);
            return;
        }
        this.momentsTarget.replaceChildren(...moments.map((moment, index) => this.momentCard(moment, index)));
    }

    private momentCard(moment: KeyMoment, index: number): HTMLElement {
        const ply = this.reviewed![moment.index]!;
        const move = this.gameMoves[moment.index]!;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'moment-card';
        card.dataset.class = moment.class;
        card.dataset.ply = String(moment.index + 1);
        card.dataset.action = 'analysis#openAt';
        card.style.setProperty('--i', String(index));
        card.setAttribute('aria-label', `${this.moveName(moment.index)}, ${LABELS[moment.class]} : revoir ce coup`);

        const boardBox = document.createElement('span');
        boardBox.className = 'moment-board';
        const host = document.createElement('span');
        host.className = 'moment-board-host';
        const signs = document.createElement('span');
        signs.className = 'insight-host';
        boardBox.append(host, signs);

        const kind: Record<string, string> = moment.mine
            ? { blunder: 'Ta gaffe', mistake: 'Ton erreur', inaccuracy: 'Ton imprécision' }
            : { blunder: 'Sa gaffe', mistake: 'Son erreur', inaccuracy: 'Son imprécision' };
        const body = document.createElement('span');
        body.className = 'moment-body';
        const kicker = document.createElement('span');
        kicker.className = 'moment-kicker';
        kicker.textContent = moment.mine ? kind[moment.class] ?? '' : `${kind[moment.class] ?? ''} · ta chance`;
        if (moment.turning) {
            const turn = document.createElement('span');
            turn.className = 'moment-turn';
            turn.textContent = 'Le tournant';
            kicker.append(turn);
        }
        const title = document.createElement('span');
        title.className = 'moment-move';
        const name = document.createElement('strong');
        name.textContent = this.moveName(moment.index);
        title.append(name, classBadge(moment.class, false));
        const best = document.createElement('span');
        best.className = 'moment-best';
        if (moment.mine) {
            best.innerHTML = ply.bestSan && ply.best !== move.lan ? `Mieux : <strong>${escapeHtml(frenchSan(ply.bestSan))}</strong>` : '';
        } else {
            const answer = this.reviewed![moment.index + 1];
            const played = !!answer?.best && answer.best === this.gameMoves[moment.index + 1]?.lan;
            best.innerHTML = answer?.bestSan ? `${played ? 'Bien répondu' : 'Ta meilleure réponse'} : <strong>${escapeHtml(frenchSan(answer.bestSan))}</strong>` : 'Une occasion à saisir';
        }
        const swing = document.createElement('span');
        swing.className = 'moment-eval';
        const before = moment.index === 0 ? START_EVAL : { cp: this.reviewed![moment.index - 1]!.cp, mate: this.reviewed![moment.index - 1]!.mate };
        swing.innerHTML = `${escapeHtml(frenchEval(before))}<span aria-hidden="true">→</span>${escapeHtml(frenchEval({ cp: ply.cp, mate: ply.mate }))}`;
        body.append(kicker, title, best, swing);

        const chevron = document.createElement('span');
        chevron.className = 'moment-chevron';
        chevron.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
        card.append(boardBox, body, chevron);

        // The first drawing of the move, the one the review opens on: the danger, or the chance.
        const scenes = this.scenesOf(moment.index + 1);
        const scene = scenes.find(({ shapes }) => shapes.length) ?? scenes[0];
        const { fen, last } = this.shown(scene?.on === 'before' ? moment.index : moment.index + 1);
        requestAnimationFrame(() => {
            if (!host.isConnected) return;
            const ground = Chessground(host, {
                fen,
                ...(last ? { lastMove: [last.slice(0, 2), last.slice(2, 4)] as Key[] } : {}),
                orientation: this.player,
                viewOnly: true,
                coordinates: false,
                animation: { enabled: false },
                drawable: { enabled: false, visible: false },
            });
            this.miniBoards.push(ground);
            new BoardArrows(signs, () => ground, true).draw(scene?.shapes ?? [], this.player);
        });
        return card;
    }

    private destroyMiniBoards(): void {
        this.miniBoards.forEach((ground) => ground.destroy());
        this.miniBoards = [];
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

function classBadge(cls: MoveClass, animate: boolean): HTMLElement {
    const badge = document.createElement('span');
    badge.className = 'class-badge';
    badge.dataset.class = cls;
    if (ICONS[cls]) badge.innerHTML = ICONS[cls]!;
    else badge.textContent = GLYPHS[cls];
    badge.title = LABELS[cls];
    badge.setAttribute('aria-label', LABELS[cls]);
    if (!animate) badge.style.animation = 'none';
    return badge;
}

/** "+1,4", "−0,3", "#3": an evaluation written the French way. */
function frenchEval(evaluation: { cp: number | null; mate: number | null }): string {
    // Less than a twentieth of a pawn is an even game, without a sign: never « −0,0 ».
    if (evaluation.mate === null && Math.abs(evaluation.cp ?? 0) < 5) return '0,0';
    return formatEvaluation(evaluation).replace('.', ',');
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

/** What the server keeps of a move: with, for an error, the idea it missed (« Mes erreurs », the session's motifs). */
function toPayload(ply: ReviewedPly, evidence: PlyEvidence | undefined, before: ReviewedPly | undefined): Record<string, unknown> {
    const missed = before && evidence?.best && ERRORS.includes(ply.class) ? gameIdea(before.fen, [before.uci, ...evidence.best.moves]) : null;
    return { fen: ply.fen, san: ply.san, uci: ply.uci, cp: ply.cp, mate: ply.mate, best: ply.best, bestSan: ply.bestSan, class: ply.class, loss: ply.loss, ...(evidence ? { evidence } : {}), ...(missed ? { motif: missed } : {}) };
}
