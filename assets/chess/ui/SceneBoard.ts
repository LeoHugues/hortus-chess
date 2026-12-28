import type { Move } from 'chess.js';
import type { InsightShape } from '../domain/coach/Shapes.ts';
import type { Uci } from '../domain/types.ts';
import type { BoardArrows } from './BoardArrows.ts';
import type { BoardView } from './BoardView.ts';

/** A board on the way, with the move that led to it. */
export interface Shown {
    fen: string;
    /** The squares to light. */
    last: Uci | null;
    /** The move played to come to it; none when one is taken back. */
    move?: Move | undefined;
}

/** Where to stop on the way: a board, by its place, and what is drawn on it. */
export interface Stop {
    at: number;
    shapes: readonly InsightShape[];
}

/** The time between two moves played one after the other: each is seen to land (ms). */
const STEP = 700;
/** The time the pieces need to land before the first sign (ms). */
const LAND = 200;

/**
 * The review's board while Michel speaks: what he draws on the move shown (domain/coach/Staging.ts), or an answer of his
 * (domain/coach/Demonstration.ts), its moves played one by one up to the board each of his sentences is about.
 *
 * The way starts on the move shown. The board goes along it a move at a time, a move taken back included, so that two pieces
 * are never seen to move at once; where it has to be elsewhere at once, the boards in between go by unseen.
 */
export class SceneBoard {
    /** Where the board stands on the way: 0, on the move shown. */
    here = 0;
    private way: readonly Shown[] = [];
    private stops: readonly Stop[] = [];
    private index = 0;
    private timer: ReturnType<typeof setTimeout> | undefined;

    /** @param onBoard the board has come to another position of the way; `seen`: by a move played in front of the reader */
    constructor(private readonly board: Pick<BoardView, 'setPosition' | 'orientation'>, private readonly arrows: Pick<BoardArrows, 'draw' | 'clear'>, private readonly onBoard: (shown: Shown, seen: boolean) => void) {}

    /**
     * Something else to show, from its first stop.
     * @param here where the board stands on the new way; -1 when it is not on it yet. By default, on the move shown
     */
    open(way: readonly Shown[], stops: readonly Stop[], here?: number): void {
        if (here === undefined) this.leave();
        this.close();
        this.way = way;
        this.stops = stops;
        this.here = here ?? 0;
        this.turnTo(0);
    }

    /** Goes to a stop, move after move; its drawing comes with the last one. */
    turnTo(index: number): void {
        const stop = this.stops[index];
        if (!stop) return;
        clearTimeout(this.timer);
        this.index = index;
        // Read again from the start, or gone on before the end of the last one: what is in between is not played again.
        const from = index > 0 ? this.stops[index - 1]!.at : 0;
        if (this.here > stop.at || (this.here >= 0 && this.here < from)) this.jump(from);
        this.walk();
    }

    /** The moves up to the stop, all at once. @returns false when the board is there already */
    finish(): boolean {
        if (!this.walking) return false;
        clearTimeout(this.timer);
        this.jump(this.stops[this.index]!.at);
        this.redraw();
        return true;
    }

    /** Whether moves are still being played. */
    get walking(): boolean {
        const stop = this.stops[this.index];
        return !!stop && stop.at !== this.here;
    }

    /** The position on the board, as far as the way goes. */
    get fen(): string | undefined {
        return this.way[this.here]?.fen;
    }

    /** The boards gone through since the move shown. */
    get passed(): readonly Shown[] {
        return this.way.slice(1, this.here + 1);
    }

    /** Whether something is drawn, or about to be. */
    get drawn(): boolean {
        return !!this.stops[this.index]?.shapes.length;
    }

    /** All that is drawn on the move shown, at one stop or another. */
    get onMove(): InsightShape[] {
        return this.stops.flatMap(({ at, shapes }) => (at === 0 ? shapes : []));
    }

    /** The drawing again, as the board stands (turned round). */
    redraw(animate = true): void {
        const stop = this.stops[this.index];
        if (stop?.at === this.here) this.arrows.draw(stop.shapes, this.board.orientation, { animate, delay: LAND });
    }

    /** Back on the move shown, unseen: another position of the game comes next. */
    leave(): void {
        clearTimeout(this.timer);
        while (this.here > 0) this.set(this.here - 1);
    }

    /** Nothing more to show: the board is left as it is, for the next position. */
    close(): void {
        clearTimeout(this.timer);
        this.way = [];
        this.stops = [];
        this.index = 0;
        this.here = 0;
        this.arrows.clear();
    }

    private walk(): void {
        const { at } = this.stops[this.index]!;
        if (this.here !== at) {
            this.arrows.clear();
            this.onBoard(this.set(this.here + 1), true);
        }
        if (this.here === at) this.redraw();
        else this.timer = setTimeout(() => this.walk(), STEP);
    }

    private jump(to: number): void {
        while (this.here !== to) this.set(this.here + (to < this.here ? -1 : 1));
        this.onBoard(this.way[to]!, false);
    }

    private set(here: number): Shown {
        const shown = this.way[here]!;
        this.here = here;
        this.board.setPosition(shown.fen, shown.last);
        return shown;
    }
}
