import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { Key } from 'chessground/types';
import { Chess, type Move } from 'chess.js';
import type { InsightArrow, InsightShape, InsightTone } from '../domain/coach/Shapes.ts';
import { colorOfTurn, parseUci, type Color, type Uci } from '../domain/types.ts';
import { BoardArrows, TONE_COLORS } from './BoardArrows.ts';
import { choosePromotion } from './Promotion.ts';
import { DragFeel } from './DragFeel.ts';
import { effectOf, type EffectStyle, MOVE_MS, MoveEffects } from './MoveEffects.ts';
import { IllegalFeedback } from './IllegalFeedback.ts';

/**
 * A board one can play on: Chessground draws it, chess.js knows the legal moves. The page decides who
 * may move (`movable`) and receives the moves played (`onMove`), promotion included.
 */
export interface BoardSettings {
    coordinates: boolean;
    legalMoves: boolean;
    lastMove: boolean;
    animation: boolean;
    autoQueen: boolean;
    premove: boolean;
    /** What a move leaves on the board, when animated (Settings::EFFECTS). */
    effects: EffectStyle;
}

export const DEFAULT_SETTINGS: BoardSettings = { coordinates: true, legalMoves: true, lastMove: true, animation: true, autoQueen: false, premove: true, effects: 'classique' };

export interface BoardOptions {
    fen: string;
    /** The move that led there, lit when the player wants it. */
    lastMove?: Uci | null;
    orientation: Color;
    /** Who may move: a colour, both, or no one (a position only shown). */
    movable: Color | 'both' | 'none';
    settings?: Partial<BoardSettings>;
    onMove?: (uci: Uci, move: Move) => void;
    /** A move made while it is not the player's turn (chessground's premove): given to the page as it is set. */
    onPremove?: (uci: Uci) => void;
    /** A square touched, whoever may move (Michel asks for a piece). */
    onTouch?: (square: string) => void;
}

/** What the player draws with the right button (Chessground's own arrows), in the colours of the app's. */
const BRUSHES = {
    green: { key: 'g', color: TONE_COLORS.best, opacity: 0.84, lineWidth: 14 },
    red: { key: 'r', color: TONE_COLORS.threat, opacity: 0.84, lineWidth: 14 },
    blue: { key: 'b', color: TONE_COLORS.idea, opacity: 0.84, lineWidth: 14 },
    yellow: { key: 'y', color: '#F2B13F', opacity: 0.88, lineWidth: 14 },
};

export class BoardView {
    readonly ground: Api;
    chess: Chess;
    private movable: Color | 'both' | 'none';
    private readonly settings: BoardSettings;
    private readonly onMove: ((uci: Uci, move: Move) => void) | undefined;
    private readonly feel: DragFeel;
    /** A move the rules refuse: why, said by the board. */
    private readonly illegal: IllegalFeedback;
    /** What a move leaves for a blink; null when the player wants no animation. */
    private readonly effects: MoveEffects | null;
    /** What the page draws (setShapes). */
    private readonly signs = new BoardArrows(null, () => this.ground);
    private shapes: readonly InsightShape[] = [];

    constructor(private readonly element: HTMLElement, options: BoardOptions) {
        this.chess = new Chess(options.fen);
        this.movable = options.movable;
        this.settings = { ...DEFAULT_SETTINGS, ...options.settings };
        this.onMove = options.onMove;
        this.ground = Chessground(element, {
            fen: options.fen,
            lastMove: squaresOf(options.lastMove),
            orientation: options.orientation,
            coordinates: this.settings.coordinates,
            animation: { enabled: this.settings.animation, duration: MOVE_MS },
            highlight: { lastMove: this.settings.lastMove, check: true },
            premovable: { enabled: this.settings.premove || Boolean(options.onPremove), events: { set: (orig, dest) => options.onPremove?.(`${orig}${dest}` as Uci) } },
            drawable: { enabled: true, visible: true, brushes: BRUSHES },
            draggable: { showGhost: true },
            events: { select: (key) => options.onTouch?.(key) },
            movable: { free: false, showDests: this.settings.legalMoves, events: { after: (orig, dest) => void this.userMove(orig, dest) } },
        } satisfies Config);
        element.addEventListener('pointerdown', this.findBoard, { capture: true, passive: true });
        this.feel = new DragFeel(element, this.ground);
        this.illegal = new IllegalFeedback(element, this.ground, () => this.chess.fen());
        this.effects = this.settings.animation ? new MoveEffects(this.ground, this.settings.effects) : null;
        this.sync();
    }

    /**
     * Chessground keeps the place of its board, and the board may have moved since (another view of the page, BoardCentring.ts):
     * without this, a tap falls beside its square. Each touch reads the place again, before anything else.
     */
    private readonly findBoard = (): void => this.ground.state.dom.bounds.clear();

    /** Shows a new position (a move of the opponent, of the solution, or the history browsed). */
    setPosition(fen: string, lastMove?: Uci | null): void {
        const moved = fen.split(' ')[0] !== this.chess.fen().split(' ')[0];
        const step = moved && lastMove && this.effects ? this.stepTo(fen, lastMove) : null;
        this.chess = new Chess(fen);
        this.ground.set({ fen, lastMove: squaresOf(lastMove) });
        this.sync();
        if (step) this.effects?.show(effectOf(step));
        else if (moved) this.effects?.clear();
    }

