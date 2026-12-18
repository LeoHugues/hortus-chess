import { showSteps } from '../chess/ui/steps.ts';
import { Controller } from '@hotwired/stimulus';
import { Chess } from 'chess.js';
import { BoardView } from '../chess/ui/BoardView.ts';
import { renderMoveList } from '../chess/ui/MoveList.ts';
import { StockfishEngine } from '../chess/infrastructure/StockfishEngine.ts';
import { BotPlayer, type BotSettings } from '../chess/domain/BotPlayer.ts';
import { Clock } from '../chess/domain/Clock.ts';
import { agreedDraw, boardOutcome, describe, resignation, timeout, type Outcome } from '../chess/domain/Outcome.ts';
import { opposite, type Color, type Uci } from '../chess/domain/types.ts';
import { winPercent } from '../chess/domain/WinningChances.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';
import { toast } from '../chess/ui/Toast.ts';
import { renderCaptured } from '../chess/ui/Captured.ts';
import { boardPill } from '../chess/ui/BoardPill.ts';
import { renderClocks, renderTurn, type StripSide } from '../chess/ui/PlayerStrips.ts';
import { Coach } from '../chess/ui/Coach.ts';
import { confetti } from '../chess/ui/Celebration.ts';
import { gameOver } from '../chess/domain/Michel.ts';
import { reviewReady, showFigures, showXp } from '../chess/ui/GameEnd.ts';

/**
 * A game against one of the app's bots, played in the browser. The game in progress survives leaving
 * the page (it is kept in localStorage); once over it is sent to the server and can be reviewed.
 * The screen is the online game's (templates/_ui/game.html.twig), with a hint in the middle of its bar.
 */
const STORAGE_KEY = 'hortus.bot-game';

interface SavedGame {
    bot: string;
    color: Color;
    timeControl: string;
    pgn: string;
    clock: { white: number; black: number } | null;
}

export default class extends Controller<HTMLElement> {
    static targets = ['board', 'frame', 'moves', 'status', 'clockTop', 'clockBottom', 'result', 'resultLabel', 'resultTitle', 'resultText', 'reviewLink', 'thinking', 'takeback', 'hint', 'playerTop', 'playerBottom', 'stripTop', 'stripBottom', 'turnChip', 'coach', 'resignButton', 'drawButton', 'backButton', 'forwardButton', 'backToGame', 'figures', 'endKey'];
    static values = { bot: String, botName: String, settings: Object, color: String, timeControl: String, saveUrl: String };

    declare readonly boardTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly resultLabelTarget: HTMLElement;
    declare readonly stripTopTarget: HTMLElement;
    declare readonly stripBottomTarget: HTMLElement;
    declare readonly turnChipTarget: HTMLElement;
    declare readonly coachTarget: HTMLElement;
    declare readonly takebackTarget: HTMLButtonElement;
    declare readonly hintTarget: HTMLButtonElement;
    declare readonly resignButtonTarget: HTMLButtonElement;
    declare readonly drawButtonTarget: HTMLButtonElement;
    declare readonly backButtonTarget: HTMLButtonElement;
    declare readonly forwardButtonTarget: HTMLButtonElement;
    declare readonly backToGameTarget: HTMLButtonElement;
    declare readonly movesTarget: HTMLElement;
    declare readonly statusTarget: HTMLElement;
    declare readonly clockTopTarget: HTMLElement;
    declare readonly clockBottomTarget: HTMLElement;
    declare readonly resultTarget: HTMLDialogElement;
    declare readonly resultTitleTarget: HTMLElement;
    declare readonly resultTextTarget: HTMLElement;
    declare readonly reviewLinkTarget: HTMLAnchorElement;
    declare readonly figuresTarget: HTMLElement;
    declare readonly endKeyTarget: HTMLAnchorElement;
    declare readonly thinkingTarget: HTMLElement;
    declare readonly hasClockTopTarget: boolean;
    declare readonly playerTopTarget: HTMLElement;
    declare readonly playerBottomTarget: HTMLElement;
    declare readonly hasPlayerTopTarget: boolean;
    declare readonly hasPlayerBottomTarget: boolean;
    declare readonly botValue: string;
    declare readonly botNameValue: string;
    declare readonly settingsValue: BotSettings;
    declare readonly colorValue: Color;
    declare readonly timeControlValue: string;
    declare readonly saveUrlValue: string;

