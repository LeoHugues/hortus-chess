import { describe, expect, it } from 'vitest';
import { cell, centreOf, squareAt } from '../../assets/chess/ui/squares.ts';

describe('squares', () => {
    it('places a square as white sees the board', () => {
        expect(cell('a1', 'white')).toEqual({ col: 0, row: 7 });
        expect(cell('h8', 'white')).toEqual({ col: 7, row: 0 });
        expect(centreOf('e4', 'white', 10)).toEqual({ x: 45, y: 45 });
    });

    it('turns it round for black', () => {
        expect(cell('a1', 'black')).toEqual({ col: 7, row: 0 });
        expect(centreOf('e4', 'black', 10)).toEqual({ x: 35, y: 35 });
    });

    it('finds the square back, and nothing off the board', () => {
        for (const orientation of ['white', 'black'] as const) {
            for (const square of ['a1', 'e4', 'h8', 'c7']) {
                const { col, row } = cell(square, orientation);
                expect(squareAt(col, row, orientation)).toBe(square);
            }
        }
        expect(squareAt(8, 0, 'white')).toBeNull();
        expect(squareAt(0, -1, 'black')).toBeNull();
    });
});
