import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { CONCEPTS, conceptTerms } from '../../assets/chess/domain/board/Concepts.ts';
import { demonstrate } from '../../assets/chess/domain/coach/Demonstration.ts';
import type { ProbeLine } from '../../assets/chess/domain/coach/Evidence.ts';
import { winsSomething } from '../../assets/chess/domain/coach/LineReading.ts';
import { type Context, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { written } from './answers.ts';

describe('the classical evaluation of Stockfish, by concept', () => {
    it('sees nothing in the starting position', () => {
        const terms = conceptTerms(new Chess().fen());
        for (const concept of CONCEPTS) expect(Math.abs(terms[concept])).toBeLessThan(0.01);
    });

    it('counts a missing knight as material', () => {
        expect(conceptTerms('rnbqkb1r/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').material).toBeGreaterThan(2.5);
    });
});

describe('a line that wins something', () => {
    const even = { cp: 20, mate: null };

    it('ends in a mate, or with material won', () => {
        expect(winsSomething('6k1/5ppp/8/8/8/8/8/3RK3 w - - 0 1', ['d1d8'], { cp: null, mate: 1 })).toBe(true);
        expect(winsSomething('4k3/8/8/3n4/8/1B6/8/4K3 w - - 0 1', ['b3d5', 'e8e7'], { cp: 400, mate: null })).toBe(true);
        expect(winsSomething(new Chess().fen(), ['g1f3', 'd7d5', 'd2d4'], even)).toBe(false);
        expect(winsSomething(new Chess().fen(), ['e2e5'], even)).toBe(false);
    });

    it('counts its last capture only once it has gone on: it could still be taken back', () => {
        const fen = '4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1';
        expect(winsSomething(fen, ['f3e5', 'd6e5'], even)).toBe(false);
        expect(winsSomething(fen, ['f3e5', 'd6e5', 'e1e2'], even)).toBe(true);
    });

    it('does not win what it only takes back', () => {
        // Black has just taken a knight on d4; the pawn takes back.
        const before = '4k3/8/2n5/8/3N4/4P3/8/4K3 b - - 0 1';
        const after = new Chess(before).move('Nxd4').after;
        expect(winsSomething(after, ['e3d4', 'e8e7'], even)).toBe(true);
        expect(winsSomething(after, ['e3d4', 'e8e7'], even, before)).toBe(false);
    });
});

describe('a simpler move, nearly as good', () => {
    const line = (cp: number, ...moves: string[]): ProbeLine => ({ moves, cp, mate: null });
    const context = (best: ProbeLine, second: ProbeLine): Context => ({
        ply: { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', uci: 'h2h4', class: 'mistake', phase: 'opening', evidence: { best, second, reply: line(-10, 'd7d5', 'e4d5', 'd8d5') } },
        previous: null,
    });
    const played = (seen: Context) => written(demonstrate(seen, reason(seen), 'play', { viewer: 'white', level: 'debutant' }));

    it('is offered after the engine’s own, when that one does nothing a player recognises', () => {
        const [first, second] = played(context(line(40, 'a2a3', 'g8f6', 'd2d3'), line(32, 'g1f3', 'b8c6', 'f1b5')));
        expect(first).toMatch(/^\[↩ a3\]/);
        expect(second).toMatch(/^\[↩ Cf3\] Plus simple, et presque aussi bon : Cf3/);
    });

    it('is not when the engine’s has a purpose, nor when it is much better', () => {
        expect(played(context(line(40, 'g1f3', 'b8c6', 'f1b5'), line(32, 'b1c3', 'g8f6')))).toHaveLength(1);
        expect(played(context(line(140, 'a2a3', 'g8f6', 'd2d3'), line(-60, 'g1f3', 'b8c6', 'f1b5')))).toHaveLength(1);
    });
});
