import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { CONCEPTS, conceptTerms } from '../../assets/chess/domain/board/Concepts.ts';
import { natureOf } from '../../assets/chess/domain/coach/Commentary.ts';
import { type CoachedPly, GameCoach } from '../../assets/chess/domain/coach/GameCoach.ts';
import { readLine } from '../../assets/chess/domain/coach/LineReading.ts';
import { reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { phaseStarts } from '../../assets/chess/domain/GameReport.ts';
import { moveExplanation } from '../../assets/chess/domain/Michel.ts';
import fixture from './fixtures/partie-a45-differee.json';

/** What the engine's lines lead to, read at their end (LineReading.ts), on the reference game. */
const plies = fixture.plies as unknown as Array<CoachedPly & { fen: string; uci: string; san: string }>;
const moves = plies.map((p) => ({ before: p.fen, lan: p.uci }));
const phases = phaseStarts([plies[0]!.fen, ...plies.map((p) => new Chess(p.fen).move(p.san).after)]);
const at = (move: number, black = false) => (move - 1) * 2 + (black ? 1 : 0);
const coach = (level: 'debutant' | 'intermediaire') => GameCoach.of(plies, moves, phases, { viewer: 'white', level })!;
const text = (index: number, level: 'debutant' | 'intermediaire' = 'intermediaire') => coach(level).commentAt(index)!.phrases.join(' ').replace(/<[^>]+>/g, '');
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
        expect(text(index)).toContain('avantage de position : la paire de fous');
        expect(coach('intermediaire').commentAt(index)!.nature).toBe('strategy');
    });

    it('8.dxe5: Fg5 wins the exchange at the end of its line', () => {
        const index = at(8);
        const best = plies[index]!.evidence!.best!;
        const outcome = readLine(plies[index]!.fen, best.moves, best, plies[index - 1]!.fen)!;
        expect(outcome).toMatchObject({ side: 'w', nature: 'tactic', gain: 2, exchange: true });
        expect(text(index)).toContain('Il fallait Fg5. Au bout de la suite, tu gagnes la qualité');
        expect(coach('intermediaire').commentAt(index)!.nature).toBe('tactic');
    });

    it('a recapture is not a gain: the line is counted from the position before the move', () => {
        const index = at(9);
        const reply = plies[index]!.evidence!.reply!;
        const outcome = readLine(after(index), reply.moves, reply, plies[index]!.fen);
        expect(outcome?.gain ?? 0).toBe(0);
    });

    it('9.Dxd7+, an inaccuracy: a finesse of the engine, nothing serious for a beginner', () => {
        expect(text(at(9), 'debutant')).toContain('Une finesse de moteur : il préférait Fg5. Rien de grave à ton niveau.');
        expect(text(at(9))).toContain('nuance de position');
    });
});

describe('tactics and strategy', () => {
    it('a won piece is tactics, a lifted pin strategy', () => {
        expect(coach('intermediaire').commentAt(at(13))!.nature).toBe('tactic');
        expect(coach('intermediaire').commentAt(at(5))!.nature).toBe('strategy');
        expect(natureOf([])).toBeNull();
    });
});

describe('a simpler move, nearly as good', () => {
    it('offers the engine’s second choice when it follows a principle', () => {
        const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
        const ideas = reason({
            ply: {
                fen,
                uci: 'h2h4',
                class: 'inaccuracy',
                phase: 'opening',
                evidence: {
                    best: { moves: ['f1c4', 'g8f6', 'd2d3'], cp: 40, mate: null },
                    second: { moves: ['g1f3', 'b8c6', 'f1b5'], cp: 32, mate: null },
                    reply: { moves: ['d7d5', 'e4d5', 'd8d5'], cp: -10, mate: null },
                },
            },
            previous: null,
            earlier: null,
        });
        const simpler = ideas.find((i) => i.kind === 'simpler');
        expect(simpler?.line?.moves[0]).toBe('g1f3');
        expect(simpler?.simple?.kind).toBe('develops');
    });
});

describe('the expected move', () => {
    it('is named after a mistake of the opponent too', () => {
        const line = moveExplanation('mistake', 'h5', 'Cf6', false, ['Il ouvre son roi.'], () => 0);
        expect(line.text).toContain('Le coup attendu : <strong>Cf6</strong>.');
        const said = moveExplanation('mistake', 'h5', 'Cf6', false, ['Il fallait <strong>Cf6</strong>.'], () => 0);
        expect(said.text).not.toContain('Le coup attendu');
    });
});
