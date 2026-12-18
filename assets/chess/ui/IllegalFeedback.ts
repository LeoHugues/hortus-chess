import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import { illegalMessage, whyIllegal, type IllegalReason } from '../domain/IllegalMove.ts';
import type { Square } from '../domain/types.ts';
import { boardPill } from './BoardPill.ts';
import { feedback } from './page.ts';

/**
 * A move the hand tries and the rules refuse: Chessground only puts the piece back. Here the board says why, as
 * other boards do (a dull « non » and the king's square flashing red on chess.com): a short sound and a thud
 * always; and when the king is the reason (a pinned piece, a check not parried, a square attacked, castling) its
 * square flashes red, the pieces that forbid the move are ringed, and a few words say it over the board.
 *
 * Seen from the hand: a second tap on a square the piece cannot reach, or a piece carried and dropped there.
 * Tapping another of one's own pieces is choosing it, not a move (castling onto the rook is not read there).
 */
const FLASH_MS = 1000;

export class IllegalFeedback {
    private shown: HTMLElement[] = [];
    private carried: Key | null = null;

    constructor(private readonly host: HTMLElement, private readonly ground: Api, private readonly fen: () => string) {
        host.addEventListener('pointerdown', this.onDown, { capture: true, passive: true });
    }

    destroy(): void {
        this.host.removeEventListener('pointerdown', this.onDown, { capture: true });
        window.removeEventListener('pointerup', this.onUp);
        this.clear();
    }

    private onDown = (event: PointerEvent): void => {
        if (event.button !== 0) return;
        // Before Chessground sees the press: the piece chosen by a first tap, the square of the second.
        const selected = this.ground.state.selected;
        const square = this.squareAt(event);
        if (selected && square && square !== selected) this.tried(selected, square);
        // A piece taken in hand: where it is dropped.
        requestAnimationFrame(() => {
            const current = this.ground.state.draggable.current;
            if (!current || current.orig === 'a0') return;
            this.carried = current.orig;
            window.addEventListener('pointerup', this.onUp, { once: true });
        });
    };

    private onUp = (event: PointerEvent): void => {
        const orig = this.carried;
        this.carried = null;
        const square = this.squareAt(event);
        if (orig && square && square !== orig) this.tried(orig, square);
    };

    private squareAt(event: PointerEvent): Key | undefined {
        return this.ground.getKeyAtDomPos([event.clientX, event.clientY]);
    }

    /** A move from [orig] to [dest], if the rules refuse it and it is the hand's to play. */
    private tried(orig: Key, dest: Key): void {
        const { movable, turnColor, pieces } = this.ground.state;
        if (movable.color !== turnColor || !movable.dests?.size) return;
        if (pieces.get(orig)?.color !== turnColor || pieces.get(dest)?.color === turnColor) return;
        if (movable.dests.get(orig)?.includes(dest)) return;
        const reason = whyIllegal(this.fen(), orig, dest);
        if (reason) this.show(reason);
    }

    private show(reason: IllegalReason): void {
        this.clear();
        feedback().play('illegal');
        const message = illegalMessage(reason);
        if (!message || reason.kind === 'unreachable') return;
        const king = reason.king;
        const causes = reason.kind === 'castle' ? reason.squares : reason.kind === 'into-check' ? [reason.square, ...reason.attackers] : reason.attackers;
        const pill = boardPill(this.host.closest<HTMLElement>('.board-frame') ?? this.host, message, 'check', 2200);
        // Over the board, where it hides none of the squares shown: at the top, at the bottom, or in the middle.
        const rows = [king, ...causes].map((square) => this.row(square));
        const bands: Array<[string | null, number[]]> = [[null, [0]], ['is-low', [7]], ['is-mid', [3, 4]]];
        const hidden = (band: number[]) => rows.filter((row) => band.includes(row)).length;
        const [place] = bands.reduce((best, band) => (hidden(band[1]) < hidden(best[1]) ? band : best));
        if (place) pill.classList.add(place);
        this.flash(king, 'fx-forbid');
        causes.filter((square) => square !== king).forEach((square) => this.flash(square, 'fx-forbid is-cause'));
    }

    /** The row a square is drawn on, from the top of the board. */
    private row(square: Square): number {
        const rank = Number(square[1]) - 1;
        return this.ground.state.orientation === 'white' ? 7 - rank : rank;
    }

    private flash(square: Square, className: string): void {
        const size = this.ground.state.dom.bounds().width / 8;
        if (!size) return;
        const element = document.createElement('div');
        element.className = className;
        element.setAttribute('aria-hidden', 'true');
        const white = this.ground.state.orientation === 'white';
        const file = square.charCodeAt(0) - 97;
        const rank = Number(square[1]) - 1;
        element.style.width = element.style.height = `${size}px`;
        element.style.transform = `translate(${(white ? file : 7 - file) * size}px, ${(white ? 7 - rank : rank) * size}px)`;
        // Chessground only looks at its own nodes (PIECE, SQUARE) in there.
        this.ground.state.dom.elements.board.append(element);
        this.shown.push(element);
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const animation = element.animate(
            still ? [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0.25, offset: 0.36 }, { opacity: 1, offset: 0.56 }, { opacity: 1, offset: 0.78 }, { opacity: 0 }],
            { duration: FLASH_MS, easing: 'ease-in-out', fill: 'forwards' },
        );
        animation.onfinish = () => {
            element.remove();
            this.shown = this.shown.filter((other) => other !== element);
        };
    }

    private clear(): void {
        this.shown.forEach((element) => element.remove());
        this.shown = [];
    }
}
