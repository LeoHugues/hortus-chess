import { describe, expect, it } from 'vitest';
import { Position } from '../../assets/chess/domain/board/Position.ts';
import { playAll } from '../../assets/chess/domain/coach/Scene.ts';
import { evenOut, givenBack, net, tollBetween } from '../../assets/chess/domain/coach/Toll.ts';
import { givenText, lossText, winText } from '../../assets/chess/domain/coach/Voice.ts';

/** What is won or lost, counted on the board and told in pieces. */
const reader = { viewer: 'white', level: 'debutant' } as const;

describe('the pieces that change hands', () => {
    it('cancels out what is worth the same, a knight for a bishop too', () => {
        expect(evenOut(['q', 'n'], ['n'])).toEqual({ lost: ['q'], won: [] });
        expect(evenOut(['b'], ['n'])).toEqual({ lost: [], won: [] });
        expect(evenOut(['q'], ['r', 'p'])).toEqual({ lost: ['q'], won: ['r', 'p'] });
    });

    it('keeps the piece the words are about', () => {
        // A bishop and a knight for a knight: of the two, it is the bishop that has just been told.
        expect(evenOut(['n', 'b'], ['n'], 'b')).toEqual({ lost: ['b'], won: [] });
        expect(evenOut(['n', 'b'], ['n'], 'n')).toEqual({ lost: ['n'], won: [] });
    });

    it('counts everything taken between two positions, not one square only', () => {
        const before = Position.fromFen('4k3/8/3n4/8/8/8/3Q4/4K3 w - - 0 1');
        expect(tollBetween(before, Position.fromFen('4k3/8/3Q4/8/8/8/8/4K3 b - - 0 1'), 'b')).toEqual({ lost: ['n'], won: [] });
        expect(tollBetween(before, Position.fromFen('8/3k4/8/8/8/8/8/4K3 w - - 0 2'), 'w')).toEqual({ lost: ['q'], won: ['n'] });
    });

    it('does not count in pieces once a pawn has become something else', () => {
        expect(tollBetween(Position.fromFen('8/P3k3/8/8/8/8/8/4K3 w - - 0 1'), Position.fromFen('Q7/4k3/8/8/8/8/8/4K3 b - - 0 1'), 'b')).toBeNull();
    });
});

describe('a gain in words', () => {
    it('names the pieces, the most valuable first', () => {
        expect(winText({ lost: ['n'], won: ['q'] }, 6)).toBe('la dame contre un cavalier');
        expect(lossText({ lost: ['q'], won: ['n'] }, 6, 'w', reader)).toBe('ta dame contre un cavalier');
        expect(lossText({ lost: ['q'], won: ['n'] }, 6, 'b', reader)).toBe('sa dame contre un cavalier');
        expect(givenText(['n', 'b'], 'w', reader)).toBe('deux pièces');
    });

    it('goes by the value when there is too much to count, or no piece to name', () => {
        expect(winText({ lost: ['r', 'b'], won: ['q', 'n', 'p'] }, 5)).toBe('une tour');
        expect(winText(null, 9)).toBe('énormément de matériel');
    });
});

describe('what is given back', () => {
    // White has a bishop b3 and a knight a1, Black a rook a8 and a knight d5: each can take a knight.
    const start = 'r3k3/8/8/3n4/8/1B6/8/N3K3 w - - 0 1';
    const back = (fen: string, ...line: string[]) => givenBack(fen, playAll(fen, line), 0)?.san ?? null;

    it('is the capture that evens things out with the next move, elsewhere', () => {
        expect(back(start, 'b3d5', 'a8a1', 'e1e2')).toBe('Rxa1+');
        // He plays something else: the knight is won.
        expect(back(start, 'b3d5', 'e8e7')).toBeNull();
    });

    it('is not a capture on the same square, nor one that the line takes back', () => {
        expect(back('4k3/8/4p3/3n4/8/1B6/8/4K3 w - - 0 1', 'b3d5', 'e6d5')).toBeNull();
        expect(back(start, 'b3d5', 'a8a1', 'e1e2', 'a1a5', 'e2e3', 'a5d5')).toBe('Rxa1+');
        expect(back(start, 'b3d5', 'a8a1', 'e1f2', 'a1a2', 'd5a2')).toBeNull();
    });

    it('is counted in pawns, a knight for a bishop being even', () => {
        expect(net({ lost: ['q'], won: ['r'] })).toBeGreaterThan(4);
        expect(net({ lost: ['b'], won: ['n'] })).toBe(0);
        expect(net({ lost: [], won: ['p'] })).toBe(-1);
    });
});
