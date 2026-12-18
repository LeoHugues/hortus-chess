import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import type { Move } from 'chess.js';
import type { Color, Square } from '../domain/types.ts';
import { contactAt, ShaderFx } from './ShaderFx.ts';
import { centreOf } from './squares.ts';

/**
 * What a move leaves on the board for a blink: drawn by the graphics card when it can (ShaderFx: a wake of light
 * and smoke, the piece taken turned to dust), otherwise as follows.
 *
 * Behind the piece, its own silhouette a few times over, each a little
 * later and fainter than the one before: a wake in the piece's shape, which keeps up with it and melts away. The
 * piece taken, when the other reaches it: it jumps, turns and fades, a ring goes out from the square, a few chips
 * fly off. Drawn in Chessground's own board by the compositor alone (transform, opacity), and short: the next move
 * never waits for them. Nothing when the player turned the animations off, or when the phone asks for less motion.
 */
const ROLES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const;
/** Chessground's own animation of a move lasts this long (BoardView): the wake keeps up with the piece. */
export const MOVE_MS = 220;
/** Chessground's pace for a move: slow, fast, slow. */
const MOVE_EASING = 'cubic-bezier(.65, 0, .35, 1)';
/** The wake: so many silhouettes, each this much later than the one before, and a little softer: close enough to read as one smear. */
const ECHOES = 8;
const ECHO_LAG_MS = 15;
const ECHO_BLUR_PX = 0.32;
/** A capture: the piece taken, the ring, the chips. */
const TAKEN_MS = 420;
const RING_MS = 520;
const FLASH_MS = 220;
const CHIP_MS = 560;
const CHIPS = 8;

/** The classic effects (drawn here), or the gold dust (ShaderFx, by the graphics card): Settings::EFFECTS. */
export type EffectStyle = 'classique' | 'poussiere';

export interface MoveEffect {
    from: Square;
    to: Square;
    color: Color;
    /** The piece that moves (a pawn that promotes is still a pawn on its way). */
    role: string;
    /** The piece taken, where it stood (elsewhere than `to` en passant). */
    taken: { square: Square; role: string; color: Color } | null;
}

/** What a chess.js move shows. */
export function effectOf(move: Move): MoveEffect {
    const color = move.color === 'w' ? 'white' : 'black';
    const square = move.flags.includes('e') ? `${move.to[0]}${move.from[1]}` : move.to;
    return { from: move.from, to: move.to, color, role: ROLES[move.piece], taken: move.captured ? { square, role: ROLES[move.captured], color: color === 'white' ? 'black' : 'white' } : null };
}

/** What a move shows on a board known only by its pieces (the TV). */
export function effectOn(ground: Api, from: Square, to: Square): MoveEffect | null {
    const piece = ground.state.pieces.get(from as Key);
    const taken = ground.state.pieces.get(to as Key);
    if (!piece || taken?.color === piece.color) return null; // castling is written « king takes rook » there
    return { from, to, color: piece.color, role: piece.role, taken: taken ? { square: to, role: taken.role, color: taken.color } : null };
}

export class MoveEffects {
    private shown: HTMLElement[] = [];
    /** Made at the first move (a WebGL context costs), null when the phone cannot. */
    private shaders: ShaderFx | null | undefined;

    constructor(
        private readonly ground: Api,
        private readonly style: EffectStyle = 'classique',
    ) {}

    /** @param byHand the piece was carried there: no wake, it was seen all the way, and the capture is at once */
    show({ from, to, color, role, taken }: MoveEffect, byHand = false): void {
        this.clearDom();
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const size = this.ground.state.dom.bounds().width / 8;
        if (!size) return;
        // The blow: when the piece that moves reaches the one it takes (at once when it was carried there).
        const start = this.point(from, size);
        const hit = taken ? this.point(taken.square, size) : start;
        const impact = byHand || !taken ? 0 : contactAt(Math.hypot(hit.x - start.x, hit.y - start.y) / size, MOVE_MS);
        const fx = this.gl();
        if (fx) {
            // The moves before go on to their end: in a fast game, one wake follows the other.
            if (!byHand) fx.addWake(this.point(from, size), this.point(to, size), size, MOVE_MS);
            if (taken) {
                // Chessground fades the piece taken under the one that takes it: the dust comes out of it.
                if (!fx.addDust(hit, start, taken.role, taken.color, size, impact)) this.take(this.centre(taken.square, size), taken.role, taken.color, size, impact);
            }
            return;
        }
        if (!byHand) this.wake(this.centre(from, size), this.centre(to, size), role, color, size);
        if (taken) this.take(this.centre(taken.square, size), taken.role, taken.color, size, impact);
    }

