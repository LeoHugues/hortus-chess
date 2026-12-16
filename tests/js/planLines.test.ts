import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { mergeLine, planTree, readLine, type GamePoint, type PlannedMove } from '../../assets/chess/domain/Plan.ts';
import { answerElsewhere, draftPlans, linesOfPlan, planOfDraft, writeLine } from '../../assets/chess/domain/PlanLines.ts';
import { parseUci, type Uci } from '../../assets/chess/domain/types.ts';

function after(...moves: Uci[]): GamePoint {
    const chess = new Chess();
    moves.forEach((m) => chess.move(parseUci(m)));
    return { fen: chess.fen(), ply: moves.length };
}

describe('PlanLines', () => {
    const point = after('e2e4'); // Black to move: White plans.
    const plan = (...lines: Uci[][]): PlannedMove[] => lines.reduce<PlannedMove[]>((all, line) => mergeLine(point, 'white', all, readLine(point, 'white', line, all)), []);

    it('reads what is planned as whole lines, from the game’s position', () => {
        const kept = plan(['e7e5', 'g1f3', 'b8c6', 'f1b5'], ['e7e5', 'g1f3', 'd7d6', 'd2d4'], ['c7c5', 'g1f3']);
        expect(linesOfPlan(point, 'white', kept)).toEqual(expect.arrayContaining([
            ['e7e5', 'g1f3', 'b8c6', 'f1b5'], ['e7e5', 'g1f3', 'd7d6', 'd2d4'], ['c7c5', 'g1f3'],
        ]));
        expect(linesOfPlan(point, 'white', [])).toEqual([]);
    });

    it('gives back what it read: the lines planned again are the same plan', () => {
        const kept = plan(['e7e5', 'g1f3', 'b8c6', 'f1b5'], ['c7c5', 'g1f3']);
        const again = planOfDraft(point, 'white', { first: null, lines: linesOfPlan(point, 'white', kept) });
        expect(planTree(point, 'white', again)).toEqual(planTree(point, 'white', kept));
    });

    it('plans each answer once, when lines start alike', () => {
        const draft = { first: null, lines: [['e7e5', 'g1f3', 'b8c6', 'f1b5'], ['e7e5', 'g1f3', 'd7d6', 'd2d4']] as Uci[][] };
        expect(planOfDraft(point, 'white', draft).map((m) => m.uci)).toEqual(['g1f3', 'f1b5', 'd2d4']);
    });

    it('leaves out the opponent’s move that waits for its answer', () => {
        const draft = { first: null, lines: [['e7e5', 'g1f3', 'b8c6']] as Uci[][] };
        expect(planOfDraft(point, 'white', draft).map((m) => m.uci)).toEqual(['g1f3']);
        expect(draftPlans(point, 'white', { first: null, lines: [['e7e5']] })).toBe(false);
    });

    it('finds the answer another line gives in the same position', () => {
        const draft = { first: null, lines: [['e7e5', 'g1f3', 'b8c6', 'f1b5'], ['e7e5']] as Uci[][] };
        expect(answerElsewhere(point, 'white', draft, 1)).toEqual({ uci: 'g1f3', line: 0 });
        // Further on, the same.
        draft.lines[1] = ['e7e5', 'g1f3', 'b8c6'];
        expect(answerElsewhere(point, 'white', draft, 1)).toEqual({ uci: 'f1b5', line: 0 });
        // A position no other line reaches, or the opponent's turn: nothing.
        draft.lines[1] = ['c7c5'];
        expect(answerElsewhere(point, 'white', draft, 1)).toBeNull();
        draft.lines[1] = ['e7e5', 'g1f3'];
        expect(answerElsewhere(point, 'white', draft, 1)).toBeNull();
    });

    it('starts every line with the player’s own move, on their turn', () => {
        const mine = after('e2e4', 'e7e5'); // White to move.
        const draft = { first: 'g1f3' as Uci, lines: [['b8c6', 'f1b5'], ['d7d6', 'd2d4'], ['b8c6']] as Uci[][] };
        expect(planOfDraft(mine, 'white', draft).map((m) => [m.ply, m.uci])).toEqual([[4, 'f1b5'], [4, 'd2d4']]);
        expect(answerElsewhere(mine, 'white', draft, 2)).toEqual({ uci: 'f1b5', line: 0 });
        expect(draftPlans(mine, 'white', { first: 'g1f3', lines: [[]] })).toBe(true);
    });

    it('writes the moves with their number, the player’s own told apart', () => {
        expect(writeLine(point, 'white', ['e7e5', 'g1f3'])).toEqual([
            { uci: 'e7e5', san: '1…e5', mine: false },
            { uci: 'g1f3', san: '2.Nf3', mine: true },
        ]);
    });
});
