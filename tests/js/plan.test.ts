import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { anyway, countLines, dueMove, mergeLine, plannedLength, planRows, planTree, prunePlan, readLine, removeNode, type GamePoint, type PlannedMove } from '../../assets/chess/domain/Plan.ts';
import { parseUci, type Uci } from '../../assets/chess/domain/types.ts';

/** The game after these moves. */
function after(...moves: Uci[]): GamePoint {
    const chess = new Chess();
    moves.forEach((m) => chess.move(parseUci(m)));
    return { fen: chess.fen(), ply: moves.length };
}

describe('Plan', () => {
    const point = after('e2e4'); // Black to move: White plans.
    const plan = (...lines: Uci[][]): PlannedMove[] => lines.reduce<PlannedMove[]>((all, line) => mergeLine(point, 'white', all, readLine(point, 'white', line, all)), []);

    it('finds the opponent’s moves again, between the planned ones', () => {
        const [node] = planTree(point, 'white', plan(['e7e5', 'g1f3', 'b8c6', 'f1b5']));
        expect(node!.reply).toEqual({ uci: 'e7e5', san: '1…e5' });
        expect(node!.answer.san).toBe('2.Nf3');
        expect(node!.next[0]!.reply.san).toBe('2…Nc6');
        expect(node!.next[0]!.line).toEqual(['e7e5', 'g1f3', 'b8c6', 'f1b5']);
    });

    it('groups the lines that start alike, and reads as rows', () => {
        const tree = planTree(point, 'white', plan(['e7e5', 'g1f3', 'b8c6', 'f1b5'], ['e7e5', 'g1f3', 'd7d6', 'd2d4'], ['c7c5', 'g1f3']));
        expect(countLines(tree)).toBe(3);
        expect(planRows(tree).map((row) => [row.depth, row.steps.map((s) => `${s.reply.san} ${s.answer.san}`)])).toEqual(expect.arrayContaining([
            [0, ['1…e5 2.Nf3']], [1, ['2…Nc6 3.Bb5']], [1, ['2…d6 3.d4']], [0, ['1…c5 2.Nf3']],
        ]));
        expect(plannedLength(tree, ['e7e5', 'g1f3', 'd7d6', 'd2d4', 'g8f6'])).toBe(4);
        expect(plannedLength(tree, ['e7e5', 'f1c4'])).toBe(0);
    });

    it('keeps one answer for a position, and says which one gives way', () => {
        const before = plan(['e7e5', 'g1f3', 'b8c6', 'f1b5'], ['c7c5', 'g1f3']);
        const line = readLine(point, 'white', ['e7e5', 'f1c4'], before);
        expect(line.conflict).toEqual({ reply: '1…e5', planned: '2.Nf3', answer: '2.Bc4' });
        // What followed the old answer goes with it.
        const now = mergeLine(point, 'white', before, line);
        expect(now.map((m) => m.uci).sort()).toEqual(['f1c4', 'g1f3']);
        expect(now.find((m) => m.uci === 'f1c4')!.label).toBe('si 1…e5, 2.Bc4');
    });

    it('says what a line still lacks', () => {
        const known = plan(['e7e5', 'g1f3']);
        expect(readLine(point, 'white', ['c7c5'], known)).toMatchObject({ unanswered: true, entries: [], added: [] });
        expect(readLine(point, 'white', ['e7e5', 'g1f3'], known)).toMatchObject({ unanswered: false, added: [], conflict: null });
        expect(readLine(point, 'white', ['e7e5', 'g1f3', 'b8c6', 'f1b5'], known).added).toHaveLength(1);
    });

    it('reads the player’s own move first when it is their turn', () => {
        const line = readLine(after('e2e4'), 'black', ['e7e5', 'g1f3', 'b8c6'], []);
        expect(line.first).toEqual({ uci: 'e7e5', san: '1…e5' });
        expect(line.entries).toEqual([{ ply: 3, position: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R', uci: 'b8c6', label: 'si 2.Nf3, 2…Nc6' }]);
    });

    it('removes a line with what follows, and forgets what cannot be reached any more', () => {
        const all = plan(['e7e5', 'g1f3', 'b8c6', 'f1b5'], ['c7c5', 'g1f3']);
        const node = planTree(point, 'white', all).find((n) => n.reply.uci === 'e7e5')!;
        expect(removeNode(point, 'white', all, node)).toHaveLength(1);
        const always = { ply: 2, position: null, uci: 'd2d4', label: 'd4 quoi qu’il joue' };
        expect(anyway(point, [...all, always])).toBe(always);
        // Once the opponent answered and the plan was played, only this branch is left.
        expect(prunePlan(after('e2e4', 'e7e5', 'g1f3'), 'white', [...all, always]).map((m) => m.uci)).toEqual(['f1b5']);
    });

    it('plays the answer to this very position before the one for any other', () => {
        const always = { ply: 2, position: null, uci: 'd2d4', label: 'd4 quoi qu’il joue' };
        const all = [always, ...plan(['e7e5', 'g1f3'])];
        expect(dueMove(after('e2e4', 'e7e5'), all)?.uci).toBe('g1f3');
        expect(dueMove(after('e2e4', 'c7c5'), all)?.uci).toBe('d2d4');
        expect(dueMove(after('e2e4', 'c7c5'), plan(['e7e5', 'g1f3']))).toBeNull();
    });
});
