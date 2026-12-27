import type { Scene, Stage } from '../domain/coach/Staging.ts';
import type { Uci } from '../domain/types.ts';
import type { BoardArrows } from './BoardArrows.ts';
import type { BoardView } from './BoardView.ts';

/** A position to show, with the move that led to it. */
export interface Shown {
    fen: string;
    last: Uci | null;
}

type Drawn = Pick<Scene, 'on' | 'shapes'>;

/** How long the move is seen on the board before it is taken back to show what was better (ms). */
const BACK = 900;
/** The time the pieces need to land before the first sign (ms). */
const LAND = 200;

/**
 * Michel's scenes on a board (domain/coach/Staging.ts): one drawing at a time, on the position it is about. The board shows
 * the move commented; a scene about what to play instead takes that move back, without a sound, and the scene after it
 * plays it again.
 */
export class SceneBoard {
    /** The position on the board: after the move commented, or before it. */
    on: Stage = 'after';
    private scenes: readonly Drawn[] = [];
    private shown: Record<Stage, Shown> | null = null;
    private index = 0;
    private timer: ReturnType<typeof setTimeout> | undefined;

    /** @param onStage the board has gone back before the move, or returned to it */
    constructor(private readonly board: Pick<BoardView, 'setPosition' | 'orientation'>, private readonly arrows: Pick<BoardArrows, 'draw' | 'clear'>, private readonly onStage: (on: Stage) => void) {}

    /**
     * The scenes of the move that has just come on the board; the first one is drawn at once.
     * @param options `settled`: nothing is being played (a page opened on the move), so that nothing needs to be seen first
     */
    open(scenes: readonly Drawn[], shown: Record<Stage, Shown>, options: { settled?: boolean } = {}): void {
        this.close();
        this.scenes = scenes;
        this.shown = shown;
        if (scenes[0]?.on === 'before' && !options.settled) this.timer = setTimeout(() => this.turnTo(0), BACK);
        else this.turnTo(0);
    }

    turnTo(index: number): void {
        const scene = this.scenes[index];
        if (!scene || !this.shown) return;
        clearTimeout(this.timer);
        this.index = index;
        if (scene.on !== this.on) {
            this.on = scene.on;
            this.board.setPosition(this.shown[scene.on].fen, this.shown[scene.on].last);
            this.onStage(scene.on);
        }
        this.redraw();
    }

    /** Whether something is drawn, or about to be. */
    get drawn(): boolean {
        return !!this.scenes[this.index]?.shapes.length;
    }

    /** Back to the first scene, when Michel starts again from there. */
    rewind(): void {
        if (this.index > 0) this.turnTo(0);
    }

    /** The drawing again, as the board stands (turned round). */
    redraw(animate = true): void {
        const scene = this.scenes[this.index];
        if (scene?.on === this.on) this.arrows.draw(scene.shapes, this.board.orientation, { animate, delay: LAND });
    }

    /** No more scenes: the board is left as it is, for the next position. */
    close(): void {
        clearTimeout(this.timer);
        this.scenes = [];
        this.index = 0;
        this.on = 'after';
        this.arrows.clear();
    }
}
