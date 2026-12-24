import { showSteps } from '../chess/ui/steps.ts';
import { Controller } from '@hotwired/stimulus';
import { Chess, type Move } from 'chess.js';
import { BoardView } from '../chess/ui/BoardView.ts';
import { frenchSan, renderMoveList } from '../chess/ui/MoveList.ts';
import { LichessBoard } from '../chess/infrastructure/LichessBoard.ts';
import { bringTo, bringToGlance, lastMoveOf, places, type Glance, type Scene } from '../chess/domain/Arrival.ts';
import { Clock, describePace, formatDelay } from '../chess/domain/Clock.ts';
import { Absence, formatCountdown } from '../chess/domain/Absence.ts';
import { colorOfTurn, opposite, parseUci, type Color, type Uci } from '../chess/domain/types.ts';
import type { OnlineGameFull, OnlineGameState } from '../chess/ports/OnlineGame.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { MoveTeller } from '../chess/ui/MoveTeller.ts';
import { keepSeen, lastSeen } from '../chess/ui/seenGames.ts';
import { isShown, onceShown } from '../chess/ui/shown.ts';
import { getJson, postJson } from '../chess/ui/http.ts';
import { NEWS, RETURN, tellIfLeft } from '../chess/ui/news.ts';
import { dismissNotices } from '../chess/ui/phoneNotices.ts';
import type { Reward } from '../chess/ui/Celebration.ts';
import { toast } from '../chess/ui/Toast.ts';
import { face, whoIs, type Person } from '../chess/ui/whoIs.ts';
import { renderCaptured } from '../chess/ui/Captured.ts';
import { boardPill } from '../chess/ui/BoardPill.ts';
import { renderClocks, renderTurn, type StripSide } from '../chess/ui/PlayerStrips.ts';
import { Coach } from '../chess/ui/Coach.ts';
import { gameOver } from '../chess/domain/Michel.ts';
import { recall, remember } from '../chess/ui/history.ts';
import { cheerEnd, endSaved, reviewReady, showFigures } from '../chess/ui/GameEnd.ts';
import { anyway, countLines, dueMove, MAX_PLANNED, mergeLine, plannedLength, planTree, readLine, type GamePoint, type LinePlan, type PlannedMove, type PlanNode } from '../chess/domain/Plan.ts';
import type PlanEditor from './plan_editor_controller.ts';
import { openSheet } from '../chess/ui/sheets.ts';

/**
 * A game played on Lichess from the app: the board follows the game's stream, the player's moves are
 * sent to Lichess. When the game ends it is fetched by the server, kept and rewarded.
 *
 * What the server knew of the game is on the page from the start, its board included (src/Play/GameGlance.php). The
 * game is never replayed on it: whoever comes, or comes back, sees the position, then the opponent's last move played
 * once, if they had not seen it (chess/domain/Arrival.ts, chess/ui/MoveTeller.ts).
 *
 * The screen keeps to the board, the clocks and whose turn it is. Under the thumb, one bar: ‹ ›, « Étudier »
 * (« Revenir à la partie » when the board shows something else), and « ⋯ » for what is seldom needed
 * (game_options_controller.ts).
 *
 * Besides the live game, the board can show:
 * - a past position, picked in the moves (the game goes on underneath, « Revenir » brings it back);
 * - the free board (« Étudier »): the position to try lines on, both sides moving, no engine (that would be
 *   cheating), the board a little greyed so that it is never taken for the game's.
 * In a correspondence game, each move waits for the player's confirmation before it is sent, and moves can be
 * planned ahead (src/Play/PlannedMoves.php plays them, even with the app closed):
 * - « whatever he plays »: a move made on the board while it is the opponent's turn (a premove), kept by the
 *   server and played after his move, if it is still legal;
 * - conditional moves: a line tried on the free board from the game's position (« Prévoir »): each of the
 *   player's moves is played if the opponent answered as in the line.
 * The plan is written as lines on a screen of its own, « Coups prévus » (plan_editor_controller.ts), where they are
 * added, shortened or removed and kept all at once; under the game's board, only their number.
 * The players' chat is Lichess's own (the opponent may well be on lichess.org).
 */
const STATUS_TEXT: Record<string, string> = {
    mate: 'par mat',
    resign: 'par abandon',
    outoftime: 'au temps',
    timeout: 'l’adversaire est parti',
    stalemate: 'par pat',
    draw: 'nulle',
    aborted: 'partie annulée',
    noStart: 'partie annulée',
    cheat: 'tricherie détectée',
    variantEnd: 'fin de partie',
};

/** How long a board is looked at before the opponent's last move is played on it, on coming to a game (in ms). */
const BEAT = 400;
/** The last move is seen before the verdict (in ms)… */
const BREATH = 650;
/** … and Lichess needs a moment before the finished game can be exported. */
const EXPORT = 2_150;

/** What the board shows: the game as it stands, a past position of it, or the free board. */
type Mode = 'live' | 'history' | 'study';

const PIECE_LETTER: Record<string, string> = { k: 'R', q: 'D', r: 'T', b: 'F', n: 'C', p: '' };

