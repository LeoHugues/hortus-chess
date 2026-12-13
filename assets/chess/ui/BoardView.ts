import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { Chess, type Move } from 'chess.js';
import { colorOfTurn, parseUci, type Color, type Uci } from '../domain/types.ts';
import { choosePromotion } from './Promotion.ts';
import { DragFeel } from './DragFeel.ts';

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
}

export const DEFAULT_SETTINGS: BoardSettings = { coordinates: true, legalMoves: true, lastMove: true, animation: true, autoQueen: false, premove: true };

export interface BoardOptions {
    fen: string;
    orientation: Color;
    /** Who may move: a colour, both, or no one (a position only shown). */
    movable: Color | 'both' | 'none';
    settings?: Partial<BoardSettings>;
    onMove?: (uci: Uci, move: Move) => void;
}

/**
 * The arrows and circles drawn on the board, in the app's colours and easy to see on every board theme:
 * green for the best move, paleBlue for a hint or the engine's idea (warm and golden), red for a warning.
 */
const BRUSHES = {
    green: { key: 'g', color: '#5FB04A', opacity: 0.9, lineWidth: 11 },
    red: { key: 'r', color: '#E5533F', opacity: 0.9, lineWidth: 11 },
    blue: { key: 'b', color: '#3F86D6', opacity: 0.9, lineWidth: 11 },
    yellow: { key: 'y', color: '#F6C453', opacity: 0.95, lineWidth: 11 },
    paleBlue: { key: 'pb', color: '#F2B43C', opacity: 0.88, lineWidth: 12 },
    paleGreen: { key: 'pg', color: '#5FB04A', opacity: 0.55, lineWidth: 14 },
    paleRed: { key: 'pr', color: '#E5533F', opacity: 0.5, lineWidth: 14 },
    paleGrey: { key: 'pgr', color: '#4A4A4A', opacity: 0.35, lineWidth: 14 },
};

export class BoardView {
    readonly ground: Api;
    chess: Chess;
    private movable: Color | 'both' | 'none';
    private readonly settings: BoardSettings;
    private readonly onMove: ((uci: Uci, move: Move) => void) | undefined;
    private readonly feel: DragFeel;

    constructor(private readonly element: HTMLElement, options: BoardOptions) {
        this.chess = new Chess(options.fen);
        this.movable = options.movable;
        this.settings = { ...DEFAULT_SETTINGS, ...options.settings };
        this.onMove = options.onMove;
        this.ground = Chessground(element, {
            fen: options.fen,
            orientation: options.orientation,
            coordinates: this.settings.coordinates,
            animation: { enabled: this.settings.animation, duration: 180 },
            highlight: { lastMove: this.settings.lastMove, check: true },
            premovable: { enabled: this.settings.premove },
            drawable: { enabled: true, visible: true, brushes: BRUSHES },
            draggable: { showGhost: true },
            movable: { free: false, showDests: this.settings.legalMoves, events: { after: (orig, dest) => void this.userMove(orig, dest) } },
        } satisfies Config);
        this.feel = new DragFeel(element, this.ground);
        this.sync();
    }

    /** Shows a new position (a move of the opponent, of the solution, or the history browsed). */
    setPosition(fen: string, lastMove?: Uci | null): void {
        this.chess = new Chess(fen);
        this.ground.set({ fen, lastMove: lastMove ? ([lastMove.slice(0, 2), lastMove.slice(2, 4)] as Key[]) : undefined });
        this.sync();
    }

    /** Plays a move on the board (one not made by the hand), animated. Returns the chess.js move. */
    play(uci: Uci): Move {
        const move = this.chess.move(parseUci(uci));
        this.ground.move(move.from as Key, move.to as Key);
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
        this.ground.set({ orientation: color });
    }

    flip(): void {
        this.ground.toggleOrientation();
    }

    get orientation(): Color {
        return this.ground.state.orientation;
    }

    /** Arrows and circles drawn by the page (the engine's best move, a hint, a lesson). */
    setShapes(shapes: DrawShape[]): void {
        this.ground.setAutoShapes(shapes);
        if (this.ground.state.highlight.custom?.size) this.mark([]);
    }

    /** Lights squares up in gold, pulsing gently: "this piece" (a hint, a lesson's focus). */
    mark(squares: string[]): void {
        this.ground.set({ highlight: { custom: new Map(squares.map((square) => [square as Key, 'is-marked'])) } });
    }

    arrow(uci: Uci, brush = 'green'): DrawShape {
        return { orig: uci.slice(0, 2) as Key, dest: uci.slice(2, 4) as Key, brush };
    }

    circle(square: string, brush = 'green'): DrawShape {
        return { orig: square as Key, brush };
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

    destroy(): void {
        this.feel.destroy();
        this.ground.destroy();
    }

    private async userMove(orig: Key, dest: Key): Promise<void> {
        const candidates = this.chess.moves({ verbose: true }).filter((m) => m.from === orig && m.to === dest);
        if (candidates.length === 0) {
            this.ground.set({ fen: this.chess.fen() });
            this.sync();
            return;
        }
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
