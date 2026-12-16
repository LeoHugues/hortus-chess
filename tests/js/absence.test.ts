import { describe, expect, it } from 'vitest';
import { Absence, formatCountdown } from '../../assets/chess/domain/Absence.ts';

describe('Absence', () => {
    it('counts down between two words from Lichess, and follows the last one', () => {
        let now = 1_000;
        const absence = new Absence(() => now);
        expect(absence.secondsLeft()).toBeNull();
        absence.heard(true, 60);
        expect(absence.secondsLeft()).toBe(60);
        now += 17_400;
        expect(absence.secondsLeft()).toBe(43);
        absence.heard(true, 50); // Lichess knows better
        expect(absence.secondsLeft()).toBe(50);
        now += 80_000;
        expect(absence.secondsLeft()).toBe(0);
    });

    it('stops when the opponent is back, or plays', () => {
        const absence = new Absence(() => 0);
        absence.heard(true, 10);
        absence.heard(false, null);
        expect(absence.secondsLeft()).toBeNull();
        absence.heard(true, 10);
        absence.end();
        expect(absence.secondsLeft()).toBeNull();
    });

    it('is written as a clock', () => {
        expect([42, 125, 0].map(formatCountdown)).toEqual(['0:42', '2:05', '0:00']);
    });
});