/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['board', 'frame', 'moves', 'status', 'clockTop', 'clockBottom', 'nameTop', 'nameBottom', 'ratingTop', 'ratingBottom', 'capturedTop', 'capturedBottom', 'stripTop', 'stripBottom', 'turnChip', 'live', 'drawOffer', 'takebackOffer', 'abort', 'resign', 'drawButton', 'takebackButton', 'result', 'resultTitle', 'resultText', 'reviewLink', 'coach', 'cadence', 'title', 'rated', 'header', 'studyHeader',
        'confirm', 'confirmText', 'confirmButton', 'backToGame', 'backToGameText', 'gone', 'goneTime', 'claim', 'studyButton', 'studyHere', 'more', 'backButton', 'forwardButton', 'chatButton', 'chatDot', 'chat', 'chatLines', 'chatInput', 'chatEmpty', 'plan', 'planText', 'studyPlan', 'planOption', 'planStudyButton', 'planCount', 'studyResetButton', 'portraitTop', 'portraitBottom', 'figures', 'endKey'];
    static outlets = ['plan-editor'];
    static values = { gameId: String, username: String, pseudo: String, finishedUrl: String, planUrl: String, seenUrl: String, glance: Object, opponent: String };

    declare readonly cadenceTarget: HTMLElement;
    declare readonly titleTarget: HTMLElement;
    declare readonly ratedTarget: HTMLElement;
    declare readonly headerTarget: HTMLElement;
    declare readonly studyHeaderTarget: HTMLElement;
    declare readonly boardTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly capturedTopTarget: HTMLElement;
    declare readonly capturedBottomTarget: HTMLElement;
    declare readonly stripTopTarget: HTMLElement;
    declare readonly stripBottomTarget: HTMLElement;
    declare readonly turnChipTarget: HTMLElement;
    declare readonly liveTarget: HTMLElement;
    declare readonly drawButtonTarget: HTMLButtonElement;
    declare readonly takebackButtonTarget: HTMLButtonElement;
    declare readonly coachTarget: HTMLElement;
    declare readonly movesTarget: HTMLElement;
    declare readonly statusTarget: HTMLElement;
    declare readonly clockTopTarget: HTMLElement;
    declare readonly clockBottomTarget: HTMLElement;
    declare readonly nameTopTarget: HTMLElement;
    declare readonly nameBottomTarget: HTMLElement;
    declare readonly portraitTopTarget: HTMLElement;
    declare readonly portraitBottomTarget: HTMLElement;
    declare readonly ratingTopTarget: HTMLElement;
    declare readonly ratingBottomTarget: HTMLElement;
    declare readonly drawOfferTarget: HTMLElement;
    declare readonly takebackOfferTarget: HTMLElement;
    declare readonly abortTarget: HTMLButtonElement;
    declare readonly resignTarget: HTMLButtonElement;
    declare readonly resultTarget: HTMLDialogElement;
    declare readonly resultTitleTarget: HTMLElement;
    declare readonly resultTextTarget: HTMLElement;
    declare readonly reviewLinkTarget: HTMLAnchorElement;
    declare readonly figuresTarget: HTMLElement;
    declare readonly endKeyTarget: HTMLAnchorElement;
    declare readonly confirmTarget: HTMLElement;
    declare readonly confirmTextTarget: HTMLElement;
    declare readonly backToGameTarget: HTMLButtonElement;
    declare readonly backToGameTextTarget: HTMLElement;
    declare readonly goneTarget: HTMLElement;
    declare readonly goneTimeTarget: HTMLElement;
    declare readonly claimTarget: HTMLElement;
    declare readonly studyButtonTarget: HTMLButtonElement;
    declare readonly studyHereTarget: HTMLButtonElement;
    declare readonly moreTarget: HTMLButtonElement;
    declare readonly backButtonTarget: HTMLButtonElement;
    declare readonly forwardButtonTarget: HTMLButtonElement;
    declare readonly chatButtonTarget: HTMLButtonElement;
    declare readonly chatDotTarget: HTMLElement;
    declare readonly chatTarget: HTMLDialogElement;
    declare readonly chatLinesTarget: HTMLElement;
    declare readonly chatInputTarget: HTMLInputElement;
    declare readonly chatEmptyTarget: HTMLElement;
    declare readonly confirmButtonTarget: HTMLButtonElement;
    declare readonly planTarget: HTMLButtonElement;
    declare readonly planOptionTarget: HTMLButtonElement;
    declare readonly planStudyButtonTarget: HTMLButtonElement;
    declare readonly planCountTarget: HTMLElement;
    declare readonly studyResetButtonTarget: HTMLButtonElement;
    declare readonly planTextTarget: HTMLElement;
    declare readonly studyPlanTarget: HTMLButtonElement;
    declare readonly planUrlValue: string;
    declare readonly planEditorOutlet: PlanEditor;
    declare readonly hasPlanEditorOutlet: boolean;
    declare readonly seenUrlValue: string;
    declare readonly gameIdValue: string;
    declare readonly usernameValue: string;
    declare readonly pseudoValue: string;
    declare readonly finishedUrlValue: string;
    /** What the server knew of the game, and the opponent's name in the app; absent when it knew nothing. */
    declare readonly glanceValue: Glance;
    declare readonly hasGlanceValue: boolean;
    declare readonly opponentValue: string;

    private lichess!: LichessBoard;
    private board: BoardView | null = null;
    /** Tells on the board where the game has got to. */
    private teller: MoveTeller | null = null;
    /** What waits for the player's eyes, let go on leaving. */
    private readonly leaving: (() => void)[] = [];
    /** As Lichess tells them; null until it has. */
    private game: OnlineGameFull | null = null;
    private state: OnlineGameState | null = null;
    private chess = new Chess();
    private color: Color = 'white';
    private clock: Clock | null = null;
    private readonly absence = new Absence();
    private ticker = 0;
    private moves: Uci[] = [];
    private finished = false;
    private mode: Mode = 'live';
    /** The past position shown (a ply of the game), in history mode. */
    private viewedPly = 0;
    /** What the confirmation bar asks (a move to send, a move to plan), and what « Annuler » undoes. */
    private confirmAction: (() => Promise<void>) | null = null;
    private cancelAction: (() => void) | null = null;
    /** The moves planned ahead in this (correspondence) game. */
    private plan: PlannedMove[] = [];
    /** Whether the server said what is planned: nothing is written over a plan that was never read. */
    private planKnown = false;
    /** The same, read as lines from the game as it stands. */
    private tree: PlanNode[] = [];
    private playingPlanned = false;
    /**
     * The free board: the whole game in memory (moves from the start), the line tried from any point of it
     * (what follows the game's moves), the ply shown, and the ply it was opened on.
     */
    private study: { moves: Uci[]; cursor: number; from: number } | null = null;
    /** The opponent as the app knows them (chess/ui/whoIs.ts), once the server has said. */
    private opponent: Person | null = null;
    /** The two faces of the page as it came, the opponent's a nameless one. */
    private faces: { mine: ChildNode[]; theirs: ChildNode[] } | null = null;
    private chatLoaded = false;
    /** Not against Lichess's Stockfish, which has nothing to say. */
    private chatAvailable = false;
    /** The lines that come while the chat so far is being fetched. */
    private chatMeanwhile: { user: string; text: string }[] | null = null;
    /** My own lines sent, until Lichess echoes them in the stream. */
    private readonly echoes: string[] = [];
    /** The last position the server was told the player has seen. */
    private seenPosition: string | null = null;

    connect(): void {
        const token = document.querySelector<HTMLMetaElement>('meta[name="lichess-token"]')?.content;
        if (!token) {
            this.statusTarget.textContent = 'Relie ton compte Lichess pour jouer en ligne.';
            return;
        }
        this.lichess = new LichessBoard(token);
        this.lichess.follow(this.gameIdValue, {
            full: (game) => this.onFull(game),
            state: (state) => this.onState(state),
            chat: (user, text) => this.onChat(user, text),
            opponentGone: (gone, seconds) => this.onOpponentGone(gone, seconds),
            disconnected: () => {
                if (this.finished) return;
                this.statusTarget.textContent = 'Reconnexion…';
                this.liveTarget.classList.add('is-off');
            },
        });
        this.ticker = window.setInterval(() => {
            this.renderClocks();
            this.renderAbsence();
        }, 200);
        document.addEventListener(RETURN, this.onReturn);
        document.addEventListener(NEWS, this.onNews);
        this.leaving.push(onceShown(() => this.tellSeen()));
        // Last: should the server's position be one the board cannot show, Lichess's will do.
        if (this.hasGlanceValue) this.showGlance(this.glanceValue);
    }

    disconnect(): void {
        document.removeEventListener(RETURN, this.onReturn);
        document.removeEventListener(NEWS, this.onNews);
        this.lichess?.unfollow();
        window.clearInterval(this.ticker);
        this.teller?.drop();
        this.leaving.splice(0).forEach((letGo) => letGo());
        this.board?.destroy();
    }

    /** Back in the app: the phone cut the stream meanwhile, the board may be several moves late. */
    private readonly onReturn = (): void => {
        this.tellSeen();
        if (!this.finished) this.lichess?.renew();
    };

    /** A notice has just come, maybe about this very game: the board says it better. */
    private readonly onNews = (): void => this.tellSeen();

    /**
     * The game is on the player's screen: its notices are read, in the app and on the phone. In a correspondence
     * game the server is told the position too: no « À toi de jouer » for a move just seen on the board.
     */
    private tellSeen(position: string | null = null): void {
        if (!isShown()) return;
        if (position !== null) this.seenPosition = position;
        postJson(this.seenUrlValue, { position }).catch(() => undefined); // only a notice left unread
        dismissNotices(`game-${this.gameIdValue}`);
        dismissNotices(`challenge-${this.gameIdValue}`);
    }

    // —— Actions ——

    async resign(): Promise<void> {
        feedback().play('heavy');
        await this.act(() => this.lichess.resign(this.gameIdValue));
    }

    async abort(): Promise<void> {
        await this.act(() => this.lichess.abort(this.gameIdValue));
    }

    async offerDraw(): Promise<void> {
        await this.act(() => this.lichess.draw(this.gameIdValue, true));
        boardPill(this.frameTarget, 'Nulle proposée');
    }

    async acceptDraw(): Promise<void> {
        await this.act(() => this.lichess.draw(this.gameIdValue, true));
    }

    async declineDraw(): Promise<void> {
        await this.act(() => this.lichess.draw(this.gameIdValue, false));
    }

    async proposeTakeback(): Promise<void> {
        await this.act(() => this.lichess.takeback(this.gameIdValue, true));
        boardPill(this.frameTarget, 'Reprise demandée');
    }

    async acceptTakeback(): Promise<void> {
        await this.act(() => this.lichess.takeback(this.gameIdValue, true));
    }

    async declineTakeback(): Promise<void> {
        await this.act(() => this.lichess.takeback(this.gameIdValue, false));
    }

    async claimVictory(): Promise<void> {
        await this.act(() => this.lichess.claimVictory(this.gameIdValue));
    }

    async claimDraw(): Promise<void> {
        await this.act(() => this.lichess.claimDraw(this.gameIdValue));
    }

    /** The study board seen from the other side (the game's own board always has the player's pieces below). */
    flip(): void {
        feedback().play('select');
        this.board?.flip();
        this.renderPlayers();
    }

    /** What the bar asks is done (a move sent, a move planned). */
    async confirmMove(): Promise<void> {
        const run = this.confirmAction;
        if (!run) return;
        this.confirmAction = this.cancelAction = null;
        this.confirmTarget.hidden = true;
        feedback().play('select');
        await run();
    }

    /** What the bar asks is dropped: the pieces as they were. */
    cancelMove(): void {
        const cancel = this.cancelAction;
        if (!this.confirmAction) return;
        this.confirmAction = this.cancelAction = null;
        this.confirmTarget.hidden = true;
        cancel?.();
    }

    /**
     * The line of the free board, planned: from the game's position, each of the player's moves is played if
     * the opponent answered as in the line. When it is the player's turn, the line's first move is played now.
     * A position has one planned answer: taking its place is asked first.
     */
    planStudy(): void {
        const line = this.studyLine();
        if (!line?.added.length) return;
        const { first, conflict } = line;
        if (first) {
            this.ask(`Jouer ${first.san} maintenant et prévoir la suite\u00a0?`, async () => {
                // The move first: until it is played, the plan would be for a turn that has not come.
                if (!(await this.sendMove(first.uci))) return;
                if (await this.savePlan(line.entries)) boardPill(this.frameTarget, 'Joué, et la suite est prévue', 'good');
                if (this.state?.status === 'started' && this.turn() === this.color) void this.playPlanned();
            }, null, 'Jouer');
            return;
        }
        const save = async (): Promise<void> => {
            if (!this.planKnown) await this.fetchPlan();
            const plan = mergeLine(this.point, this.color, this.plan, line);
            if (plan.length > MAX_PLANNED) {
                toast(`Pas plus de ${MAX_PLANNED} coups prévus par partie.`, 'error');
                return;
            }
            if (await this.savePlan(plan)) boardPill(this.frameTarget, 'Ligne prévue', 'good');
        };
        if (conflict) this.ask(`Contre ${conflict.reply}, tu as déjà prévu ${conflict.planned}. Le remplacer par ${conflict.answer}\u00a0?`, save, null, 'Remplacer');
        else void save();
    }

    /** « Coups prévus »: the screen of the lines (plan_editor_controller.ts), on the game as it stands. */
    async openPlan(): Promise<void> {
        if (!this.canPlan || !this.hasPlanEditorOutlet) return;
        this.cancelMove();
        if (!this.planKnown) await this.fetchPlan();
        if (!this.planKnown) {
            toast('Pas de réseau : les coups prévus n’ont pas pu être lus.', 'error');
            return;
        }
        this.planEditorOutlet.open({
            point: this.point,
            me: this.color,
            plan: this.plan,
            opponent: this.opponentName,
            anyway: this.turn() !== this.color ? anyway(this.point, this.plan) : null,
            keep: (first, plan) => this.keepPlan(first, plan),
        });
    }

    /** From a past position or the free board, back to the game as it stands. */
    backToGame(): void {
        feedback().play('select');
        this.cancelMove();
        this.study = null;
        this.showLive();
    }

    /** The free board, on the position shown (the game's, or a past one), with the whole game in memory. */
    openStudy(): void {
        if (!this.board || !this.game) return;
        this.cancelMove();
        this.teller?.drop();
        const from = this.mode === 'history' ? this.viewedPly : this.moves.length;
        this.study = { moves: [...this.moves], cursor: from, from };
        this.mode = 'study';
        feedback().play('select');
        this.showStudy();
    }

    /** The free board back to the game's moves, on the position it was opened on: the lines tried are dropped. */
    studyReset(): void {
        if (!this.study) return;
        this.cancelMove();
        feedback().play('select');
        this.study.moves = [...this.moves];
        this.study.cursor = Math.min(this.study.from, this.moves.length);
        this.showStudy();
    }

    /** One move back: in the game (a past position), or in the free board's line. */
    back(): void {
        if (this.mode === 'study' && this.study) {
            this.stepStudy(this.study.cursor - 1);
            return;
        }
        this.viewPly(this.shownPly() - 1);
    }

    forward(): void {
        if (this.mode === 'study' && this.study) {
            this.stepStudy(this.study.cursor + 1);
            return;
        }
        this.viewPly(this.shownPly() + 1);
    }

    /** ← and → walk the moves (not while writing in the chat). */
    key(event: KeyboardEvent): void {
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || this.element.querySelector('dialog[open]')) return;
        if (event.key === 'ArrowLeft') this.back();
        else if (event.key === 'ArrowRight') this.forward();
        else return;
        event.preventDefault();
    }

    async openChat(): Promise<void> {
        this.chatDotTarget.hidden = true;
        openSheet(this.chatTarget);
        this.chatInputTarget.focus();
        if (!this.chatLoaded) await this.loadChat();
        this.renderChat();
        this.noteChatSeen();
    }

    closeChat(): void {
        this.chatTarget.close();
    }

    async sendChat(event: Event): Promise<void> {
        event.preventDefault();
        const text = this.chatInputTarget.value.trim().slice(0, 140);
        if (!text) return;
        this.chatInputTarget.value = '';
        try {
            await this.lichess.say(this.gameIdValue, text);
            this.echoes.push(text);
            this.addChatLine(this.usernameValue, text);
            this.renderChat();
        } catch (error) {
            this.chatInputTarget.value = text;
            toast(error instanceof Error ? error.message : 'Message refusé.', 'error');
        }
    }

    // —— The stream ——

    /** The game as the server, or this phone, last knew it: there is a board to look at before Lichess answers. */
    private showGlance(glance: Glance): void {
        this.color = glance.color;
        this.show(bringToGlance(glance, lastSeen(this.gameIdValue)), true);
    }

    private onFull(game: OnlineGameFull): void {
        void this.loadChat();
        if (this.game?.id === game.id) {
            this.catchUp(game);
            return;
        }
        this.game = game;
        this.renderHeader(game);
        this.element.classList.toggle('is-correspondence', this.isCorrespondence);
        const me = this.usernameValue.toLowerCase();
        this.color = game.black.name.toLowerCase() === me ? 'black' : 'white';
        // In correspondence, the delay for each move runs as a clock does.
        this.clock = game.clock ? new Clock(game.clock.initial, game.clock.increment) : game.daysPerTurn ? new Clock(game.daysPerTurn * 86_400_000, 0) : null;
        // No chat with Lichess's Stockfish.
        this.chatAvailable = game[opposite(this.color)].aiLevel === null;
        this.chatButtonTarget.hidden = !this.chatAvailable;
        if (this.isCorrespondence && this.planUrlValue) void this.loadPlan();
        this.chess = new Chess(game.initialFen);
        // The opponent's sheet (player_sheet_controller.ts): for someone, not for Lichess's Stockfish.
        const them = game[opposite(this.color)];
        this.element.dataset.playerSheetSpeedValue = game.speed;
        this.element.dataset.playerSheetNameValue = them.aiLevel === null ? them.name : '';
        void this.meetOpponent(game);
        this.onState(game.state, 'first');
        this.renderPlayers();
    }

    /** Lichess gives the opponent's name there: who they are here, their face. */
    private async meetOpponent(game: OnlineGameFull): Promise<void> {
        const them = game[opposite(this.color)];
        // Drawn with the page already, when the server knew the game.
        if (them.aiLevel !== null || this.opponentValue) return;
        const person = await whoIs(them.name);
        if (!person || this.game !== game || !this.element.isConnected) return;
        this.opponent = person;
        this.renderPlayers();
        this.renderMode();
        this.chatLinesTarget.querySelectorAll('.chat-name').forEach((name) => (name.textContent = person.name));
    }

    /** The stream opened again (back in the app, the network back), after what was missed. */
    private catchUp(game: OnlineGameFull): void {
        this.game = game;
        this.onState(game.state, 'again');
        if (this.isCorrespondence && this.planUrlValue) void this.loadPlan();
    }

    /** @param opened the stream has just been opened, and says where the game stands: for the first time, or again */
    private onState(state: OnlineGameState, opened: 'first' | 'again' | null = null): void {
        if (!this.game) return;
        const known = this.moves;
        const first = opened === 'first';
        const goesOn = known.every((move, i) => state.moves[i] === move);
        const moved = !goesOn || state.moves.length > known.length;
        // What the bar asked is no longer the question once the game has moved; nor are the lines being written.
        if (moved && this.confirmAction) this.cancelMove();
        this.state = state;
        if (!goesOn) this.chess = new Chess(this.game.initialFen);
        state.moves.slice(goesOn ? known.length : 0).forEach((uci) => this.chess.move(parseUci(uci)));
        this.moves = [...state.moves];
        const turn = this.turn();
        const answered = !first && goesOn && moved && turn === this.color; // the opponent has just played
        const live = this.mode === 'live';
        // The board follows the game; a move being made on it is left alone, unless the stream says it never came.
        if (live && (moved || first || (opened && !this.confirmAction))) {
            const shown = this.board ? places(this.board.chess.fen()) : null;
            const seen = lastSeen(this.gameIdValue);
            // The player's own move, made on this board, has reached Lichess.
            if (!first && goesOn && moved && shown === places(this.chess.fen())) feedback().play(moveCue(lastMoveOf(this.chess)!));
            this.show(bringTo(this.chess, this.moves, this.color, { moves: known, shown, seen: seen && places(seen.fen) }), first);
        }
        // Whoever plays is there, whatever was said before.
        if (answered) this.absence.end();
        if (moved && !first && this.hasPlanEditorOutlet) this.planEditorOutlet.gameMoved();
        // Away from the game (a past position, the free board), the opponent's move is told, not shown.
        if (answered && !live) this.tellAway();
        this.liveTarget.classList.remove('is-off');
        this.clock?.sync(state.wtime, state.btime, state.status === 'started' && (state.moves.length >= 2 || this.isCorrespondence) ? turn : null);
        const playing = state.status === 'started';
        if (live && !this.confirmAction) this.board?.setMovable(this.movable);
        this.showOffer(this.drawOfferTarget, playing && state.drawOffer === opposite(this.color), first);
        this.showOffer(this.takebackOfferTarget, playing && state.takebackOffer === opposite(this.color), first);
        this.renderOptions(state);
        this.renderTurn(playing ? turn : null);
        this.renderPlan();
        this.renderMode();
        if (!playing) void this.onFinished(state);
        else if (moved && turn === this.color) void this.playPlanned();
        this.renderClocks();
    }

    /**
     * The game's board brought there. In correspondence, its last move is played when the player sees it, and after a
     * beat when they have yet to look at the board it is played on: they have just come, or the game has jumped ahead.
     * A clock does not wait for them, nor do its moves: played at once, wherever they look.
     */
    private show(scene: Scene, coming: boolean): void {
        const jumps = this.board !== null && places(this.board.chess.fen()) !== places(scene.fen);
        const teller = this.teller ?? this.layBoard(scene);
        teller.show(scene, !this.isCorrespondence ? null : coming || jumps || !isShown() ? BEAT : 0);
        this.renderTaken();
    }

    /** The game's position is before the player's eyes, by the move just played on the board when there was one. */
    private onShown(move: Move | null): void {
        const { board } = this;
        if (!board) return;
        if (move) {
            feedback().play(moveCue(move));
            this.renderTaken();
            const { chess } = board;
            if (chess.inCheck() && !chess.isGameOver() && colorOfTurn(chess.turn()) === this.color) boardPill(this.frameTarget, 'Échec !', 'check');
            board.setMovable(this.movable);
        }
        this.noteSeen();
    }

    /** The opponent has played while the board shows something else: a word over it, once the player looks. */
    private tellAway(): void {
        const tell = (): void => {
            feedback().play('notify');
            boardPill(this.frameTarget, 'L’adversaire a joué', 'sun', 2200);
            this.noteSeen();
        };
        if (this.isCorrespondence) this.leaving.push(onceShown(tell));
        else tell();
    }

    /**
     * Where the game stands was seen by the player: it is not told again, on this phone or, in correspondence, by a
     * notice. Before Lichess has answered, that is what the board shows.
     */
    private noteSeen(): void {
        if (!this.board) return;
        const seen = this.game ? { fen: this.chess.fen(), lastMove: this.moves.at(-1) ?? null } : { fen: this.board.chess.fen(), lastMove: this.board.lastMove };
        keepSeen(this.gameIdValue, seen);
        const position = places(seen.fen);
        if (this.isCorrespondence && position !== this.seenPosition) this.tellSeen(position);
    }

    private onChat(user: string, text: string): void {
        const mine = user.toLowerCase() === this.usernameValue.toLowerCase();
        const echo = mine ? this.echoes.indexOf(text) : -1;
        if (echo >= 0) {
            this.echoes.splice(echo, 1);
            return;
        }
        this.chatMeanwhile?.push({ user, text });
        this.addChatLine(user, text);
        this.renderChat();
        if (this.chatTarget.open) this.noteChatSeen();
        if (!mine && user !== 'lichess' && !this.chatTarget.open) {
            this.chatDotTarget.hidden = false;
            feedback().play('notify');
            boardPill(this.frameTarget, `${this.opponent?.name ?? user} : ${text.length > 40 ? `${text.slice(0, 40)}…` : text}`, null, 2600);
        }
    }

    private onOpponentGone(gone: boolean, seconds: number | null): void {
        if (this.finished) return;
        this.absence.heard(gone, seconds);
        this.renderAbsence();
    }

    /** A move on the board: the player's in the game, or a line tried on the free board. */
    private async onBoardMove(uci: Uci): Promise<void> {
        if (this.mode === 'study' && this.study) {
            this.cancelMove();
            // The next move of the line followed, or a new line from here (what followed is replaced).
            const { moves, cursor } = this.study;
            this.study.moves = moves[cursor] === uci ? moves : [...moves.slice(0, cursor), uci];
            this.study.cursor = cursor + 1;
            const last = this.board?.chess.history({ verbose: true }).at(-1);
            if (last) feedback().play(moveCue(last));
            renderCaptured(this.element, this.studyChess().fen());
            this.renderMode();
            return;
        }
        if (this.mode !== 'live') return;
        if (this.isCorrespondence) {
            // A move on the board is only a proposal: it is sent once confirmed.
            this.board?.setMovable('none');
            const san = this.board?.chess.history().at(-1) ?? uci;
            this.ask(`Jouer ${frenchSan(san)}\u00a0?`, async () => void (await this.sendMove(uci)), () => this.showLive());
            return;
        }
        await this.sendMove(uci);
    }

    private async sendMove(uci: Uci): Promise<boolean> {
        try {
            await tellIfLeft(this.lichess.move(this.gameIdValue, uci));
            return true;
        } catch (error) {
            toast(error instanceof Error ? error.message : 'Coup refusé.', 'error');
            if (this.mode !== 'study') this.showLive();
            return false;
        }
    }

    private async onFinished(state: OnlineGameState): Promise<void> {
        if (this.finished) return;
        this.finished = true;
        // Told once: a game opened again after its end (« Retour », a notice) says its result, without the party.
        const told = recall<boolean>('told') === true;
        this.cancelMove();
        this.lichess.unfollow();
        this.clock?.stop();
        this.absence.end();
        this.renderAbsence();
        const how = state.status === 'timeout' && state.winner === opposite(this.color) ? 'tu as quitté la partie' : (STATUS_TEXT[state.status] ?? state.status);
        const title = state.winner === null ? (state.status === 'aborted' || state.status === 'noStart' ? 'Partie annulée' : 'Nulle') : state.winner === this.color ? 'Victoire !' : 'Défaite';
        this.statusTarget.textContent = `${title} · ${how}`;
        this.resultTitleTarget.textContent = title;
        this.resultTextTarget.textContent = `Contre ${this.opponentName} · ${how}`;
        this.study = null;
        // Its end is seen on its board; the last move first, when it has yet to be played there.
        if (!this.teller?.isWaiting) this.showLive();
        this.renderOptions(state);
        this.board?.setMovable('none');
        this.renderPlayers();
        this.showOffer(this.drawOfferTarget, false);
        this.showOffer(this.takebackOfferTarget, false);
        const result = state.winner === null ? 'draw' : state.winner === this.color ? 'win' : 'loss';
        const aborted = state.status === 'aborted' || state.status === 'noStart';
        if (!aborted) {
            showFigures(this.figuresTarget, this.chess.history({ verbose: true }), this.color);
            reviewReady(this.reviewLinks, undefined);
            this.renderMode();
        }
        const verdict = told ? null : this.giveVerdict(aborted ? null : result);
        if (aborted) return;
        // The game is saved meanwhile, even if the page is left.
        try {
            if (!told) await new Promise((resolve) => setTimeout(resolve, EXPORT));
            const saved = await postJson<{ reviewUrl: string | null; reward: Reward | null }>(this.finishedUrlValue, {});
            await verdict;
            endSaved(this.reviewLinks, this.figuresTarget, { reviewUrl: saved.reviewUrl ?? null, reward: saved.reward });
        } catch {
            // The game will come with the next import.
            reviewReady(this.reviewLinks, null);
        }
        this.renderMode();
    }

    /** The verdict (null: the game was called off), a breath after the player has seen the last move. */
    private async giveVerdict(result: 'win' | 'draw' | 'loss' | null): Promise<void> {
        await this.teller?.settled;
        await this.untilShown(BREATH);
        // Left already, there is no one to tell.
        if (!this.element.isConnected) return;
        remember('told', true);
        if (!openSheet(this.resultTarget)) return;
        new Coach(this.coachTarget).say(result ? gameOver(result) : { text: 'Partie annulée. Pas de souci, on en relance une ?', mood: 'neutral' });
        if (result) cheerEnd(result);
        else feedback().play('end');
    }

    /** Once the page has been before the player's eyes for [beat] milliseconds; or left. */
    private untilShown(beat: number): Promise<void> {
        return new Promise((resolve) => {
            const callOff = onceShown(resolve, beat);
            this.leaving.push(() => {
                callOff();
                resolve();
            });
        });
    }

    /** The ways to the review: in the end's sheet, and in the bar once it is closed. */
    private get reviewLinks(): HTMLAnchorElement[] {
        return [this.reviewLinkTarget, this.endKeyTarget];
    }

    private async act(action: () => Promise<void>): Promise<void> {
        try {
            await action();
        } catch (error) {
            toast(error instanceof Error ? error.message : 'Lichess a refusé.', 'error');
        }
    }

    // —— The moves planned ahead (correspondence) ——

    private ask(text: string, run: () => Promise<void>, cancel: (() => void) | null = null, button = 'Confirmer'): void {
        this.confirmTextTarget.textContent = text;
        this.confirmButtonTarget.textContent = button;
        // A sentence is read whole, above its two buttons.
        this.confirmTarget.classList.toggle('is-tall', text.length > 24);
        this.confirmAction = run;
        this.cancelAction = cancel;
        this.confirmTarget.hidden = false;
        feedback().play('select');
    }

    /** A move made during the opponent's turn: planned, once confirmed, whatever he plays. */
    private onPremove(uci: Uci): void {
        if (this.mode !== 'live' || !this.canPlan || this.turn() === this.color || !this.board) {
            this.board?.cancelPremove();
            return;
        }
        const piece = this.board.chess.get(uci.slice(0, 2) as Parameters<Chess['get']>[0]);
        const promotes = piece?.type === 'p' && /[18]$/.test(uci.slice(2, 4));
        const move = promotes ? `${uci}q` : uci;
        const label = `${PIECE_LETTER[piece?.type ?? 'p'] ?? ''}${uci.slice(2, 4)} quoi qu’il joue`;
        const ply = this.moves.length + 1;
        const before = anyway(this.point, this.plan);
        const instead = before && before.uci !== move ? `, à la place de ${before.label.split(' ')[0]}` : '';
        this.ask(`Prévoir ${label}${instead} ?`, async () => {
            this.board?.cancelPremove();
            if (!this.planKnown) await this.fetchPlan();
            const plan = [...this.plan.filter((m) => !(m.ply === ply && m.position === null)), { ply, position: null, uci: move, label }];
            if (await this.savePlan(plan)) boardPill(this.frameTarget, 'Coup d’avance prévu', 'good');
        }, () => this.board?.cancelPremove());
    }

    /**
     * At the player's turn, the move planned for it, played at once (the server would do it a moment later),
     * whatever the board shows. An opponent who left the lines foreseen ends them all.
     */
    private async playPlanned(): Promise<void> {
        // The opponent's move is seen on the board first, by whoever is looking at it.
        if (isShown()) await this.teller?.settled;
        if (!this.isCorrespondence || !this.plan.length || this.confirmAction || this.playingPlanned) return;
        const { ply } = this.point;
        const due = dueMove(this.point, this.plan);
        if (!due) {
            await this.savePlan([]);
            return;
        }
        this.playingPlanned = true;
        try {
            await this.lichess.move(this.gameIdValue, due.uci);
            toast(`Coup prévu joué : ${due.label}`);
            await this.savePlan(this.plan.filter((m) => m.ply > ply));
        } catch {
            // Refused, played by the server meanwhile, or no network: the server settles it at its next round.
            this.renderMode();
            void this.fetchPlan();
        } finally {
            this.playingPlanned = false;
        }
    }

    private async loadPlan(): Promise<void> {
        await this.fetchPlan();
        if (this.state?.status === 'started' && this.turn() === this.color) void this.playPlanned();
    }

    private async fetchPlan(): Promise<void> {
        try {
            this.plan = (await getJson<{ moves: PlannedMove[] }>(this.planUrlValue)).moves;
            this.planKnown = true;
        } catch {
            return; // What is known stays.
        }
        this.renderPlan();
        if (this.mode === 'study') this.renderMode();
    }

    /** The plan replaced, here and on the server; if that fails, it stays as it was. */
    private async savePlan(plan: PlannedMove[]): Promise<boolean> {
        try {
            if (!this.planKnown) throw new Error('Pas de réseau : rien n’a été prévu.');
            this.plan = (await postJson<{ moves: PlannedMove[] }>(this.planUrlValue, { moves: plan })).moves;
        } catch (error) {
            toast(error instanceof Error ? error.message : 'Les coups prévus n’ont pas été enregistrés.', 'error');
            return false;
        }
        this.renderPlan();
        if (this.mode === 'study') this.renderMode();
        return true;
    }

    /** The game as it stands, for the plan. */
    private get point(): GamePoint {
        return { fen: this.chess.fen(), ply: this.moves.length };
    }

    private get canPlan(): boolean {
        return this.isCorrespondence && this.state?.status === 'started' && !this.finished;
    }

    /** The free board's moves beyond the game as it stands; null when they do not follow it. */
    private studySequel(): Uci[] | null {
        if (!this.study || !this.canPlan) return null;
        const { moves } = this.study;
        if (moves.length < this.moves.length || this.moves.some((move, i) => moves[i] !== move)) return null;
        return moves.slice(this.moves.length);
    }

    /** What the free board's line would plan, when it follows the game. */
    private studyLine(): LinePlan | null {
        const sequel = this.studySequel();
        return sequel && readLine(this.point, this.color, sequel, this.plan, frenchSan);
    }

    /** On the free board, what to play next for a line to be planned. */
    private studyGuide(line: LinePlan | null): string {
        if (!line) return this.canPlan ? 'Pour prévoir, recommence de la partie' : 'Joue les deux camps, librement';
        if (line.unanswered) return 'Et là, que réponds-tu ?';
        if (line.conflict) return `Déjà prévu contre ${line.conflict.reply} : ${line.conflict.planned}`;
        if (line.added.length) return line.first ? 'Joue ton coup et prévois la suite' : 'Ligne prête à prévoir';
        if (line.entries.length) return 'Ligne prévue';
        if (line.first) return 'Joue maintenant la réponse attendue';
        return this.turn() === this.color ? 'Joue ton coup, puis la réponse attendue' : 'Joue la réponse attendue, puis la tienne';
    }

    /** The lines of the « Coups prévus » screen, kept; the player's own move played first, when it is their turn. */
    private async keepPlan(first: Uci | null, plan: PlannedMove[]): Promise<boolean> {
        if (first && !(await this.sendMove(first))) return false;
        if (!(await this.savePlan(plan))) return false;
        boardPill(this.frameTarget, first ? (plan.length ? 'Joué, et la suite est prévue' : 'Coup joué') : plan.length ? 'Lignes prévues' : 'Plus rien de prévu', 'good');
        if (first && this.state?.status === 'started' && this.turn() === this.color) void this.playPlanned();
        return true;
    }

    private renderPlan(): void {
        this.tree = this.canPlan ? planTree(this.point, this.color, this.plan) : [];
        const always = this.canPlan && this.turn() !== this.color ? anyway(this.point, this.plan) : null;
        const count = countLines(this.tree) + (always ? 1 : 0);
        this.planTarget.hidden = this.planCountTarget.hidden = count === 0;
        this.planTextTarget.textContent = `${count} ${count > 1 ? 'lignes prévues' : 'ligne prévue'}`;
        this.planCountTarget.textContent = String(count);
        this.planOptionTarget.hidden = !this.canPlan;
    }

    // —— What the board shows ——

    /** A past position of the game, picked in the moves; its last one is the game as it stands. */
    private viewPly(ply: number): void {
        if (!this.board || !this.game || this.mode === 'study' || ply < 0 || ply === this.shownPly()) return;
        if (ply >= this.moves.length) {
            this.showLive();
            return;
        }
        this.cancelMove();
        this.teller?.drop();
        this.mode = 'history';
        this.viewedPly = ply;
        feedback().play('select');
        this.board.setMovable('none');
        this.board.setPosition(this.fenAt(ply), this.moves[ply - 1] ?? null);
        renderCaptured(this.element, this.fenAt(ply));
        this.renderMode();
    }

    /** The board, laid on a position of the game. No one moves on it until Lichess has said where the game stands. */
    private layBoard({ fen, lastMove }: Scene): MoveTeller {
        this.board = new BoardView(this.boardTarget, {
            fen,
            lastMove,
            orientation: this.color,
            movable: 'none',
            settings: playerSettings(),
            onMove: (uci) => void this.onBoardMove(uci),
            // In correspondence, a move made during the opponent's turn is planned « whatever he plays ».
            ...(this.isCorrespondence ? { onPremove: (uci: Uci) => this.onPremove(uci) } : {}),
        });
        return (this.teller = new MoveTeller(this.board, (move) => this.onShown(move)));
    }

    /** Who may move on the game's board: the player, once the opponent's last move has been played on it. */
    private get movable(): Color | 'none' {
        return this.state?.status === 'started' && !this.finished && !this.teller?.isWaiting ? this.color : 'none';
    }

    /** The game as it stands, the player's to move if it is their turn. */
    private showLive(): void {
        if (!this.board || !this.game) return;
        this.teller?.drop();
        this.mode = 'live';
        if (this.board.orientation !== this.color) {
            this.board.setOrientation(this.color);
            this.renderPlayers();
        }
        this.board.setShapes([]);
        this.board.setPosition(this.chess.fen(), this.moves.at(-1) ?? null);
        this.board.setMovable(this.movable);
        renderCaptured(this.element, this.chess.fen());
        this.renderMode();
        this.noteSeen();
    }

    private fenAt(ply: number): string {
        const chess = new Chess(this.game?.initialFen);
        this.moves.slice(0, ply).forEach((m) => chess.move(parseUci(m)));
        return chess.fen();
    }

    /** The free board's position: the line up to the ply shown. */
    private studyChess(): Chess {
        const chess = new Chess(this.game?.initialFen);
        this.study?.moves.slice(0, this.study.cursor).forEach((m) => chess.move(parseUci(m)));
        return chess;
    }

    private showStudy(): void {
        if (!this.board || !this.study) return;
        const chess = this.studyChess();
        this.board.setShapes([]);
        this.board.setPosition(chess.fen(), this.study.moves[this.study.cursor - 1] ?? null);
        this.board.setMovable('both');
        renderCaptured(this.element, chess.fen());
        this.renderMode();
    }

    private stepStudy(ply: number): void {
        if (!this.study || ply < 0 || ply > this.study.moves.length || ply === this.study.cursor) return;
        this.study.cursor = ply;
        feedback().play('select');
        this.showStudy();
    }

    /** The ply the board shows of the game (a past one, or the last). */
    private shownPly(): number {
        return this.mode === 'history' ? this.viewedPly : this.moves.length;
    }

    private turn(): Color {
        return colorOfTurn(this.chess.turn());
    }

    private get topSide(): StripSide {
        return { strip: this.stripTopTarget, clock: this.clockTopTarget };
    }

    private get bottomSide(): StripSide {
        return { strip: this.stripBottomTarget, clock: this.clockBottomTarget };
    }

    /** The opponent, by the name they go by here. */
    private get opponentName(): string {
        return this.opponent?.name ?? (this.opponentValue || this.game?.[opposite(this.color)].name) ?? 'ton adversaire';
    }

    private get isCorrespondence(): boolean {
        return this.game ? Boolean(this.game.daysPerTurn) || this.game.speed === 'correspondence' : this.hasGlanceValue && this.glanceValue.correspondence;
    }

    // —— Display ——

    /** The header says what is played: the cadence's mark and its pace, rated or not. */
    private renderHeader(game: OnlineGameFull): void {
        let label = 'Partie en ligne';
        for (const slot of this.cadenceTarget.children) {
            if (!(slot instanceof HTMLElement)) continue;
            slot.hidden = slot.dataset.speed !== game.speed;
            if (!slot.hidden) label = slot.dataset.label ?? label;
        }
        const pace = describePace(game.clock, game.daysPerTurn);
        this.titleTarget.textContent = !pace ? `${label} · sans pendule` : game.daysPerTurn ? `${label} · ${pace}` : `${label} ${pace}`;
        this.ratedTarget.textContent = game.rated ? 'Classée' : 'Amicale';
    }

    /** The « Options » sheet: what can be done at this point of the game. */
    private renderOptions(state: OnlineGameState): void {
        const playing = state.status === 'started';
        const young = state.moves.length < 2;
        this.abortTarget.hidden = !(playing && young);
        this.resignTarget.hidden = !playing || young;
        this.drawButtonTarget.hidden = this.takebackButtonTarget.hidden = !playing || young;
        this.drawButtonTarget.disabled = state.drawOffer === this.color;
        this.drawButtonTarget.querySelector('.option-title')!.textContent = state.drawOffer === this.color ? 'Nulle proposée, en attente' : 'Proposer la nulle';
        this.takebackButtonTarget.disabled = state.takebackOffer === this.color;
        this.takebackButtonTarget.querySelector('.option-title')!.textContent = state.takebackOffer === this.color ? 'Reprise demandée, en attente' : 'Demander à reprendre un coup';
    }

    /** The moves, the bar and the words under the board, for what the board shows. */
    private renderMode(): void {
        const study = this.mode === 'study';
        this.element.dataset.mode = this.mode;
        this.frameTarget.classList.toggle('is-study', study);
        this.headerTarget.hidden = study;
        this.studyHeaderTarget.hidden = !study;
        // The game over, its review takes the middle of the bar (while there is one).
        const review = this.finished && this.mode === 'live' && !this.endKeyTarget.hidden;
        this.endKeyTarget.classList.toggle('is-away', !review);
        this.studyButtonTarget.hidden = this.mode !== 'live' || review;
        this.studyButtonTarget.disabled = false;
        this.studyHereTarget.hidden = this.mode !== 'history';
        this.backToGameTarget.hidden = this.mode !== 'history';
        this.moreTarget.hidden = study;
        if (!study) this.studyResetButtonTarget.hidden = true;
        // On the study board of a correspondence game, its lines take the place of the messages.
        this.chatButtonTarget.hidden = !this.chatAvailable || (study && this.isCorrespondence);
        this.planStudyButtonTarget.hidden = !study || !this.canPlan;
        const canPlan = study && this.canPlan;
        this.studyPlanTarget.hidden = !canPlan;
        this.backToGameTextTarget.textContent = 'Revenir au dernier coup';
        if (study && this.study) {
            // The game's moves, then the line tried (in clay, what is planned in sun): a tap on any of them shows it.
            const chess = new Chess(this.game?.initialFen);
            const sequel = this.studySequel();
            const planned = sequel ? this.moves.length + plannedLength(this.tree, sequel) : 0;
            const away = this.study.moves.findIndex((uci, i) => this.moves[i] !== uci);
            const items = this.study.moves.map((uci, i) => ({ san: chess.move(parseUci(uci)).san, tone: away < 0 || i < away ? undefined : i < planned ? ('planned' as const) : ('line' as const) }));
            renderMoveList(this.movesTarget, items, this.study.cursor, (ply) => this.stepStudy(ply));
            showSteps(this.backButtonTarget, this.forwardButtonTarget, this.study.cursor, this.study.moves.length);
            // The way back to the game's position, as soon as the board has left it.
            const untouched = this.study.cursor === Math.min(this.study.from, this.moves.length) && this.study.moves.length === this.moves.length && this.study.moves.every((uci, i) => uci === this.moves[i]);
            this.studyResetButtonTarget.hidden = untouched;
            const line = this.studyLine();
            this.studyPlanTarget.disabled = !line?.added.length;
            this.statusTarget.textContent = this.studyGuide(line);
            return;
        }
        const shown = this.shownPly();
        renderMoveList(this.movesTarget, this.chess.history().map((san) => ({ san })), shown, (ply) => this.viewPly(ply));
        showSteps(this.backButtonTarget, this.forwardButtonTarget, shown, this.moves.length);
        if (this.finished) return;
        if (this.mode === 'history') {
            this.statusTarget.textContent = this.viewedPly === 0 ? 'Tu revois le début de la partie' : `Tu revois le coup ${Math.ceil(this.viewedPly / 2)}`;
        } else if (this.state?.status === 'started') {
            const turn = this.turn();
            this.statusTarget.textContent = turn === this.color ? (this.chess.inCheck() ? 'Échec ! À toi de jouer' : this.isCorrespondence ? 'À toi de jouer : ton coup sera à confirmer' : 'À toi de jouer') : `À ${this.opponentName} de jouer`;
        }
    }

    /** The opponent left: a countdown over the board, then the victory to claim (or a draw). */
    private renderAbsence(): void {
        const left = this.absence.secondsLeft();
        this.goneTarget.hidden = !left;
        if (left) this.goneTimeTarget.textContent = formatCountdown(left);
        this.showOffer(this.claimTarget, left === 0);
    }

    private renderPlayers(): void {
        if (!this.game || !this.board) return;
        const bottom = this.board.orientation;
        const top = opposite(bottom);
        const player = (color: Color) => this.game![color];
        this.renderPerson(top, this.nameTopTarget, this.portraitTopTarget);
        this.renderPerson(bottom, this.nameBottomTarget, this.portraitBottomTarget);
        this.ratingTopTarget.textContent = player(top).rating?.toString() ?? '';
        this.ratingBottomTarget.textContent = player(bottom).rating?.toString() ?? '';
        this.renderTaken();
        if (!this.finished) this.renderTurn(this.turn());
    }

    /** The taken pieces, of what the board shows: they follow the colours around it. */
    private renderTaken(): void {
        if (!this.board) return;
        const bottom = this.board.orientation;
        for (const [element, color] of [[this.capturedTopTarget, opposite(bottom)], [this.capturedBottomTarget, bottom]] as const) {
            if (element.dataset.captured === color) continue;
            element.dataset.captured = color;
            delete element.dataset.key;
        }
        renderCaptured(this.element, this.board.chess.fen());
    }

    /** A name and a face. The opponent's open their sheet, over the board: the game is never left. */
    private renderPerson(color: Color, name: HTMLElement, portrait: HTMLElement): void {
        this.faces ??= { theirs: [...this.portraitTopTarget.childNodes], mine: [...this.portraitBottomTarget.childNodes] };
        const { title, name: lichessName, aiLevel } = this.game![color];
        const them = color !== this.color ? this.opponent : null;
        const shown = `${title ? `${title} ` : ''}${them?.name ?? (color === this.color ? this.pseudoValue : this.opponentValue || lichessName)}`;
        if (color === this.color || aiLevel !== null) name.textContent = shown;
        else {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'name-button';
            button.dataset.action = 'player-sheet#open';
            button.setAttribute('aria-haspopup', 'dialog');
            button.textContent = shown;
            name.replaceChildren(button);
        }
        portrait.replaceChildren(...(them ? [face(them)] : color === this.color ? this.faces.mine : this.faces.theirs));
    }

    /** The strip of the player to move is lit; "À toi" when it is the player's own turn. */
    private renderTurn(turn: Color | null): void {
        if (!this.board) return;
        const bottom = this.board.orientation;
        renderTurn(this.topSide, this.bottomSide, bottom, turn);
        this.turnChipTarget.hidden = turn !== this.color || bottom !== this.color;
    }

    /** An offer from the opponent slides over the bottom of the board, with a gentle nudge unless it was there before the player. */
    private showOffer(element: HTMLElement, shown: boolean, quietly = false): void {
        if (element.hidden === !shown) return;
        element.hidden = !shown;
        if (shown && !quietly) feedback().play('notify');
    }

    private addChatLine(user: string, text: string): void {
        const line = document.createElement('p');
        const mine = user.toLowerCase() === this.usernameValue.toLowerCase();
        line.className = 'chat-line';
        line.dataset.from = user === 'lichess' ? 'lichess' : mine ? 'me' : 'them';
        if (!mine && user !== 'lichess') {
            const name = document.createElement('span');
            name.className = 'chat-name';
            name.textContent = this.opponent?.name ?? user;
            line.append(name);
        }
        const body = document.createElement('span');
        body.className = 'chat-text';
        body.textContent = text;
        line.append(body);
        this.chatLinesTarget.append(line);
    }

    /** The chat so far, the messages written while the player was away included: a dot says there are some. */
    private async loadChat(): Promise<void> {
        if (this.chatMeanwhile) return; // on its way already
        this.chatMeanwhile = [];
        const lines = await this.lichess.chat(this.gameIdValue).catch(() => null);
        const meanwhile = this.chatMeanwhile;
        this.chatMeanwhile = null;
        if (!lines) return; // what is shown stays
        // Those that came during the request may or may not be in the answer.
        const end = lines.slice(-meanwhile.length || lines.length);
        const missing = meanwhile.filter((line) => !end.some((known) => known.user === line.user && known.text === line.text));
        this.chatLinesTarget.replaceChildren();
        [...lines, ...missing].forEach((line) => this.addChatLine(line.user, line.text));
        this.chatLoaded = true;
        this.renderChat();
        if (this.chatTarget.open) this.noteChatSeen();
        else this.chatDotTarget.hidden = this.theirLines() <= this.chatSeen();
    }

    private theirLines(): number {
        return this.chatLinesTarget.querySelectorAll('[data-from="them"]').length;
    }

    private get chatKey(): string {
        return `hortus-chat:${this.gameIdValue}`;
    }

    /** How many of the opponent's messages were read in this game, on this phone. */
    private chatSeen(): number {
        try {
            return Number(localStorage.getItem(this.chatKey) ?? 0);
        } catch {
            return 0;
        }
    }

    private noteChatSeen(): void {
        try {
            localStorage.setItem(this.chatKey, String(this.theirLines()));
        } catch {
            // Private browsing: the dot may come back for a message already read.
        }
    }

    private renderChat(): void {
        this.chatEmptyTarget.hidden = this.chatLinesTarget.children.length > 0;
        this.chatLinesTarget.scrollTop = this.chatLinesTarget.scrollHeight;
    }

    private renderClocks(): void {
        if (!this.board || !this.game) return;
        if (!this.clock) {
            this.clockTopTarget.hidden = this.clockBottomTarget.hidden = true;
            return;
        }
        renderClocks(this.topSide, this.bottomSide, this.board.orientation, this.clock, this.color, this.isCorrespondence ? { format: formatDelay, low: 3_600_000, runningOnly: true } : {});
    }
}
