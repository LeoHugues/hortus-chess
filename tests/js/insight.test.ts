import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { InsightShape } from '../../assets/chess/domain/coach/Shapes.ts';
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

/** What is drawn, scene after scene, all on the board after the move. */
function drawn({ scenes }: ReturnType<typeof explainMove>): InsightShape[] {
    expect(new Set(scenes.map((scene) => scene.on))).toEqual(new Set(['after']));
    return scenes.flatMap((scene) => scene.shapes);
}

// EddMun – Isa_Chayo, Chess.com 2026: the game the review was designed on.
const GAME = 'd4 Nc6 Bf4 e6 Nf3 Nf6 h3 Nh5 Bh2 g5 e3 Qf6 Bd3 Bb4+ c3 Ba5 Nbd2 a6 O-O Bb6 Ne5 Nxe5 Bxe5 Qe7';

describe('Insight', () => {
    it('shows the bishop aiming at the centre', () => {
        const { fen, uci } = at(GAME, 3);
        const insight = explainMove(fen, uci, { viewer: 'white' });
        expect(insight.motifs.map((m) => m.kind)).toContain('center');
        expect(drawn(insight)).toContainEqual({ kind: 'line', from: 'f4', to: 'e5', tone: 'idea' });
    });

    it('shows the pawn opening the bishop’s diagonal', () => {
        const { fen, uci } = at(GAME, 4);
        const insight = explainMove(fen, uci, { viewer: 'white' });
        expect(insight.motifs.map((m) => m.kind)).toContain('opens');
        expect(drawn(insight)).toContainEqual({ kind: 'line', from: 'f8', to: 'a3', tone: 'threat' });
        expect(insight.phrases.join(' ')).toContain('diagonale');
    });

    it('shows the knight protecting d4 and aiming at e5', () => {
        const { fen, uci } = at(GAME, 5);
        const insight = explainMove(fen, uci, { viewer: 'white' });
        expect(drawn(insight)).toContainEqual({ kind: 'line', from: 'f3', to: 'd4', tone: 'idea' });
        // A knight holds a square from afar: the square ringed, no line across the board.
        expect(drawn(insight)).toContainEqual({ kind: 'ring', square: 'e5', tone: 'idea' });
        expect(insight.phrases[0]).toContain('ton pion d4');
    });

    it('shows the knight attacking the bishop in red', () => {
        const { fen, uci } = at('d4 Nc6 Bf4 e6 Nf3 Nf6 h3 Nh5', 8);
        const insight = explainMove(fen, uci, { viewer: 'white' });
        expect(insight.motifs[0]!.kind).toBe('threat');
        expect(drawn(insight)).toEqual([{ kind: 'line', from: 'h5', to: 'f4', tone: 'threat' }, { kind: 'ring', square: 'f4', tone: 'threat' }]);
        expect(insight.phrases[0]).toContain('Son cavalier h5');
    });

    it('shows the skewer through the queen to the rook', () => {
        const { fen, uci } = at(GAME, 23);
        const insight = explainMove(fen, uci, { viewer: 'white' });
        expect(insight.motifs[0]!.kind).toBe('skewer');
        // The reader's own skewer: blue, what the opponent does being red.
        expect(drawn(insight)).toContainEqual({ kind: 'line', from: 'e5', to: 'h8', tone: 'idea' });
        expect(drawn(insight)).toContainEqual({ kind: 'ring', square: 'f6', tone: 'idea' });
        expect(drawn(insight)).toContainEqual({ kind: 'ring', square: 'h8', tone: 'idea' });
    });

    it('explains a mistake by its punishment', () => {
        const { fen, uci } = at(GAME, 12); // 6… Df6
        const insight = explainMistake(fen, uci, 'g2g4', { viewer: 'black' });
        expect(drawn(insight)).toContainEqual({ kind: 'arrow', from: 'g2', to: 'g4', tone: 'threat', san: 'g4' });
        expect(drawn(insight)).toContainEqual({ kind: 'ring', square: 'h5', tone: 'threat' });
        expect(insight.phrases[0]).toContain('g4');
        // The same for the one who punishes it: the move to play.
        expect(drawn(explainMistake(fen, uci, 'g2g4', { viewer: 'white' }))[0]).toMatchObject({ kind: 'arrow', to: 'g4', tone: 'best' });
    });

    it('sees a fork', () => {
        const { fen, uci } = at('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', 9);
        const insight = explainMove(fen, uci, { viewer: 'white' });
        expect(insight.motifs.map((m) => m.kind)).toContain('fork');
    });
});
