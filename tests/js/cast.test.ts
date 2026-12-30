import { describe, expect, it } from 'vitest';
import { castOf, falling } from '../../assets/chess/domain/coach/Cast.ts';
import { TacticalLine } from '../../assets/chess/domain/coach/Line.ts';
import type { Theme } from '../../assets/chess/domain/coach/Tagger.ts';

/** The pieces of a tactic, and when they are in place: « 1 » with the first move of the side that plays it, after the opponent's. */
const line = (fen: string, moves: string) => TacticalLine.play(fen, moves.split(' '))!;
const cast = (fen: string, moves: string, theme: Theme) => {
    const found = castOf(line(fen, moves), theme);
    return found && `${found.at} : ${found.actors.map(({ role, square }) => role + square).join(' ')}`;
};

describe('the pieces of a tactic', () => {
    it('are the one that plays it, then its targets', () => {
        expect(cast('r3k3/7p/8/3N4/8/8/8/4K3 b - - 0 1', 'h7h6 d5c7 e8d7 c7a8', 'fork')).toBe('1 : nc7 ke8 ra8');
        expect(cast('4k3/7p/2n5/8/2B5/8/8/4K3 b - - 0 1', 'h7h6 c4b5 h6h5 b5c6', 'pin')).toBe('1 : bb5 nc6 ke8');
        expect(cast('4q3/7p/8/4k3/8/8/R7/6K1 b - - 0 1', 'h7h6 a2e2 e5d6 e2e8', 'skewer')).toBe('1 : re2 ke5 qe8');
        // The knight steps aside, the rook behind it takes.
        expect(cast('3r2k1/7p/8/3N4/8/8/8/3R2K1 b - - 0 1', 'h7h6 d5f6 g8g7 d1d8', 'discoveredAttack')).toBe('1 : rd1 rd8 nf6');
        expect(cast('4k3/7p/8/8/4N3/8/4R3/6K1 b - - 0 1', 'h7h6 e4f6 e8f7 e2e7', 'doubleCheck')).toBe('1 : nf6 re2 ke8');
    });

    it('are the defender taken and what it guarded', () => {
        expect(cast('6k1/5ppp/5n2/3b2B1/8/2N5/5PPP/6K1 b - - 0 1', 'h7h6 g5f6 g7f6 c3d5', 'capturingDefender')).toBe('1 : nf6 bd5');
        // It has moved meanwhile: nothing was left without its guard.
        expect(cast('6k1/5ppp/5n2/3b2B1/8/2N5/5PPP/6K1 b - - 0 1', 'h7h6 g5f6 d5e6 f6h4', 'capturingDefender')).toBeNull();
    });

    it('are told when they are in place, and not from too far', () => {
        const fen = 'r3k3/7p/8/3N4/8/8/7P/4K3 b - - 0 1';
        expect(cast(fen, 'h7h6 h2h3 h6h5 d5c7 e8d7 c7a8', 'fork')).toBe('3 : nc7 ke8 ra8');
        expect(cast(fen, 'h7h6 h2h3 h6h5 h3h4 e8f7 e1e2 f7e8 d5c7 e8d7 c7a8', 'fork')).toBeNull();
        // The pin was there already: it is told as soon as the first move.
        expect(cast('4k3/7p/2n5/1B6/8/8/7P/4K3 b - - 0 1', 'h7h6 h2h3 h6h5 b5c6', 'pin')).toBe('1 : bb5 nc6 ke8');
        // The pawn as the board shows it, not on the eve of its promotion.
        expect(cast('7k/7p/8/P7/8/8/8/4K3 b - - 0 1', 'h7h6 a5a6 h6h5 a6a7 h5h4 a7a8q', 'promotion')).toBe('1 : pa6');
    });

    it('are not looked for when a theme is about moves', () => {
        expect(cast('4k3/7p/8/8/8/8/8/R3K3 b - - 0 1', 'h7h6 a1a8 e8d7 a8a7', 'sacrifice')).toBeNull();
    });
});

describe('the piece that falls', () => {
    const falls = (fen: string, moves: string) => falling(line(fen, moves))?.square ?? null;

    it('is under attack, and taken whatever the answer', () => {
        // The bishop goes to e4 and attacks the knight in its corner.
        expect(falls('n6k/7p/8/8/8/8/8/1B2K3 b - - 0 1', 'h7h6 b1e4 h6h5 e4a8')).toBe('a8');
        // It runs, and is caught all the same: it is told from where it stood.
        expect(falls('n6k/7p/8/P7/8/8/8/1B2K3 b - - 0 1', 'h7h6 b1e4 a8b6 a5b6')).toBe('a8');
        // Not attacked before the answer: it fell because of it.
        expect(falls('4k3/7p/2n5/8/8/8/8/R3K3 b - - 0 1', 'h7h6 e1e2 c6a5 a1a5')).toBeNull();
        // A pawn is not worth the words.
        expect(falls('4k3/p6p/8/8/8/8/8/R3K3 b - - 0 1', 'h7h6 e1e2 h6h5 a1a7')).toBeNull();
    });
});
