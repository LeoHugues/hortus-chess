import { describe, expect, it } from 'vitest';
import { demonstrate, type Question } from '../../assets/chess/domain/coach/Demonstration.ts';
import { contextAt } from '../../assets/chess/domain/coach/Commentary.ts';
import { serviceOf } from '../../assets/chess/domain/coach/Glance.ts';
import type { Level } from '../../assets/chess/domain/coach/Pedagogy.ts';
import { type Context, type PlyInput, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { play } from '../../assets/chess/domain/coach/Scene.ts';
import { answersOf, written } from './answers.ts';
import goodMoves from './fixtures/good-moves.json';

/** « Pourquoi ? » and « Que jouer ? » about a good move: what it brings, and what to answer (see answers.test.ts). */
describe('the answers about a good move', () => {
    it.each(Object.entries(goodMoves as unknown as Record<string, Context>))('are right on their boards: %s', (_, context) => {
        for (const { asked, wrong } of answersOf(context)) expect(wrong, asked).toEqual([]);
    });
});

/** An answer about one of them, as it is written and drawn, for the one who has played the move or for the other. */
function said(id: string, question: Question, reader: 'mine' | 'theirs' = 'mine', level: Level = 'debutant'): string[] {
    const context = (goodMoves as unknown as Record<string, Context>)[id]!;
    const viewer = (context.ply.fen.split(' ')[1] === 'w') === (reader === 'mine') ? 'white' : 'black';
    return written(demonstrate(context, reason(context), question, { viewer, level }));
}

/** What one piece does to another is seen as well as said. */
describe('what is told is drawn', () => {
    it('a guard, a way barred, a pin, an open file', () => {
        expect(said('capucine-margaux/10…Ch6', 'why').at(-1)).toBe('[Ch6] Ton cavalier le défend. {h6—f7 (f7)}');
        expect(said('basile-margaux/6…Cf6', 'why').at(-1)).toBe('[Cf6] Ton cavalier lui barre la route. {b2—f6 (f6)}');
        expect(said('gaspard-margaux/25.Tc1', 'play', 'theirs')).toEqual(['[Da5] Da5 défend ton pion c7, et cloue son cavalier d2 sur son roi. {a5—c7 (c7) a5—e1 (d2)}']);
        expect(said('capucine-ines/23…Taf8', 'play', 'theirs')).toEqual(['[Tad1] Tad1 met ta tour sur une colonne ouverte. {d1—d5}']);
    });

    it('a file is open for a rook that sees along it, not behind its own king', () => {
        const service = (fen: string, uci: string) => serviceOf(play(fen, uci)!, [uci]);
        expect(service('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'a1d1')).toEqual({ does: 'file', end: 'd8' });
        expect(service('2k5/p4p1p/1p3p2/2p5/2P5/P2KP3/1P3PPP/7R w - - 0 21', 'h1d1')).toBeNull();
    });

    it('one thing at a time: what the move parries, then what it threatens', () => {
        expect(said('foie-frit/4…d5', 'why')).toEqual([
            '[↩] Son cavalier g5 attaque ton pion f7. {g5→f7 (f7)}',
            '[d5] Maintenant, s’il joue Cxf7, Rxf7 reprend. {g5→f7 e8→f7}',
            '[] Tu menaces de prendre son fou c4, qui n’est pas défendu (dxc4). {d5→c4 (c4)}',
        ]);
        // « Sur Cxf7 » sends a beginner looking for a square.
        expect(said('foie-frit/4…d5', 'why', 'mine', 'intermediaire')[1]).toBe('[d5] Maintenant, sur Cxf7, Rxf7 reprend. {g5→f7 e8→f7}');
    });
});

/** An exchange is counted to its end, and said in the pieces that change hands. */
describe('what an exchange comes to', () => {
    it('taken back: as much for each', () => {
        expect(said('basile-margaux/18.Fxa1', 'why')).toEqual(['[↩] Il vient de prendre ta tour en a1. {b2—a1 (a1)}', '[Fxa1] Ton fou reprend : un simple échange. {}']);
        expect(said('gaspard-capucine/12.Dxf6', 'why')).toEqual(['[↩] Ta dame attaque sa dame. {f3—f6 (f6)}', '[Dxf6] Ta dame prend cette dame. {}', '[gxf6] Il reprend (gxf6) : un simple échange. {}']);
        expect(said('gaspard-capucine/12.Dxf6', 'play', 'theirs')).toEqual(['[gxf6] gxf6 reprend : un simple échange. Bien vu, tu l’as joué ! {}']);
    });

    it('made up for elsewhere: before the move, or after it', () => {
        expect(said('gaspard-basile/28.Fxd6', 'why')).toEqual(['[↩] Il vient de prendre ton cavalier en e6. {(e6)}', '[Fxd6] Ton fou prend son cavalier en échange : les comptes sont bons. {}']);
        expect(said('basile-ines/23…dxc3', 'why')).toEqual(['[↩] Ton pion d4 attaque sa dame. {d4—c3 (c3)}', '[dxc3] Ton pion prend cette dame : il prendra ta dame en échange. {}']);
    });

    it('from the first capture, however far back', () => {
        // 1.Dxd5 exd5? 2.Txd5 Txd5 3.Txd5: the board after 2.Txd5 shows neither the queen nor the first pawn.
        const fen = '3r2k1/1p1n1ppp/4p3/3n4/8/8/3Q1PPP/3R2K1 w - - 0 1';
        const plies: PlyInput[] = [];
        for (const uci of ['d2d5', 'e6d5', 'd1d5', 'd7f6', 'd5d8']) {
            const before = plies.length ? play(plies.at(-1)!.fen, plies.at(-1)!.uci)!.after : fen;
            plies.push({ fen: before, uci, class: 'good', phase: 'middlegame' });
        }
        expect(plies.map((_, i) => contextAt(plies, i).exchange)).toEqual([undefined, undefined, undefined, fen, undefined]);
    });

    it('less than has just been lost', () => {
        expect(said('gaspard-capucine/28.Fxd8', 'play', 'theirs')).toEqual(['[Rxd8] Rxd8 reprend : tu récupères un fou pour ta tour. {}']);
    });
});