    /** Everything off the board at once (the position jumped, or the board goes). */
    clear(): void {
        this.clearDom();
        this.shaders?.clear();
    }

    /** The board goes: nothing left running, the WebGL context given back. */
    destroy(): void {
        this.clearDom();
        this.shaders?.destroy();
        this.shaders = null;
    }

    private clearDom(): void {
        this.shown.forEach((element) => element.remove());
        this.shown = [];
        this.ground.state.dom.elements.wrap.classList.remove('is-taking');
    }

    private gl(): ShaderFx | null {
        if (this.style !== 'poussiere') return null;
        if (this.shaders === undefined) this.shaders = ShaderFx.create(this.ground);
        return this.shaders?.alive ? this.shaders : null;
    }

    private point(square: Square, size: number): { x: number; y: number } {
        return centreOf(square, this.ground.state.orientation, size);
    }

    /** The piece's silhouette a few times over, each later and fainter, on the piece's own path and pace. */
    private wake(a: [number, number], b: [number, number], role: string, color: Color, size: number): void {
        const at = ([x, y]: [number, number], scale: number): string => `translate3d(${x - size / 2}px, ${y - size / 2}px, 0) scale(${scale})`;
        for (let i = 1; i <= ECHOES; i++) {
            const element = this.add(`fx-echo piece-img ${role} ${color}`);
            element.style.width = element.style.height = `${size}px`;
            // Softer as they trail (a blur the compositor applies to the layer: drawn once, not at each frame).
            element.style.filter = `blur(${(i * ECHO_BLUR_PX).toFixed(2)}px)`;
            const shrink = 1 - i * 0.03;
            const glow = 0.4 * (1 - (i - 1) / ECHOES) ** 1.3;
            const delay = i * ECHO_LAG_MS;
            element.animate([{ transform: at(a, 1) }, { transform: at(b, shrink) }], { duration: MOVE_MS, delay, easing: MOVE_EASING, fill: 'both' });
            // Seen only on the way: born as the piece leaves, melting as it lands under it.
            this.leave(element, element.animate([{ opacity: 0 }, { opacity: glow, offset: 0.14 }, { opacity: glow * 0.8, offset: 0.55 }, { opacity: 0 }], { duration: MOVE_MS + ECHO_LAG_MS * 2, delay, easing: 'linear', fill: 'both' }));
        }
    }

