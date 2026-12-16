import type { Api } from 'chessground/api';
import { feedback } from './page.ts';

/**
 * How a piece feels in the hand. Chessground moves the piece; this draws what the finger feels:
 * - the piece picked up grows (a lot under a finger, a little under a mouse) and floats above the finger,
 *   so that it stays in sight;
 * - it follows with some give: a spring that lags a little and leans with the speed of the hand;
 * - a large dark disc, like the finger's shadow, rings the square under it and snaps from square to
 *   square: that is where the piece will land;
 * - a light tick when the piece is taken, and at each square crossed.
 * Chessground's own dragged piece is hidden while this one is shown (board.css, .is-lifting).
 */
const SCALE_TOUCH = 2;
const SCALE_MOUSE = 1.35;
/** How high the piece floats above a finger, in squares. */
const LIFT_TOUCH = 0.85;
const STIFFNESS = 0.32;
const DAMPING = 0.72;
const MAX_TILT = 14;

export class DragFeel {
    private piece: HTMLElement | null = null;
    private shadow: HTMLElement | null = null;
    private pointerId: number | null = null;
    private touch = false;
    private target = { x: 0, y: 0 };
    private position = { x: 0, y: 0 };
    private velocity = { x: 0, y: 0 };
    private square: string | null = null;
    private frame = 0;
    private size = 0;
    private scale = 1;
    private liftedAt = 0;
    private orig: string | null = null;
    private landed: { square: string; at: number } | null = null;

    constructor(private readonly host: HTMLElement, private readonly ground: Api) {
        host.addEventListener('pointerdown', this.onDown, { passive: true });
    }

    destroy(): void {
        this.host.removeEventListener('pointerdown', this.onDown);
        this.drop(false);
    }

    /** Whether the hand has just set a piece down there (rather than tapped the square). */
    setDown(square: string): boolean {
        return this.landed?.square === square && performance.now() - this.landed.at < 150;
    }

    private onDown = (event: PointerEvent): void => {
        if (event.button !== 0 || this.pointerId !== null) return;
        // Chessground takes the piece on the same press (touchstart, mousedown): look once it has.
        requestAnimationFrame(() => {
            const current = this.ground.state.draggable.current;
            if (!current || current.orig === 'a0') return;
            this.lift(event, current.piece.role, current.piece.color, current.orig);
        });
    };

    private lift(event: PointerEvent, role: string, color: string, orig: string): void {
        const bounds = this.ground.state.dom.bounds();
        this.size = bounds.width / 8;
        this.touch = event.pointerType !== 'mouse';
        this.pointerId = event.pointerId;
        this.host.classList.add('is-lifting');

        this.shadow = document.createElement('div');
        this.shadow.className = 'lift-shadow';
        this.piece = document.createElement('div');
        this.piece.className = `lift-piece piece-img ${role} ${color}`;
        const box = this.host.getBoundingClientRect();
        for (const element of [this.shadow, this.piece]) {
            element.style.width = `${this.size}px`;
            element.style.height = `${this.size}px`;
        }
        this.scale = this.touch ? SCALE_TOUCH : SCALE_MOUSE;
        this.liftedAt = performance.now();
        this.host.append(this.shadow, this.piece);
        // The piece starts on its square and rises to the finger.
        const start = this.squareCentre(orig, bounds);
        this.position = { x: start.x - box.left, y: start.y - box.top };
        this.velocity = { x: 0, y: 0 };
        this.aim(event.clientX, event.clientY);
        this.square = this.orig = orig;
        this.placeShadow(orig, bounds);
        feedback().play('select');

        window.addEventListener('pointermove', this.onMove, { passive: true });
        window.addEventListener('pointerup', this.onUp);
        window.addEventListener('pointercancel', this.onUp);
        this.frame = requestAnimationFrame(this.step);
    }

