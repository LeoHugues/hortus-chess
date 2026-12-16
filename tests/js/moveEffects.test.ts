import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { effectOf } from '../../assets/chess/ui/MoveEffects.ts';

const after = (moves: string[]) => {
    const chess = new Chess();
    moves.forEach((san) => chess.move(san));
    return effectOf(chess.history({ verbose: true }).at(-1)!);
};

describe('What a move leaves on the board', () => {
    it('is only the wake of the piece that moves, for a quiet move', () => {
        expect(after(['e4', 'e5'])).toEqual({ from: 'e7', to: 'e5', color: 'black', role: 'pawn', taken: null });
        expect(after(['Nf3']).role).toBe('knight');
    });

    it('is also the piece taken, where it stood', () => {
        expect(after(['e4', 'd5', 'exd5', 'Qxd5']).taken).toEqual({ square: 'd5', role: 'pawn', color: 'white' });
    });

    it('is the pawn beside, en passant', () => {
        expect(after(['e4', 'a6', 'e5', 'd5', 'exd6'])).toEqual({ from: 'e5', to: 'd6', color: 'white', role: 'pawn', taken: { square: 'd5', role: 'pawn', color: 'black' } });
    });
});