    private board!: BoardView;
    private engine!: StockfishEngine;
    private bot!: BotPlayer;
    private game = new Chess();
    private color: Color = 'white';
    private clock: Clock | null = null;
    private ticker = 0;
    private over = false;
    private viewing: number | null = null;

    connect(): void {
        const saved = this.restore();
        this.color = saved?.color ?? this.colorValue;
        if (saved) this.game.loadPgn(saved.pgn);
        const [minutes, increment] = this.timeControlValue ? this.timeControlValue.split('+').map(Number) : [0, 0];
        if (minutes) {
            this.clock = new Clock(minutes! * 60_000, increment! * 1000);
            if (saved?.clock) this.clock.sync(saved.clock.white, saved.clock.black, null);
        }
        this.element.querySelector<HTMLElement>('[data-captured="me"]')?.setAttribute('data-captured', this.color);
        this.element.querySelector<HTMLElement>('[data-captured="bot"]')?.setAttribute('data-captured', opposite(this.color));
        this.engine = new StockfishEngine();
        this.bot = new BotPlayer(this.engine, this.settingsValue);
        this.board = new BoardView(this.boardTarget, {
            fen: this.game.fen(),
            orientation: this.color,
            movable: this.color,
            settings: playerSettings(),
            onMove: (uci) => this.onPlayerMove(uci),
        });
        const last = this.game.history({ verbose: true }).at(-1);
        if (last) this.board.setPosition(this.game.fen(), last.lan);
        this.render();
        if (this.clock) this.ticker = window.setInterval(() => this.tick(), 100);
        if (this.turn() !== this.color) void this.botMove();
        else if (this.game.history().length > 0) this.clock?.start(this.color);
    }

    disconnect(): void {
        window.clearInterval(this.ticker);
        this.engine?.terminate();
        this.board?.destroy();
        if (!this.over) this.save();
    }

    // —— Actions ——

    resign(): void {
        if (this.over) return;
        feedback().play('heavy');
        void this.finish(resignation(this.color));
    }

    offerDraw(): void {
        if (this.over) return;
        // The bot accepts when the game is level and long enough, as a reasonable opponent would.
        void this.engine.search(this.game.fen(), { depth: 12 }).then((result) => {
            const evaluation = result.lines[0];
            const level = evaluation ? Math.abs(winPercent(evaluation) - 50) < 8 : false;
            if (level && this.game.history().length >= 40) {
                void this.finish(agreedDraw());
            } else {
                boardPill(this.frameTarget, `${this.botNameValue} refuse la nulle`);
                feedback().play('warning');
            }
        });
    }

    /** Takes back the player's last move (and the bot's answer). */
    takeback(): void {
        if (this.over || this.turn() !== this.color || this.game.history().length < 2) return;
        this.game.undo();
        this.game.undo();
        const last = this.game.history({ verbose: true }).at(-1);
        this.board.setPosition(this.game.fen(), last?.lan ?? null);
        this.viewing = null;
        this.render();
        this.save();
    }

    /** The engine's best move, as an arrow. */
    async hint(): Promise<void> {
        if (this.over || this.turn() !== this.color) return;
        const result = await this.engine.search(this.game.fen(), { depth: 14 });
        if (result.best) {
            this.board.setShapes([this.board.arrow(result.best, 'paleBlue')]);
            boardPill(this.frameTarget, 'Le conseil de Michel', 'sun');
        }
    }

    flip(): void {
        this.board.flip();
        if (this.hasPlayerTopTarget && this.hasPlayerBottomTarget) {
            const top = this.playerTopTarget.innerHTML;
            this.playerTopTarget.innerHTML = this.playerBottomTarget.innerHTML;
            this.playerBottomTarget.innerHTML = top;
        }
        this.renderClocks();
        this.renderControls();
    }

