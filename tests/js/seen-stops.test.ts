import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepSeenStops, seenStops } from '../../assets/chess/ui/seenStops.ts';

describe('the stops already gone through', () => {
    const memory = new Map<string, string>();
    const KEY = 'hortus.parcours';

    beforeEach(() => {
        memory.clear();
        vi.stubGlobal('localStorage', { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('are kept game by game', () => {
        keepSeenStops('/parties/a', [14]);
        keepSeenStops('/parties/b', [8, 20]);
        keepSeenStops('/parties/a', [14, 18]);
        expect(seenStops('/parties/a')).toEqual([14, 18]);
        expect(seenStops('/parties/b')).toEqual([8, 20]);
        expect(seenStops('/parties/c')).toEqual([]);
    });

    it('are forgotten when the way starts again', () => {
        keepSeenStops('/parties/a', [14]);
        keepSeenStops('/parties/a', []);
        expect(seenStops('/parties/a')).toEqual([]);
        expect(memory.get(KEY)).toBe('[]');
    });

    it('take little room: the last forty games', () => {
        for (let game = 0; game < 45; game++) keepSeenStops(`/parties/${game}`, [game]);
        expect(JSON.parse(memory.get(KEY)!)).toHaveLength(40);
        expect(seenStops('/parties/44')).toEqual([44]);
        expect(seenStops('/parties/4')).toEqual([]);
    });

    it('never stop a review: nothing kept, something else there, a browser that refuses', () => {
        for (const kept of ['{', '"x"', '[1, ["/parties/a"], ["/parties/a", 3]]']) {
            memory.set(KEY, kept);
            expect(seenStops('/parties/a')).toEqual([]);
        }
        vi.stubGlobal('localStorage', { getItem: () => { throw new Error('refused'); }, setItem: () => { throw new Error('refused'); } });
        expect(seenStops('/parties/a')).toEqual([]);
        expect(() => keepSeenStops('/parties/a', [1])).not.toThrow();
    });
});
