import { describe, expect, it } from 'vitest';
import { contactAt, easeInOutCubic, effectEnd } from '../../assets/chess/ui/ShaderFx.ts';

describe('ShaderFx timing', () => {
    it('keeps Chessground’s pace: slow, fast, slow', () => {
        expect(easeInOutCubic(0)).toBe(0);
        expect(easeInOutCubic(0.5)).toBe(0.5);
        expect(easeInOutCubic(1)).toBe(1);
    });

    it('strikes when the pieces meet: early on a short move, late on a long one', () => {
        const short = contactAt(1, 220);
        const long = contactAt(6, 220);
        expect(short).toBeGreaterThan(60);
        expect(short).toBeLessThan(long);
        expect(long).toBeLessThanOrEqual(220);
    });

    it('ends the dust after the ring and the last grain', () => {
        expect(effectEnd({ kind: 'dust', impact: 1000 })).toBeGreaterThan(1000 + 520);
        expect(effectEnd({ kind: 'wake', start: 0, duration: 220 })).toBeGreaterThan(220);
    });
});
