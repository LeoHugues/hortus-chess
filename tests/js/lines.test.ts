import { Chess, type Move } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { type CoachedPly, commentLineMove, GameCoach, type PlayedMove } from '../../assets/chess/domain/coach/GameCoach.ts';
import type { InsightShape } from '../../assets/chess/domain/coach/Shapes.ts';
import { lineScenes } from '../../assets/chess/domain/coach/Staging.ts';
import { frenchMove } from '../../assets/chess/domain/coach/Voice.ts';
import { betterReason } from '../../assets/chess/domain/coach/Words.ts';
import { phaseStarts } from '../../assets/chess/domain/GameReport.ts';
import { commentLine } from '../../assets/chess/domain/Michel.ts';
import { faults } from './drawings.ts';
import { claimsOf } from './facts.ts';
import fixture from './fixtures/partie-a45-differee.json';

/**
 * The lines Michel plays out (« Meilleur », « Expliquer »), after each mistake of the reference game and for both players:
 * each move has its scenes, a drawing always with the words it shows, and nothing said that is not on the board.
 */
const plies = fixture.plies as unknown as Array<CoachedPly & { fen: string; uci: string }>;
const played = (fen: string, uci: string): Move => new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
const moves: PlayedMove[] = plies.map((p) => ({ before: p.fen, lan: p.uci }));
const phases = phaseStarts([plies[0]!.fen, ...plies.map((p) => played(p.fen, p.uci).after)]);
const plain = (html: string) => html.replace(/<[^>]+>/g, '');
/** The index of a move: « 11… » is index 21. */
const at = (move: number, black = false) => (move - 1) * 2 + (black ? 1 : 0);

/** The line of a move, as the screen tells it: its moves, each with its scenes. */
function playOut(index: number, kind: 'best' | 'explain', viewer: 'white' | 'black') {
    const options = { viewer, level: 'debutant' } as const;
    const shown = GameCoach.of(plies, moves, phases, options)!.demonstrate(index, kind);
    if (!shown) return [];
    const line: Move[] = [];
    for (const uci of shown.moves) line.push(played(line.at(-1)?.after ?? plies[shown.from]?.fen ?? played(plies.at(-1)!.fen, plies.at(-1)!.uci).after, uci));
    const all = [...moves.slice(0, shown.from), ...line];
    return line.map((move, step) => {
        const own = commentLine(shown.kind, frenchMove(move.san), step === 0, shown.better ? betterReason(shown.better, options) : '');
        const read = commentLineMove(all, shown.from + step, phases, options, shown.beyond);
        const before = all[shown.from + step - 1];
        return { move, previous: before ? { fen: before.before, uci: before.lan } : null, scenes: lineScenes(shown, step, own.text, read, move, options) };
    });
}
const drawing = (shapes: readonly InsightShape[]) => shapes.map((s) => (s.kind === 'ring' ? `(${s.square})` : `${s.from}${s.kind === 'arrow' ? '→' : '—'}${s.to}`)).join(' ');
const pages = (index: number, kind: 'best' | 'explain', step = 0) => playOut(index, kind, 'white')[step]!.scenes.map((s) => `${plain(s.phrases.join(' '))} {${drawing(s.shapes)}}`);

describe('the lines Michel plays out', () => {
    const errors = plies.flatMap((p, i) => (['inaccuracy', 'mistake', 'miss', 'blunder'].includes(p.class!) ? [i] : []));

    it.each(errors)('are right on their boards (move %i)', (index) => {
        for (const viewer of ['white', 'black'] as const) {
            for (const kind of ['best', 'explain'] as const) {
                for (const { move, previous, scenes } of playOut(index, kind, viewer)) {
                    for (const scene of scenes) expect(faults({ text: scene.phrases.join(' '), shapes: scene.shapes }, move.after), `${kind}, ${move.san} : ${scene.phrases.join(' ')}`).toEqual([]);
                    const said = plain(scenes.flatMap((scene) => scene.phrases).join(' '));
                    const claims = claimsOf(said, { fen: move.before, uci: move.lan, previous, reader: viewer === 'white' ? 'w' : 'b' });
                    expect(claims.filter((claim) => !claim.holds).map((claim) => claim.text), said).toEqual([]);
                }
            }
        }
    });

    it('say what the better move is for, then what it does, each with its own drawing', () => {
        expect(pages(at(8), 'best')).toEqual([
            'Le meilleur coup : Fg5, qui met ton fou à l’abri. {}',
            'Ton fou g5 cloue son cavalier f6 sur sa tour d8. À la fin, tu gagnes une tour. {g5—d8 (f6)}',
        ]);
    });

    it('name the tactic the review named, with what it wins', () => {
        const [first, tactic] = pages(at(11, true), 'explain');
        expect(first).toBe('Voilà pourquoi : Fxf6 ! {}');
        expect(tactic).toMatch(/^Élimination du défenseur : son cavalier f6 protégeait son fou g4\. Tu gagnes un fou\. \{.*\(g4\)\}$/);
    });
});
