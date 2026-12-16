import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import type { Move } from 'chess.js';
import type { Color, Square } from '../domain/types.ts';

/**
 * What a move leaves on the board for a blink: a faint streak of the piece's colour behind it, and the piece
 * taken, which grows a little as it fades. Drawn in Chessground's own board, under the moving piece, by the
 * compositor alone (transform, opacity) and for less than 250 ms: the next move never waits for them.
 * Nothing when the player turned the animations off, or when the phone asks for less motion.
 */
const ROLES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const;
/** Chessground's own animation of a move lasts this long (BoardView): the streak keeps up with the piece. */
export const MOVE_MS = 180;
const TRAIL_MS = 240;
const TAKEN_MS = 230;

export interface MoveEffect {
    from: Square;
    to: Square;
    color: Color;
    /** The piece taken, where it stood (elsewhere than `to` en passant). */
    taken: { square: Square; role: string; color: Color } | null;
}

/** What a chess.js move shows. */
export function effectOf(move: Move): MoveEffect {
    const color = move.color === 'w' ? 'white' : 'black';
    const square = move.flags.includes('e') ? `${move.to[0]}${move.from[1]}` : move.to;
    return { from: move.from, to: move.to, color, taken: move.captured ? { square, role: ROLES[move.captured], color: color === 'white' ? 'black' : 'white' } : null };
}

/** What a move shows on a board known only by its pieces (the TV). */
export function effectOn(ground: Api, from: Square, to: Square): MoveEffect | null {
    const piece = ground.state.pieces.get(from as Key);
    const taken = ground.state.pieces.get(to as Key);
    if (!piece || taken?.color === piece.color) return null; // castling is written « king takes rook » there
    return { from, to, color: piece.color, taken: taken ? { square: to, role: taken.role, color: taken.color } : null };
}

export class MoveEffects {
    private shown: HTMLElement[] = [];

    constructor(private readonly ground: Api) {}

    /** @param byHand the piece was carried there: no streak, it was seen all the way */
    show({ from, to, color, taken }: MoveEffect, byHand = false): void {
        this.clear();
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const size = this.ground.state.dom.bounds().width / 8;
        if (!size) return;
        if (!byHand) this.trail(this.centre(from, size), this.centre(to, size), color, size);
        if (taken) this.take(this.centre(taken.square, size), taken.role, taken.color, size, byHand);
    }

    clear(): void {
        this.shown.forEach((element) => element.remove());
        this.shown = [];
        this.ground.state.dom.elements.wrap.classList.remove('is-taking');
    }

    private trail(a: [number, number], b: [number, number], color: Color, size: number): void {
        const element = this.add(`fx-trail ${color}`);
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const place = `translate3d(${a[0]}px, ${a[1] - size / 4}px, 0) rotate(${Math.atan2(b[1] - a[1], b[0] - a[0])}rad)`;
        element.style.width = `${length}px`;
        element.style.height = `${size / 2}px`;
        // The same pace as the piece, Chessground's: slow, fast, slow.
        element.animate([{ transform: `${place} scaleX(0)` }, { transform: `${place} scaleX(1)` }], { duration: MOVE_MS, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'both' });
        this.leave(element, element.animate([{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: TRAIL_MS, fill: 'both' }));
    }

    private take(centre: [number, number], role: string, color: Color, size: number, under: boolean): void {
        // Under a piece already set down on the square; above, while the one that takes it is still coming.
        const element = this.add(`fx-taken piece-img ${role} ${color}${under ? ' is-under' : ''}`);
        const place = `translate3d(${centre[0] - size / 2}px, ${centre[1] - size / 2}px, 0)`;
        element.style.width = element.style.height = `${size}px`;
        // Chessground fades the piece taken as well, in place: ours is the one seen.
        const { wrap } = this.ground.state.dom.elements;
        wrap.classList.add('is-taking');
        const animation = element.animate([{ transform: `${place} scale(1)`, opacity: 0.95 }, { transform: `${place} scale(1.4)`, opacity: 0 }], { duration: TAKEN_MS, easing: 'cubic-bezier(.2, .6, .4, 1)', fill: 'both' });
        this.leave(element, animation, () => wrap.classList.remove('is-taking'));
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
        const white = this.ground.state.orientation === 'white';
        const file = square.charCodeAt(0) - 97;
        const rank = Number(square[1]) - 1;
        return [((white ? file : 7 - file) + 0.5) * size, ((white ? 7 - rank : rank) + 0.5) * size];
    }
}
