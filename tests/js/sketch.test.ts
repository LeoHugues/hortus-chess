import { describe, expect, it } from 'vitest';
import type { InsightShape } from '../../assets/chess/domain/coach/Shapes.ts';
import { lessonDrawing, Sketch } from '../../assets/chess/domain/coach/Sketch.ts';
import type { Uci } from '../../assets/chess/domain/types.ts';

/** The guard of every drawing: what the board does not allow cannot be drawn. */
const drawing = (shapes: readonly InsightShape[]) =>
    shapes.map((s) => (s.kind === 'ring' ? `(${s.square})` : s.kind === 'line' ? `${s.from}—${s.to}` : `${s.order ?? ''}${s.from}→${s.to}`)).join(' ');
const sketch = (fen: string, draw: (on: Sketch) => void) => {
    const on = new Sketch(fen);
    draw(on);
    return drawing(on.done());
};
/** A rook and a king each, a knight on d5 for Black: White to move. */
const FEN = '4k3/8/8/3n4/8/8/8/R3K2R w KQ - 0 1';

describe('the arrows of a drawing', () => {
    const arrows = (fen: string, ...moves: Uci[]) => {
        const on = new Sketch(fen);
        return moves.map((uci) => on.arrow(uci, 'idea'));
    };

    it('are moves that can be played, one after the other', () => {
        expect(arrows(FEN, 'a1a5', 'd5b4', 'a5a8')).toEqual([true, true, true]);
        expect(arrows(FEN, 'a1b2')).toEqual([false]);
        // Nothing stands there.
        expect(arrows(FEN, 'c4c5')).toEqual([false]);
        // Once the rook has gone, it is no longer on a1.
        expect(arrows(FEN, 'a1a5', 'd5b4', 'a1a2')).toEqual([true, true, false]);
    });

    it('show a threat too, a move played as if the turn were passed', () => {
        expect(arrows(FEN, 'd5b4')).toEqual([true]);
        expect(arrows(FEN, 'd5b4', 'b4c2')).toEqual([true, true]);
        // Not out of check: the turn cannot be passed, a king would be left to take.
        expect(arrows('4k3/8/8/3n4/8/8/4R3/4K3 b - - 0 1', 'e1d1')).toEqual([false]);
    });

    it('start from a piece one can see: not from the rook that castling has moved', () => {
        expect(arrows(FEN, 'e1g1', 'e8e7', 'f1f7')).toEqual([true, true, false]);
        expect(arrows(FEN, 'e1g1', 'e8e7', 'g1h1')).toEqual([true, true, true]);
    });

    it('never go back over one another', () => {
        expect(arrows(FEN, 'a1a5', 'e8e7', 'a5a1')).toEqual([true, true, false]);
    });

    it('are numbered as soon as there are two of them, three at the most', () => {
        expect(sketch(FEN, (on) => on.arrow('a1a5', 'best'))).toBe('a1→a5');
        expect(sketch(FEN, (on) => ['a1a5', 'd5b4', 'a5a8', 'b4c2'].forEach((uci) => on.arrow(uci, 'best')))).toBe('1a1→a5 2d5→b4 3a5→a8');
    });

    it('carry the move as Michel writes it', () => {
        const on = new Sketch('4k3/8/8/3n4/8/2N5/8/4K3 w - - 0 1');
        on.arrow('c3d5', 'best');
        expect(on.done()).toEqual([{ kind: 'arrow', from: 'c3', to: 'd5', tone: 'best', san: 'Cxd5' }]);
    });
});

describe('the lines and the rings', () => {
    it('start from a piece and go where it goes, through what is in between', () => {
        expect(sketch(FEN, (on) => on.line('a1', 'h1', 'idea'))).toBe('a1—h1');
        expect(sketch(FEN, (on) => on.line('d5', 'c3', 'idea'))).toBe('d5—c3');
        for (const [from, to] of [['a1', 'b2'], ['d5', 'd1'], ['c4', 'c8'], ['e1', 'e3']] as const) expect(sketch(FEN, (on) => on.line(from, to, 'idea'))).toBe('');
    });

    it('follow a pawn: what it attacks, or its way to the last rank', () => {
        const pawns = '4k3/8/8/8/3p4/8/P7/4K3 w - - 0 1';
        for (const [from, to] of [['a2', 'b3'], ['a2', 'a8'], ['d4', 'e3'], ['d4', 'd1']] as const) expect(sketch(pawns, (on) => on.line(from, to, 'idea'))).toBe(`${from}—${to}`);
        for (const [from, to] of [['a2', 'a1'], ['a2', 'c4'], ['d4', 'e5']] as const) expect(sketch(pawns, (on) => on.line(from, to, 'idea'))).toBe('');
    });

    it('start from where the arrow puts the piece', () => {
        expect(sketch(FEN, (on) => { on.arrow('a1a5', 'best'); on.line('a5', 'd5', 'idea'); on.line('a1', 'a8', 'idea'); })).toBe('a1→a5 a5—d5');
    });

    it('go round a piece, or a square asked for by name', () => {
        expect(sketch(FEN, (on) => { on.ring('d5', 'threat'); on.ring('c4', 'threat'); on.ring(undefined, 'threat'); })).toBe('(d5)');
        expect(sketch(FEN, (on) => on.spot('c4', 'idea'))).toBe('(c4)');
    });

    it('do not go round a piece that leaves for another to come in its place', () => {
        const chased = (last: Uci) => sketch(FEN, (on) => { on.arrow('a1a5', 'best'); on.arrow('d5b4', 'reply'); on.arrow(last, 'idea'); on.ring('d5', 'idea'); });
        // The rook lands where the knight was: which of the two would be meant?
        expect(chased('a5d5')).toBe('1a1→a5 2d5→b4 3a5→d5');
        expect(chased('a5a8')).toBe('1a1→a5 2d5→b4 3a5→a8 (d5)');
    });

    it('are drawn once, and a few at the most', () => {
        expect(sketch(FEN, (on) => { on.ring('d5', 'idea'); on.ring('d5', 'threat'); })).toBe('(d5)');
        expect(sketch(FEN, (on) => (['a1', 'e1', 'h1', 'd5'] as const).forEach((square) => on.ring(square, 'idea')))).toBe('(a1) (e1) (h1)');
        expect(sketch(FEN, (on) => (['b4', 'c3', 'f6'] as const).forEach((square) => on.line('d5', square, 'idea')))).toBe('d5—b4 d5—c3');
    });
});

describe('the drawing of a lesson', () => {
    const PIN = '4k3/8/2n5/1B6/8/8/8/4K3 w - - 0 1';

    it('shows what its lines reach, or the squares it names', () => {
        expect(drawing(lessonDrawing(PIN, ['b5e8']))).toBe('b5—e8 (e8)');
        expect(drawing(lessonDrawing(PIN, ['b5e8'], ['c6']))).toBe('b5—e8 (c6)');
        expect(drawing(lessonDrawing(PIN, [], ['d4', 'e4']))).toBe('(d4) (e4)');
        expect(lessonDrawing(PIN)).toEqual([]);
    });
});