    private onMove = (event: PointerEvent): void => {
        if (event.pointerId !== this.pointerId) return;
        this.aim(event.clientX, event.clientY);
        const bounds = this.ground.state.dom.bounds();
        const square = this.squareAt(event.clientX, event.clientY, bounds);
        if (square !== this.square) {
            this.square = square;
            this.placeShadow(square, bounds);
            if (square) feedback().play('tick');
        }
    };

    private onUp = (event: PointerEvent): void => {
        if (event.pointerId !== this.pointerId) return;
        this.landed = this.square && this.square !== this.orig ? { square: this.square, at: performance.now() } : null;
        this.drop(true);
    };

    private aim(clientX: number, clientY: number): void {
        const box = this.host.getBoundingClientRect();
        this.target = { x: clientX - box.left, y: clientY - box.top - (this.touch ? this.size * LIFT_TOUCH : 0) };
    }

    /** One frame of the spring: the piece runs after the finger, and leans with its speed. */
    private step = (): void => {
        if (!this.piece) return;
        this.velocity.x = (this.velocity.x + (this.target.x - this.position.x) * STIFFNESS) * DAMPING;
        this.velocity.y = (this.velocity.y + (this.target.y - this.position.y) * STIFFNESS) * DAMPING;
        this.position.x += this.velocity.x;
        this.position.y += this.velocity.y;
        const tilt = Math.max(-MAX_TILT, Math.min(MAX_TILT, this.velocity.x * 0.9));
        // It grows as it is taken, with a little overshoot.
        const t = Math.min(1, (performance.now() - this.liftedAt) / 200);
        const back = 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
        const scale = 1 + (this.scale - 1) * back;
        this.piece.style.transform = `translate3d(${(this.position.x - this.size / 2).toFixed(1)}px, ${(this.position.y - this.size / 2).toFixed(1)}px, 0) rotate(${tilt.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
        this.frame = requestAnimationFrame(this.step);
    };

    private drop(animate: boolean): void {
        cancelAnimationFrame(this.frame);
        window.removeEventListener('pointermove', this.onMove);
        window.removeEventListener('pointerup', this.onUp);
        window.removeEventListener('pointercancel', this.onUp);
        this.pointerId = null;
        const piece = this.piece;
        const shadow = this.shadow;
        this.piece = null;
        this.shadow = null;
        this.host.classList.remove('is-lifting');
        if (!piece || !shadow) return;
        if (!animate) {
            piece.remove();
            shadow.remove();
            return;
        }
        // The piece is set down: chessground shows it on its square at once, ours fades as it shrinks.
        piece.classList.add('is-dropped');
        shadow.classList.add('is-dropped');
        window.setTimeout(() => {
            piece.remove();
            shadow.remove();
        }, 160);
    }

    private squareAt(clientX: number, clientY: number, bounds: DOMRect): string | null {
        const file = Math.floor(((clientX - bounds.left) / bounds.width) * 8);
        const rank = Math.floor(((clientY - bounds.top) / bounds.height) * 8);
        if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
        const white = this.ground.state.orientation === 'white';
        return String.fromCharCode(97 + (white ? file : 7 - file)) + String(white ? 8 - rank : rank + 1);
    }

    private squareCentre(square: string, bounds: DOMRect): { x: number; y: number } {
        const white = this.ground.state.orientation === 'white';
        const file = square.charCodeAt(0) - 97;
        const rank = Number(square[1]) - 1;
        const col = white ? file : 7 - file;
        const row = white ? 7 - rank : rank;
        return { x: bounds.left + (col + 0.5) * this.size, y: bounds.top + (row + 0.5) * this.size };
    }

    private placeShadow(square: string | null, bounds: DOMRect): void {
        if (!this.shadow) return;
        if (!square) {
            this.shadow.classList.add('is-off');
            return;
        }
        this.shadow.classList.remove('is-off');
        const box = this.host.getBoundingClientRect();
        const centre = this.squareCentre(square, bounds);
        this.shadow.style.transform = `translate3d(${(centre.x - box.left - this.size / 2).toFixed(1)}px, ${(centre.y - box.top - this.size / 2).toFixed(1)}px, 0)`;
    }
}
