import type { Move } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InsightShape } from '../../assets/chess/domain/coach/Shapes.ts';
import { SceneBoard, type Shown, type Stop } from '../../assets/chess/ui/SceneBoard.ts';

/** « → a »: played to a, in front of the reader; « ⇒ a »: there at once. What is drawn is told by its square. */
const board = (fen: string, move?: string): Shown => ({ fen, last: move ?? null, ...(move ? { move: { lan: move } as Move } : {}) });
const stop = (at: number, square = ''): Stop => ({ at, shapes: square ? [{ kind: 'ring', square, tone: 'threat' } as InsightShape] : [] });

/** The move shown, then the answer to it: one move, and two more. */
const WAY = [board('coup'), board('un', 'a'), board('deux', 'b'), board('trois', 'c')];
const STOPS = [stop(1, 'f4'), stop(3, 'g5')];
/** The move is taken back first. */
const BACK = [board('coup'), board('avant'), board('mieux', 'd')];

function scenes() {
    const seen: string[] = [];
    const there = new SceneBoard(
        { orientation: 'white', setPosition: (fen: string) => void seen.push(fen) },
        { draw: (shapes: readonly InsightShape[]) => void seen.push(`(${shapes.map((s) => (s.kind === 'ring' ? s.square : '')).join()})`), clear: () => void seen.push('efface') },
        ({ fen }, played) => void seen.push(`${played ? '→' : '⇒'} ${fen}`),
    );
    return { there, /** What has happened since the last time. */ news: () => seen.splice(0).join(', ') };
}

describe('the board while Michel speaks', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it('draws at once what he says of the move shown', () => {
        const { there, news } = scenes();
        there.open([board('coup')], [stop(0, 'f4'), stop(0, 'g5'), stop(0)]);
        expect(news()).toBe('efface, (f4)');
        expect(there).toMatchObject({ walking: false, drawn: true, fen: 'coup', passed: [] });
        there.turnTo(1);
        expect(news()).toBe('(g5)');
        there.turnTo(2);
        expect(news()).toBe('()');
        expect(there.drawn).toBe(false);
        // The button of the drawings shows them all.
        expect(there.onMove).toHaveLength(2);
    });

    it('plays the moves one by one, and draws with the last', () => {
        const { there, news } = scenes();
        there.open(WAY, STOPS);
        expect(news()).toBe('efface, efface, un, → un, (f4)');
        there.turnTo(1);
        expect(news()).toBe('efface, deux, → deux');
        expect(there).toMatchObject({ walking: true, drawn: true, fen: 'deux' });
        // Nothing is drawn on a board he does not speak of, even turned round.
        there.redraw();
        vi.advanceTimersByTime(600);
        expect(news()).toBe('');
        vi.advanceTimersByTime(100);
        expect(news()).toBe('efface, trois, → trois, (g5)');
        expect(there).toMatchObject({ walking: false, fen: 'trois' });
        expect(there.passed.map(({ fen }) => fen)).toEqual(['un', 'deux', 'trois']);
        vi.runAllTimers();
        expect(news()).toBe('');
    });

    it('takes the move back before it plays another: two pieces never move at once', () => {
        const { there, news } = scenes();
        there.open(BACK, [stop(2, 'd4')]);
        expect(news()).toBe('efface, efface, avant, → avant');
        vi.runAllTimers();
        expect(news()).toBe('efface, mieux, → mieux, (d4)');
    });

    it('goes straight to the end for who does not wait', () => {
        const { there, news } = scenes();
        there.open(WAY, [stop(3, 'g5')]);
        news();
        expect(there.finish()).toBe(true);
        expect(news()).toBe('deux, trois, ⇒ trois, (g5)');
        expect(there.finish()).toBe(false);
        vi.runAllTimers();
        expect(news()).toBe('');
    });

    it('does not play again what is between, read again from the start or gone on too soon', () => {
        const { there, news } = scenes();
        there.open(WAY, STOPS);
        there.turnTo(1);
        news();
        // Back to the first sentence: from the move shown, its own move is played again.
        there.turnTo(0);
        expect(news()).toBe('un, coup, ⇒ coup, efface, un, → un, (f4)');
        there.turnTo(1);
        news();
        // The end of the way asked for while it was going: nothing twice.
        there.turnTo(1);
        expect(news()).toBe('efface, trois, → trois, (g5)');
        // Gone on before the first moves were all played.
        there.open(WAY, [stop(2, 'f4'), stop(3, 'g5')]);
        news();
        there.turnTo(1);
        expect(news()).toBe('deux, ⇒ deux, efface, trois, → trois, (g5)');
    });

    it('goes back on the move shown, unseen, before another answer', () => {
        const { there, news } = scenes();
        there.open(WAY, [stop(3, 'g5')]);
        vi.runAllTimers();
        news();
        there.open(BACK, [stop(1, 'd4')]);
        expect(news()).toBe('deux, un, coup, efface, efface, avant, → avant, (d4)');
        there.leave();
        expect(news()).toBe('coup');
        expect(there.passed).toEqual([]);
    });

    it('starts from where the board stands: a move found by the player is not played twice', () => {
        const { there, news } = scenes();
        there.open(BACK, [stop(2, 'd4')], 2);
        expect(news()).toBe('efface, (d4)');
        // Not on the way yet: it comes on it by its first board.
        there.open(WAY, STOPS, -1);
        expect(news()).toBe('efface, efface, coup, → coup');
        vi.runAllTimers();
        expect(news()).toBe('efface, un, → un, (f4)');
    });

    it('never touches the board of the next move', () => {
        const { there, news } = scenes();
        there.open(WAY, [stop(3, 'g5')]);
        there.close();
        news();
        vi.runAllTimers();
        there.turnTo(0);
        there.redraw();
        expect(news()).toBe('');
        expect(there).toMatchObject({ walking: false, drawn: false, fen: undefined, passed: [], onMove: [] });
    });
});
