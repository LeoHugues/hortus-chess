import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { explainMistake, explainMove } from '../../assets/chess/domain/Insight.ts';

/** The position before the n-th move (from 1) of a line, and that move in UCI. */
function at(sans: string, ply: number): { fen: string; uci: string } {
    const chess = new Chess();
    const moves = sans.split(' ');
    for (let i = 0; i < ply - 1; i++) chess.move(moves[i]!);
    const fen = chess.fen();
    const move = chess.move(moves[ply - 1]!);
    return { fen, uci: move.lan };
}

// EddMun – Isa_Chayo, Chess.com 2026: the game the review was designed on.
const GAME = 'd4 Nc6 Bf4 e6 Nf3 Nf6 h3 Nh5 Bh2 g5 e3 Qf6 Bd3 Bb4+ c3 Ba5 Nbd2 a6 O-O Bb6 Ne5 Nxe5 Bxe5 Qe7';

describe('Insight', () => {
    it('shows the bishop aiming at the centre', () => {
        const { fen, uci } = at(GAME, 3);
        const insight = explainMove(fen, uci, { viewer: 'white' });
        expect(insight.motifs.map((m) => m.kind)).toContain('center');
        expect(insight.shapes).toContainEqual({ kind: 'arrow', from: 'f4', to: 'e5', tone: 'idea' });
    });

    it('shows the pawn opening the bishop’s diagonal', () => {
        const { fen, uci } = at(GAME, 4);
        const insight = explainMove(fen, uci, { viewer: 'white' });
        expect(insight.motifs.map((m) => m.kind)).toContain('opens');
        expect(insight.shapes).toContainEqual({ kind: 'arrow', from: 'f8', to: 'a3', tone: 'idea' });
        expect(insight.phrases.join(' ')).toContain('diagonale');
    });

    it('shows the knight protecting d4 and aiming at e5', () => {
        const { fen, uci } = at(GAME, 5);
        const insight = explainMove(fen, uci, { viewer: 'white' });
        expect(insight.shapes).toContainEqual({ kind: 'arrow', from: 'f3', to: 'd4', tone: 'idea' });
        expect(insight.shapes).toContainEqual({ kind: 'arrow', from: 'f3', to: 'e5', tone: 'idea' });
        expect(insight.phrases[0]).toContain('ton pion d4');
    });

    it('shows the knight attacking the bishop in red', () => {
        const { fen, uci } = at('d4 Nc6 Bf4 e6 Nf3 Nf6 h3 Nh5', 8);
        const insight = explainMove(fen, uci, { viewer: 'white' });
        expect(insight.motifs[0]!.kind).toBe('threat');
        expect(insight.shapes).toContainEqual({ kind: 'arrow', from: 'h5', to: 'f4', tone: 'threat' });
        expect(insight.shapes).toContainEqual({ kind: 'square', square: 'f4', tone: 'threat' });
        expect(insight.phrases[0]).toContain('Son cavalier h5');
    });

    it('shows the skewer through the queen to the rook', () => {
        const { fen, uci } = at(GAME, 23);
        const insight = explainMove(fen, uci, { viewer: 'white' });
        expect(insight.motifs[0]!.kind).toBe('skewer');
        expect(insight.shapes).toContainEqual({ kind: 'arrow', from: 'e5', to: 'h8', tone: 'threat' });
        expect(insight.shapes).toContainEqual({ kind: 'square', square: 'f6', tone: 'threat' });
        expect(insight.shapes).toContainEqual({ kind: 'square', square: 'h8', tone: 'threat' });
    });

    it('explains a mistake by its punishment and the move to play', () => {
        const { fen, uci } = at(GAME, 12); // 6… Df6
        const insight = explainMistake(fen, uci, 'h7h6', 'g2g4', { viewer: 'white' });
        expect(insight.shapes).toContainEqual({ kind: 'arrow', from: 'g2', to: 'g4', tone: 'reply', dashed: true });
        expect(insight.shapes).toContainEqual({ kind: 'square', square: 'h5', tone: 'threat' });
        expect(insight.shapes).toContainEqual({ kind: 'arrow', from: 'h7', to: 'h6', tone: 'best' });
        expect(insight.phrases[0]).toContain('g4');
    });

    it('sees a fork', () => {
        const { fen, uci } = at('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', 9);
        const insight = explainMove(fen, uci, { viewer: 'white' });
        expect(insight.motifs.map((m) => m.kind)).toContain('fork');
    });
});
