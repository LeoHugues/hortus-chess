import { describe, expect, it } from 'vitest';
import { closestFamily, poolUrl, situationOf } from '../../assets/chess/domain/Launch.ts';

const ALL = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence'];

describe('starting a game online', () => {
    it('falls back on the closest cadence, the slower one first', () => {
        expect(closestFamily(ALL, ['rapid', 'classical', 'correspondence'], 'blitz')).toBe('rapid');
        expect(closestFamily(ALL, ['blitz', 'rapid', 'classical'], 'bullet')).toBe('blitz');
        expect(closestFamily(ALL, ['blitz', 'rapid', 'classical'], 'correspondence')).toBe('classical');
        expect(closestFamily(ALL, ['bullet', 'rapid'], 'blitz')).toBe('rapid');
        expect(closestFamily(ALL, [], 'blitz')).toBeNull();
    });

    it('names what the button does after the opponent and the cadence', () => {
        expect(situationOf('ami', 'blitz')).toBe('ami');
        expect(situationOf('niveau', 'correspondence')).toBe('niveau-differe');
        expect(situationOf('amis', 'blitz')).toBe('amis');
    });

    it('sends the bullet and the blitz against a stranger to Lichess', () => {
        expect(situationOf('niveau', 'blitz')).toBe('niveau-ailleurs');
        expect(situationOf('niveau', 'bullet')).toBe('niveau-ailleurs');
        expect(situationOf('niveau', 'rapid')).toBe('niveau');
        expect(poolUrl('3+2')).toBe('https://lichess.org/#pool/3+2');
    });
});
