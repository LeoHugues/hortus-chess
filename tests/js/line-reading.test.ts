import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { CONCEPTS, conceptTerms } from '../../assets/chess/domain/board/Concepts.ts';
import { type CoachedPly, GameCoach } from '../../assets/chess/domain/coach/GameCoach.ts';
import { readLine } from '../../assets/chess/domain/coach/LineReading.ts';
import { reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { phaseStarts } from '../../assets/chess/domain/GameReport.ts';
import { outcomeText } from '../../assets/chess/domain/coach/Words.ts';
import { moveScenes } from '../../assets/chess/domain/Michel.ts';
import fixture from './fixtures/partie-a45-differee.json';

/** What the engine's lines lead to, read at their end (LineReading.ts), on the reference game. */
const plies = fixture.plies as unknown as Array<CoachedPly & { fen: string; uci: string; san: string }>;
const moves = plies.map((p) => ({ before: p.fen, lan: p.uci }));
const phases = phaseStarts([plies[0]!.fen, ...plies.map((p) => new Chess(p.fen).move(p.san).after)]);
const at = (move: number, black = false) => (move - 1) * 2 + (black ? 1 : 0);
const coach = GameCoach.of(plies, moves, phases, { viewer: 'white', level: 'intermediaire' })!;
const plain = (html: string) => html.replace(/<[^>]+>/g, '');
const text = (index: number) => plain(coach.commentAt(index)!.phrases.join(' '));
const told = (outcome: Parameters<typeof outcomeText>[0]) => plain(outcomeText(outcome, { viewer: 'white', level: 'intermediaire' }));
const after = (index: number) => new Chess(plies[index]!.fen).move(plies[index]!.san).after;

describe('the classical evaluation of Stockfish, by concept', () => {
    it('sees nothing in the starting position', () => {
        const terms = conceptTerms(new Chess().fen());
        for (const concept of CONCEPTS) expect(Math.abs(terms[concept])).toBeLessThan(0.01);
    });

    it('counts a missing knight as material', () => {
        expect(conceptTerms('rnbqkb1r/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').material).toBeGreaterThan(2.5);
    });
});

describe('Michel reads a line to its end', () => {
    it('6…O-O-O: d5 wins no material, but the bishop pair', () => {
        const index = at(6, true);
        const outcome = readLine(after(index), plies[index + 1]!.evidence!.best!.moves, plies[index + 1]!.evidence!.best!, plies[index]!.fen)!;
        expect(outcome.side).toBe('w');
        expect(outcome.nature).toBe('strategy');
        expect(outcome.facts.map((f) => f.kind)).toContain('bishopPair');
        expect(told(outcome)).toContain('avantage de position : la paire de fous');
        // The bubble has nearer to say: the knight has to run.
        expect(text(index)).toContain('d5 attaque son cavalier c6, qui doit fuir');
    });

    it('8.dxe5: Fg5 wins the exchange at the end of its line', () => {
        const index = at(8);
        const best = plies[index]!.evidence!.best!;
        const outcome = readLine(plies[index]!.fen, best.moves, best, plies[index - 1]!.fen)!;
        expect(outcome).toMatchObject({ side: 'w', nature: 'tactic', gain: 2, exchange: true });
        // In pieces, not in points.
        expect(told(outcome)).toMatch(/^À la fin, tu gagnes une tour contre un (fou|cavalier) : la qualité\.$/);
        expect(text(index)).toContain('ton fou f4 est toujours attaqué. Mieux : Fg5, qui met ton fou à l’abri.');
    });

    it('a recapture is not a gain: the line is counted from the position before the move', () => {
        const index = at(9);
        const reply = plies[index]!.evidence!.reply!;
        const outcome = readLine(after(index), reply.moves, reply, plies[index]!.fen);
        expect(outcome?.gain ?? 0).toBe(0);
    });
});

describe('a simpler move, nearly as good', () => {
    it('offers the engine’s second choice when it follows a principle', () => {
        const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
        const ideas = reason({
            ply: {
                fen,
                uci: 'h2h4',
                class: 'mistake',
                phase: 'opening',
                evidence: {
                    best: { moves: ['a2a3', 'g8f6', 'd2d3'], cp: 40, mate: null },
                    second: { moves: ['g1f3', 'b8c6', 'f1b5'], cp: 32, mate: null },
                    reply: { moves: ['d7d5', 'e4d5', 'd8d5'], cp: -10, mate: null },
                },
            },
            previous: null,
            earlier: null,
        });
        const simpler = ideas.find((i) => i.kind === 'better')?.simpler;
        expect(simpler?.line.moves[0]).toBe('g1f3');
        expect(simpler?.simple.kind).toBe('develops');
    });
});

describe('the expected move', () => {
    const START = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const said = (mine: boolean, phrase: string, cls: 'mistake' | 'good' = 'mistake') =>
        moveScenes(cls, 'h5', { uci: 'g8f6', san: 'Cf6' }, mine, START, [{ on: 'after', phrases: [phrase], shapes: [] }], () => 0).map(({ on, text, shapes }) => [on, text.replace(/<[^>]+>/g, ''), shapes.length]);

    it('is named after the player’s own mistake, once', () => {
        // On its own board, the one before the move, with its arrow.
        expect(said(true, 'Il ouvre son roi.')).toEqual([['after', 'Il ouvre son roi.', 0], ['before', 'Mieux : Cf6.', 1]]);
        expect(said(true, 'Mieux : <strong class="tone-best">Cf6</strong>, qui sort ton cavalier.')).toHaveLength(1);
        expect(said(true, 'Le pion avance.', 'good')[1]).toEqual(['before', 'Encore mieux : Cf6.', 1]);
    });

    it('is not after the opponent’s: what matters then is the answer', () => {
        expect(said(false, 'Il ouvre son roi.')).toEqual([['after', 'Il ouvre son roi.', 0]]);
    });
});
