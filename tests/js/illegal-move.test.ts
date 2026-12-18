import { describe, expect, it } from 'vitest';
import { illegalMessage, whyIllegal } from '../../assets/chess/domain/IllegalMove.ts';

describe('whyIllegal', () => {
    it('lets a legal move through', () => {
        expect(whyIllegal('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2', 'e4')).toBeNull();
    });

    it('says nothing more of a piece that cannot go there', () => {
        const reason = whyIllegal('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1', 'g3')!;
        expect(reason).toEqual({ kind: 'unreachable' });
        expect(illegalMessage(reason)).toBeNull();
    });

    it('finds the pinned piece, its king and the pinner', () => {
        // The knight on d2 stands between the king on e1 and the bishop on b4.
        expect(whyIllegal('4k3/8/8/8/1b6/8/3N4/4K3 w - - 0 1', 'd2', 'f3')).toEqual({ kind: 'pinned', king: 'e1', attackers: ['b4'] });
    });

    it('says the king is in check when the move does not parry it', () => {
        // The rook on e8 gives check: the knight going to a4 does not answer it.
        expect(whyIllegal('4r1k1/8/8/8/8/8/1N6/4K3 w - - 0 1', 'b2', 'a4')).toEqual({ kind: 'check', king: 'e1', attackers: ['e8'] });
    });

    it('speaks of the check first when the piece is pinned as well', () => {
        // In check by the knight on d3; the bishop on d2, pinned by the queen on a5, goes to e3 and parries nothing.
        expect(whyIllegal('4k3/8/8/q7/8/3n4/3B4/4K3 w - - 0 1', 'd2', 'e3')).toMatchObject({ kind: 'check', attackers: ['d3'] });
    });

    it('stops the king walking into check', () => {
        expect(whyIllegal('3r2k1/8/8/8/8/8/8/4K3 w - - 0 1', 'e1', 'd1')).toEqual({ kind: 'into-check', king: 'e1', square: 'd1', attackers: ['d8'] });
    });

    it('explains castling', () => {
        const blocked = 'r3k2r/8/8/8/8/8/8/R3KB1R w KQkq - 0 1';
        expect(whyIllegal(blocked, 'e1', 'g1')).toEqual({ kind: 'castle', why: 'blocked', king: 'e1', squares: ['f1'] });
        expect(whyIllegal('4k3/8/8/8/8/8/8/R3K2R w Q - 0 1', 'e1', 'g1')).toMatchObject({ why: 'rook-moved', squares: ['h1'] });
        expect(whyIllegal('4k3/8/8/8/8/8/8/R3K2R w - - 0 1', 'e1', 'c1')).toMatchObject({ why: 'lost' });
        expect(whyIllegal('4r1k1/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1', 'g1')).toMatchObject({ why: 'in-check', squares: ['e8'] });
        expect(whyIllegal('5rk1/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1', 'g1')).toMatchObject({ why: 'through', squares: ['f1', 'f8'] });
        expect(whyIllegal('6rk/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1', 'g1')).toMatchObject({ why: 'into', squares: ['g1', 'g8'] });
        // Onto its own rook, as some boards castle.
        expect(whyIllegal('5rk1/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1', 'h1')).toMatchObject({ kind: 'castle', why: 'through' });
    });

    it('puts every reason in a few words', () => {
        expect(illegalMessage({ kind: 'pinned', king: 'e1', attackers: ['b4'] })).toBe('Pièce clouée : elle protège ton roi');
        expect(illegalMessage({ kind: 'castle', why: 'blocked', king: 'e1', squares: ['f1'] })).toContain('chemin');
        expect(illegalMessage({ kind: 'castle', why: 'through', king: 'e1', squares: ['f1', 'f8'] })).toBe('Roque impossible : f1 est attaquée');
        expect(illegalMessage({ kind: 'into-check', king: 'e1', square: 'd1', attackers: ['d8'] })).toBe('Ton roi serait en échec en d1');
    });
});