    /** Plays a move on the board (one not made by the hand), animated. Returns the chess.js move. */
    play(uci: Uci): Move {
        const move = this.chess.move(parseUci(uci));
        this.ground.move(move.from as Key, move.to as Key);
        this.effects?.show(effectOf(move));
        if (move.promotion || move.flags.includes('e') || move.flags.includes('k') || move.flags.includes('q')) {
            // Promotion, en passant and castling change more than one square.
            this.ground.set({ fen: this.chess.fen() });
        }
        this.sync();
        this.ground.playPremove();
        return move;
    }

    setMovable(movable: Color | 'both' | 'none'): void {
        this.movable = movable;
        this.sync();
    }

    setOrientation(color: Color): void {
        if (color !== this.orientation) this.flip();
    }

    flip(): void {
        this.ground.toggleOrientation();
        this.signs.draw(this.shapes, this.orientation, { animate: false });
    }

    get orientation(): Color {
        return this.ground.state.orientation;
    }

    /** The move that led to the position shown: its two squares. */
    get lastMove(): Uci | null {
        return this.ground.state.lastMove?.join('') ?? null;
    }

    /** Arrows and circles drawn by the page (the engine's best move, a hint, a lesson). */
    setShapes(shapes: readonly InsightShape[], animate = this.settings.animation): void {
        // In place of what it had drawn or lit up; the same again stays still.
        if (this.ground.state.highlight.custom?.size) this.light([], '');
        if (JSON.stringify(shapes) === JSON.stringify(this.shapes)) return;
        this.shapes = shapes;
        this.signs.draw(shapes, this.orientation, { animate });
    }

    /** Lights squares up in gold, pulsing gently: "this piece" (a hint). */
    mark(squares: readonly string[]): void {
        this.light(squares, 'is-marked');
    }

    /** The move just played is not the one: its squares turn red, until the next drawing. */
    markWrong(uci: Uci): void {
        this.light([...new Set([uci.slice(0, 2), uci.slice(2, 4)])], 'is-wrong');
    }

    arrow(uci: Uci, tone: InsightTone = 'best'): InsightArrow {
        return { kind: 'arrow', from: uci.slice(0, 2), to: uci.slice(2, 4), tone };
    }

    /** Briefly shows a wrong move before taking it back (puzzles, lessons). */
    async bounce(uci: Uci): Promise<void> {
        const fen = this.chess.fen();
        this.ground.set({ fen });
        this.ground.move(uci.slice(0, 2) as Key, uci.slice(2, 4) as Key);
        await new Promise((resolve) => setTimeout(resolve, 450));
        this.ground.set({ fen, lastMove: undefined });
        this.sync();
    }

    /** The premove set by the hand, taken back. */
    cancelPremove(): void {
        this.ground.cancelPremove();
    }

    destroy(): void {
        this.element.removeEventListener('pointerdown', this.findBoard, { capture: true });
        this.feel.destroy();
        this.illegal.destroy();
        this.effects?.destroy();
        this.ground.destroy();
    }

    private light(squares: readonly string[], look: string): void {
        this.ground.set({ highlight: { custom: new Map(squares.map((square) => [square as Key, look])) } });
    }

    private async userMove(orig: Key, dest: Key): Promise<void> {
        const candidates = this.chess.moves({ verbose: true }).filter((m) => m.from === orig && m.to === dest);
        if (candidates.length === 0) {
            this.ground.set({ fen: this.chess.fen() });
            this.sync();
            return;
        }
        // Before a promotion is chosen: the piece is already there.
        this.effects?.show(effectOf(candidates[0]!), this.feel.setDown(dest));
        let promotion: string | undefined;
        if (candidates.some((m) => m.promotion)) {
            promotion = this.settings.autoQueen ? 'q' : await choosePromotion(this.element, dest, colorOfTurn(this.chess.turn()), this.orientation);
            if (!promotion) {
                this.ground.set({ fen: this.chess.fen() });
                this.sync();
                return;
            }
        }
        const move = this.chess.move({ from: orig, to: dest, ...(promotion ? { promotion } : {}) });
        if (move.promotion || move.flags.includes('e') || move.flags.includes('k') || move.flags.includes('q')) {
            this.ground.set({ fen: this.chess.fen() });
        }
        this.sync();
        this.onMove?.(move.lan, move);
    }

    /** The move that leads from the position shown to this one, when it is one move ahead of it. */
    private stepTo(fen: string, uci: Uci): Move | null {
        const before = new Chess(this.chess.fen());
        try {
            const move = before.move(parseUci(uci));
            return before.fen().split(' ')[0] === fen.split(' ')[0] ? move : null;
        } catch {
            return null;
        }
    }

    /** Whose turn, which moves are legal, the check: told to Chessground after every change. */
    private sync(): void {
        const turn = colorOfTurn(this.chess.turn());
        const canMove = this.movable === 'both' || this.movable === turn;
        const dests = new Map<Key, Key[]>();
        if (canMove && !this.chess.isGameOver()) {
            for (const move of this.chess.moves({ verbose: true })) {
                const list = dests.get(move.from as Key) ?? [];
                list.push(move.to as Key);
                dests.set(move.from as Key, list);
            }
        }
        const premoveColor = this.movable === 'both' || this.movable === 'none' ? undefined : this.movable;
        this.ground.set({
            turnColor: turn,
            check: this.chess.inCheck() ? turn : false,
            movable: { color: canMove ? turn : premoveColor, dests },
        });
    }
}

function squaresOf(move: Uci | null | undefined): Key[] | undefined {
    return move ? ([move.slice(0, 2), move.slice(2, 4)] as Key[]) : undefined;
}