    /** Browsing the moves played (the board shows the position, the game goes on once back). */
    select(ply: number): void {
        const history = this.game.history({ verbose: true });
        const total = history.length;
        this.viewing = ply >= total ? null : ply;
        const fen = ply === 0 ? (history[0]?.before ?? this.game.fen()) : history[ply - 1]!.after;
        this.board.setPosition(fen, ply > 0 ? history[ply - 1]!.lan : null);
        this.board.setMovable(this.viewing === null && !this.over ? this.color : 'none');
        this.renderMoves();
        this.renderControls();
        renderCaptured(this.element, fen);
        this.renderStatus();
    }

    /** From a past position, back to the game as it stands. */
    backToGame(): void {
        feedback().play('select');
        this.select(this.game.history().length);
    }

    previous(): void {
        this.select(Math.max(0, (this.viewing ?? this.game.history().length) - 1));
    }

    next(): void {
        this.select(Math.min(this.game.history().length, (this.viewing ?? this.game.history().length) + 1));
    }

    newGame(): void {
        localStorage.removeItem(STORAGE_KEY);
        window.location.reload();
    }

    // —— The game ——

    private onPlayerMove(uci: Uci): void {
        this.board.setShapes([]);
        const move = this.game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        feedback().play(moveCue(move));
        this.clock?.press(this.color);
        this.afterMove();
        if (!this.over) void this.botMove();
    }

    private async botMove(): Promise<void> {
        this.thinkingTarget.hidden = false;
        const fen = this.game.fen();
        const started = performance.now();
        const uci = await this.bot.choose(fen);
        const wait = this.bot.thinkingTime(fen) - (performance.now() - started);
        if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
        this.thinkingTarget.hidden = true;
        if (this.over || this.game.fen() !== fen) return;
        const move = this.game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        if (this.viewing === null) this.board.play(uci);
        feedback().play(moveCue(move));
        if (this.game.inCheck() && !this.game.isCheckmate()) boardPill(this.frameTarget, 'Échec !', 'check');
        if (this.clock) {
            if (this.game.history().length <= 2) this.clock.start(opposite(this.color));
            this.clock.press(opposite(this.color));
        }
        this.afterMove();
    }

    private afterMove(): void {
        this.render();
        this.save();
        const outcome = boardOutcome(this.game);
        if (outcome) void this.finish(outcome);
    }

    private tick(): void {
        if (!this.clock || this.over) return;
        this.renderClocks();
        const flagged = this.clock.flagged();
        if (flagged) void this.finish(timeout(flagged, this.game));
    }

    private async finish(outcome: Outcome): Promise<void> {
        if (this.over) return;
        this.over = true;
        this.clock?.stop();
        this.engine.stop();
        this.board.setMovable('none');
        this.thinkingTarget.hidden = true;
        localStorage.removeItem(STORAGE_KEY);
        feedback().play('end');
        this.game.setHeader('Event', `Partie contre ${this.botNameValue}`);
        this.game.setHeader('Site', 'Hortus Chess');
        this.game.setHeader('Date', new Date().toISOString().slice(0, 10).replaceAll('-', '.'));
        this.game.setHeader('White', this.color === 'white' ? 'Moi' : this.botNameValue);
        this.game.setHeader('Black', this.color === 'black' ? 'Moi' : this.botNameValue);
        this.game.setHeader('Result', outcome.result);
        const result = outcome.winner === null ? 'draw' : outcome.winner === this.color ? 'win' : 'loss';
        this.resultTitleTarget.textContent = result === 'draw' ? 'Nulle' : result === 'win' ? 'Victoire !' : 'Défaite';
        this.resultTextTarget.textContent = describe(outcome, this.color);
        this.statusTarget.textContent = describe(outcome, this.color);
        showFigures(this.figuresTarget, this.game.history({ verbose: true }), this.color);
        reviewReady([this.reviewLinkTarget, this.endKeyTarget], undefined);
        this.renderControls();
        // A breath before the verdict: the last move is seen on the board first.
        await new Promise((resolve) => setTimeout(resolve, 650));
        this.resultTarget.showModal();
        new Coach(this.coachTarget).say(gameOver(result));
        if (result === 'win') confetti();
        feedback().play(result === 'win' ? 'success' : result === 'loss' ? 'error' : 'notify');
        try {
            const saved = await postJson<{ reviewUrl: string; reward: Reward }>(this.saveUrlValue, {
                bot: this.botValue,
                color: this.color,
                pgn: this.game.pgn(),
                result: outcome.result,
                termination: outcome.termination,
                fen: this.game.fen(),
                timeControl: this.timeControlValue,
            });
            reviewReady([this.reviewLinkTarget, this.endKeyTarget], saved.reviewUrl);
            showXp(this.figuresTarget, saved.reward?.xp ?? 0);
            // The XP is among the figures of the end: no other flying over them, the cards (level, badges) still come.
            celebrate(saved.reward ? { ...saved.reward, xp: 0 } : saved.reward);
        } catch (error) {
            reviewReady([this.reviewLinkTarget, this.endKeyTarget], null);
            toast(error instanceof Error ? error.message : 'La partie n’a pas pu être enregistrée.', 'error');
        }
    }