    /** The piece taken jumps, turns and fades; a ring goes out from its square and chips fly off. */
    private take(centre: [number, number], role: string, color: Color, size: number, impact: number): void {
        const element = this.add(`fx-taken piece-img ${role} ${color}`);
        const place = `translate3d(${centre[0] - size / 2}px, ${centre[1] - size / 2}px, 0)`;
        element.style.width = element.style.height = `${size}px`;
        // Chessground fades the piece taken as well, in place: ours is the one seen, still until it is hit.
        const { wrap } = this.ground.state.dom.elements;
        wrap.classList.add('is-taking');
        const turn = (centre[0] / size) % 2 < 1 ? -1 : 1;
        const hit = impact / (impact + TAKEN_MS);
        // Knocked out of its square, to one side, over the piece that takes it; then it falls away.
        const out = (x: number, y: number): string => `translate3d(${centre[0] - size / 2 + x * size}px, ${centre[1] - size / 2 + y * size}px, 0)`;
        const animation = element.animate([
            { transform: `${place} scale(1)`, opacity: 1, zIndex: 7 },
            { transform: `${place} scale(1)`, opacity: 1, zIndex: 7, offset: hit, easing: 'cubic-bezier(.15, .8, .35, 1)' },
            { transform: `${out(turn * 0.26, -0.46)} rotate(${turn * 22}deg) scale(1.06)`, opacity: 1, zIndex: 9, offset: hit + (1 - hit) * 0.4, easing: 'cubic-bezier(.5, 0, .9, .5)' },
            { transform: `${out(turn * 0.46, -0.12)} rotate(${turn * 54}deg) scale(.6)`, opacity: 0, zIndex: 9 },
        ], { duration: impact + TAKEN_MS, fill: 'both' });
        this.leave(element, animation, () => wrap.classList.remove('is-taking'));

        // The ring, drawn at its widest and shrunk at first: always sharp, never a small ring blown up. It goes out
        // fast then slows down, and fades as it goes. Unseen (board.css) until the hit.
        const reach = size * 1.9;
        const ringAt = `translate3d(${centre[0] - reach / 2}px, ${centre[1] - reach / 2}px, 0)`;
        const ring = this.add('fx-ring');
        ring.style.width = ring.style.height = `${reach}px`;
        ring.animate([{ transform: `${ringAt} scale(.2)` }, { transform: `${ringAt} scale(1)` }], { duration: RING_MS, delay: impact, easing: 'cubic-bezier(.16, .84, .3, 1)', fill: 'forwards' });
        this.leave(ring, ring.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 0.75, offset: 0.4 }, { opacity: 0 }], { duration: RING_MS, delay: impact, easing: 'ease-out', fill: 'forwards' }));
        // A flash of light on the square, at the hit.
        const flash = this.add('fx-flash');
        flash.style.width = flash.style.height = `${size * 1.3}px`;
        const flashAt = `translate3d(${centre[0] - size * 0.65}px, ${centre[1] - size * 0.65}px, 0)`;
        this.leave(flash, flash.animate([
            { transform: `${flashAt} scale(.5)`, opacity: 0.95 },
            { transform: `${flashAt} scale(1.1)`, opacity: 0 },
        ], { duration: FLASH_MS, delay: impact, easing: 'cubic-bezier(.2, .7, .4, 1)', fill: 'forwards' }));

        for (let i = 0; i < CHIPS; i++) {
            // Unseen (board.css) until the hit.
            const chip = this.add(`fx-chip ${i % 2 ? color : 'spark'}`);
            chip.style.width = chip.style.height = `${size * 0.16}px`;
            chip.style.margin = `${-size * 0.08}px 0 0 ${-size * 0.08}px`;
            const angle = (i / CHIPS) * Math.PI * 2 + turn * 0.4;
            const reach = size * (0.72 + (i % 3) * 0.16);
            const [x, y] = [centre[0] + Math.cos(angle) * reach, centre[1] + Math.sin(angle) * reach];
            const from = `translate3d(${centre[0]}px, ${centre[1]}px, 0)`;
            this.leave(chip, chip.animate([
                { transform: `${from} rotate(0deg) scale(1.3)`, opacity: 1 },
                { opacity: 1, offset: 0.45 },
                { transform: `translate3d(${x}px, ${y + size * 0.14}px, 0) rotate(${turn * 200}deg) scale(.35)`, opacity: 0 },
            ], { duration: CHIP_MS - (i % 3) * 60, delay: impact, easing: 'cubic-bezier(.1, .8, .3, 1)', fill: 'forwards' }));
        }
    }

    private add(className: string): HTMLElement {
        const element = document.createElement('div');
        element.className = className;
        element.setAttribute('aria-hidden', 'true');
        // Chessground only looks at its own nodes (PIECE, SQUARE) in there.
        this.ground.state.dom.elements.board.append(element);
        this.shown.push(element);
        return element;
    }

    private leave(element: HTMLElement, animation: Animation, then?: () => void): void {
        animation.onfinish = () => {
            if (!this.shown.includes(element)) return; // a newer move took the place
            this.shown = this.shown.filter((other) => other !== element);
            element.remove();
            then?.();
        };
    }

    private centre(square: Square, size: number): [number, number] {
        const { x, y } = centreOf(square, this.ground.state.orientation, size);
        return [x, y];
    }
}
