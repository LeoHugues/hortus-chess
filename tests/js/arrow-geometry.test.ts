import { describe, expect, it } from 'vitest';
import { type ArrowOutline, arrowOutline, centre, freeCorner, type Point, SQUARE } from '../../assets/chess/ui/arrowGeometry.ts';

/** The board is 800 units wide: a square is 100, its piece about 74. */
const SIZE = { shaft: 15, headLength: 34, headWidth: 40 };
const outline = (from: string, to: string, busy = true, orientation: 'white' | 'black' = 'white') => arrowOutline(from, to, orientation, busy, SIZE);
const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const tip = ({ head }: ArrowOutline) => head[0];
const start = ({ shaft }: ArrowOutline) => shaft[0]!;

describe('the outline of an arrow', () => {
    it('starts at the edge of the piece and stops before the one it reaches', () => {
        const arrow = outline('d1', 'd5');
        expect(start(arrow)).toEqual([350, 750 - 37]);
        expect(tip(arrow)).toEqual([350, 350 + 37]);
        // An empty square: nearly to its centre.
        expect(tip(outline('d1', 'd5', false))).toEqual([350, 350 + 8]);
    });

    it('stays long enough to be seen between two pieces side by side', () => {
        for (const [from, to] of [['e4', 'e5'], ['e4', 'd4'], ['e4', 'f5'], ['h8', 'g7']] as const) {
            const arrow = outline(from, to);
            expect(distance(start(arrow), tip(arrow)), `${from}-${to}`).toBeGreaterThanOrEqual(50 - 1e-6);
            // The head does not take it all.
            expect(distance(tip(arrow), arrow.shaft.at(-1)!), `${from}-${to}`).toBeLessThan(distance(start(arrow), tip(arrow)));
        }
    });

    it('turns once for a knight, the long leg first', () => {
        const corner = (from: string, to: string) => outline(from, to).shaft[1];
        // g1-f3: up to the third rank, then left.
        expect(corner('g1', 'f3')).toEqual([650, 550]);
        // b1-d2: along the rank, then up.
        expect(corner('b1', 'd2')).toEqual([350, 750]);
        // It arrives from the side of its last leg.
        expect(tip(outline('g1', 'f3'))).toEqual([550 + 37, 550]);
        expect(outline('d1', 'd5').shaft).toHaveLength(2);
    });

    it('is the same seen from the other side', () => {
        for (const [from, to] of [['e2', 'e4'], ['g1', 'f3'], ['a1', 'h8']] as const) {
            const [white, black] = [outline(from, to), outline(from, to, true, 'black')];
            expect(tip(black)[0]).toBeCloseTo(8 * SQUARE - tip(white)[0]);
            expect(tip(black)[1]).toBeCloseTo(8 * SQUARE - tip(white)[1]);
            expect(black.length).toBeCloseTo(white.length);
        }
    });

    it('has the length of its shaft, that draws itself', () => {
        const { shaft, length } = outline('g1', 'f3');
        expect(length).toBeCloseTo(distance(shaft[0]!, shaft[1]!) + distance(shaft[1]!, shaft[2]!));
    });
});

describe('the corner of a badge', () => {
    const corner = (strokes: Array<[string, string]>, orientation: 'white' | 'black' = 'white') => {
        const { left, low } = freeCorner('e5', strokes.map(([from, to]) => ({ from, to })), orientation);
        return `${low ? 'bas' : 'haut'} ${left ? 'gauche' : 'droite'}`;
    };

    it('is the top right one, unless a stroke goes through it', () => {
        expect(corner([])).toBe('haut droite');
        expect(corner([['e5', 'e8'], ['e5', 'h5']])).toBe('haut droite');
        expect(corner([['e5', 'h8']])).toBe('haut gauche');
        expect(corner([['e5', 'h8'], ['b8', 'e5']])).toBe('bas droite');
        expect(corner([['a1', 'h8'], ['b8', 'h2']])).toBe('haut droite');
    });

    it('sees the strokes that go by, and a knight’s turn', () => {
        // A neighbour's: from e6 to f5, across the corner.
        expect(corner([['e6', 'f5']])).toBe('haut gauche');
        expect(corner([['e5', 'h8']], 'black')).toBe('haut droite');
        expect(corner([['e5', 'b2']], 'black')).toBe('haut gauche');
    });

    it('lies in its own square', () => {
        const [x, y] = centre('e5', 'white');
        expect([x, y]).toEqual([450, 350]);
    });
});
