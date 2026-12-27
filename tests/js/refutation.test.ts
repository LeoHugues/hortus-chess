import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { Context } from '../../assets/chess/domain/coach/Reasoning.ts';
import { explainBest, explainWrong } from '../../assets/chess/domain/coach/Refutation.ts';
import { faults } from './drawings.ts';
import moments from './fixtures/moments.json';

const plain = (text: string) => text.replace(/<[^>]+>/g, '');

describe('Why a move is not the one', () => {
    it.each(Object.keys(moments))('draws the moves it names: %s', (id) => {
        const { ply, previous } = (moments as unknown as Record<string, Context>)[id]!;
        const { best, reply } = ply.evidence!;
        const after = new Chess(ply.fen).move({ from: ply.uci.slice(0, 2), to: ply.uci.slice(2, 4), promotion: ply.uci[4] }).after;
        const theirs = ply.fen.split(' ')[1] === 'w' ? -1 : 1;
        const wrong = explainWrong(ply.fen, ply.uci, { pv: reply?.moves ?? [], cp: reply?.cp == null ? null : theirs * reply.cp, mate: reply?.mate == null ? null : theirs * reply.mate });
        expect(faults(wrong, after), wrong.text).toEqual([]);
        const right = explainBest(ply.fen, best!.moves, previous ? { fen: previous.fen, uci: previous.uci } : null);
        expect(faults(right, ply.fen), right.text).toEqual([]);
        expect(right.shapes[0]).toMatchObject({ kind: 'arrow', tone: 'best' });
    });

    it('shows the mate it allows', () => {
        const said = explainWrong('rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', 'g2g4', { pv: ['d8h4'], cp: null, mate: 1 });
        expect(plain(said.text)).toBe('Aïe ! Sur g4, il répond Dh4# et te mate.');
        expect(said.shapes[0]).toMatchObject({ from: 'd8', to: 'h4' });
    });

    it('shows the piece it leaves', () => {
        const said = explainWrong('3rk3/8/8/8/8/8/8/3QK3 w - - 0 1', 'd1d4', { pv: ['d8d4'], cp: 500, mate: null });
        expect(plain(said.text)).toBe('Sur Dd4, il répond Txd4 : ta dame n’était pas protégée.');
    });

    it('says a stalemate', () => {
        expect(plain(explainWrong('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', 'f1f7', { pv: [], cp: 0, mate: null }).text)).toContain('c’est pat');
    });

    it('does not scold a move that still wins', () => {
        const said = explainWrong('4k3/8/8/8/8/8/4P3/3QK3 w - - 0 1', 'e2e3', { pv: ['e8e7'], cp: -900, mate: null });
        expect(said.mood).toBe('think');
        expect(plain(said.text)).toContain('il y a mieux');
    });

    it('tells the right move and what it wins', () => {
        expect(plain(explainBest('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', ['d1d8']).text)).toBe('Td8#, et c’est mat !');
        expect(plain(explainBest('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', ['d1d5']).text)).toContain('Txd5 gagne');
    });
});
