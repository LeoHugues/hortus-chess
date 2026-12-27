import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Scene } from '../../assets/chess/domain/coach/Staging.ts';
import { SceneBoard } from '../../assets/chess/ui/SceneBoard.ts';

/** What the board and the drawings go through, in order. */
const shown = { before: { fen: 'avant', last: 'e7e5' }, after: { fen: 'après', last: 'd4e5' } };
const scene = (on: Scene['on'], square: string): Pick<Scene, 'on' | 'shapes'> => ({ on, shapes: square ? [{ kind: 'ring', square, tone: 'threat' }] : [] });
const WHY = scene('after', 'f4');
const PLAY = scene('before', 'g5');

function board() {
    const seen: string[] = [];
    const scenes = new SceneBoard(
        { orientation: 'white', setPosition: (fen: string, last?: string | null) => void seen.push(`${fen} (${last})`) } as never,
        { draw: (shapes: Scene['shapes']) => void seen.push(shapes.map((s) => (s.kind === 'ring' ? s.square : '')).join() || 'rien'), clear: () => void seen.push('efface') } as never,
        (on) => void seen.push(`→ ${on}`),
    );
    return { scenes, /** What has happened since the last time. */ news: () => seen.splice(0).join(', ') };
}

describe('Michel’s scenes on the board', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it('draws the first one at once, on the move that has just come', () => {
        const { scenes, news } = board();
        scenes.open([WHY, PLAY], shown);
        expect(news()).toBe('efface, f4');
        expect(scenes.drawn).toBe(true);
    });

    it('takes the move back for what to play, and plays it again after', () => {
        const { scenes, news } = board();
        scenes.open([WHY, PLAY, WHY], shown);
        news();
        scenes.turnTo(1);
        expect(news()).toBe('avant (e7e5), → before, g5');
        expect(scenes.on).toBe('before');
        scenes.turnTo(2);
        expect(news()).toBe('après (d4e5), → after, f4');
        // Two scenes of the same board: only the drawing changes.
        scenes.turnTo(0);
        expect(news()).toBe('f4');
    });

    it('lets the move be seen before it takes it back', () => {
        const { scenes, news } = board();
        scenes.open([PLAY], shown);
        expect(news()).toBe('efface');
        // Nothing is drawn meanwhile, even if the board is turned round.
        scenes.redraw();
        vi.advanceTimersByTime(800);
        expect(news()).toBe('');
        vi.advanceTimersByTime(200);
        expect(news()).toBe('avant (e7e5), → before, g5');
    });

    it('does not wait when nothing is being played', () => {
        const { scenes, news } = board();
        scenes.open([PLAY], shown, { settled: true });
        expect(news()).toBe('efface, avant (e7e5), → before, g5');
    });

    it('never touches the board of the next move', () => {
        const { scenes, news } = board();
        scenes.open([PLAY], shown);
        scenes.close();
        news();
        vi.runAllTimers();
        expect(news()).toBe('');
        expect(scenes).toMatchObject({ on: 'after', drawn: false });
        scenes.turnTo(0);
        expect(news()).toBe('');
    });

    it('waits anew for each move', () => {
        const { scenes, news } = board();
        scenes.open([PLAY], shown);
        vi.advanceTimersByTime(600);
        scenes.open([PLAY], shown);
        news();
        // What was left of the first wait does not cut the second one short.
        vi.advanceTimersByTime(600);
        expect(news()).toBe('');
        vi.advanceTimersByTime(400);
        expect(news()).toBe('avant (e7e5), → before, g5');
    });

    it('goes back to the first scene, unless it is there', () => {
        const { scenes, news } = board();
        scenes.open([WHY, PLAY], shown);
        news();
        scenes.rewind();
        expect(news()).toBe('');
        scenes.turnTo(1);
        news();
        scenes.rewind();
        expect(news()).toBe('après (d4e5), → after, f4');
    });

    it('has a scene with nothing to draw', () => {
        const { scenes, news } = board();
        scenes.open([scene('after', '')], shown);
        expect(news()).toBe('efface, rien');
        expect(scenes.drawn).toBe(false);
    });
});