    // —— Display ——

    private render(): void {
        this.renderMoves();
        this.renderClocks();
        this.renderControls();
        renderCaptured(this.element, this.game.fen());
        this.renderStatus();
    }

    private renderStatus(): void {
        if (this.over) return;
        this.statusTarget.textContent = this.viewing !== null
            ? this.viewing === 0 ? 'Tu revois le début de la partie' : `Tu revois le coup ${Math.ceil(this.viewing / 2)}`
            : this.turn() === this.color ? (this.game.inCheck() ? 'Échec ! À toi de jouer' : 'À toi de jouer') : `${this.botNameValue} réfléchit`;
    }

    /** Whose turn it is around the board, and which buttons can be used now. */
    private renderControls(): void {
        const turn = this.over ? null : this.turn();
        renderTurn(this.topSide, this.bottomSide, this.board.orientation, turn);
        this.turnChipTarget.hidden = turn !== this.color || this.board.orientation !== this.color || this.viewing !== null;
        const myTurn = !this.over && turn === this.color;
        this.takebackTarget.disabled = !myTurn || this.game.history().length < 2 || this.viewing !== null;
        this.hintTarget.disabled = !myTurn;
        this.resignButtonTarget.hidden = this.drawButtonTarget.hidden = this.over;
        const shown = this.viewing ?? this.game.history().length;
        showSteps(this.backButtonTarget, this.forwardButtonTarget, shown, this.game.history().length);
        this.hintTarget.hidden = this.viewing !== null || this.over;
        this.backToGameTarget.hidden = this.viewing === null;
        this.endKeyTarget.classList.toggle('is-away', !this.over || this.viewing !== null);
    }

    private renderMoves(): void {
        const history = this.game.history();
        renderMoveList(this.movesTarget, history.map((san) => ({ san })), this.viewing ?? history.length, (ply) => this.select(ply));
    }

    private renderClocks(): void {
        if (!this.clock || !this.hasClockTopTarget) return;
        renderClocks(this.topSide, this.bottomSide, this.board.orientation, this.clock, this.color);
    }

    private get topSide(): StripSide {
        return { strip: this.stripTopTarget, clock: this.hasClockTopTarget ? this.clockTopTarget : null };
    }

    private get bottomSide(): StripSide {
        return { strip: this.stripBottomTarget, clock: this.hasClockTopTarget ? this.clockBottomTarget : null };
    }

    private turn(): Color {
        return this.game.turn() === 'w' ? 'white' : 'black';
    }

    private save(): void {
        if (this.game.history().length === 0) return;
        const state = this.clock?.state();
        const saved: SavedGame = { bot: this.botValue, color: this.color, timeControl: this.timeControlValue, pgn: this.game.pgn(), clock: state ? { white: state.white, black: state.black } : null };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    }

    private restore(): SavedGame | null {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as SavedGame | null;
            return saved && saved.bot === this.botValue && saved.timeControl === this.timeControlValue ? saved : null;
        } catch {
            return null;
        }
    }
}
