import { describe, expect, it, vi } from 'vitest';
import { Again } from '../../assets/chess/domain/coach/Again.ts';
import type { Context } from '../../assets/chess/domain/coach/Reasoning.ts';
import { COACHES } from '../../assets/chess/domain/coach/Voice.ts';
import { drawnAt, LINES, wordings } from '../../assets/chess/domain/coach/Variants.ts';
import { servedOf } from './again.ts';
import moments from './fixtures/moments.json';

vi.mock('../../assets/chess/domain/coach/Reasoning.ts', async (original) => (await import('./again.ts')).once(await original()));

const slots = (line: string) => new Set([...line.matchAll(/\{(\w)/g)].map(([, name]) => name!.toLowerCase()));
const plain = (text: string) => text.replace(/<[^>]+>/g, '');

/** The same sentence said another way (domain/coach/Variants.ts). */
describe.each(COACHES)('the wordings of %s', (coach) => {
    it('come by three, each its own', () => {
        for (const line of LINES[coach]) expect([line[0], new Set(line).size]).toEqual([line[0], 3]);
        const known = LINES[coach].map(([first]) => first);
        expect(new Set(known).size).toBe(known.length);
    });

    it('speak of nothing the first one does not', () => {
        for (const [known, ...others] of LINES[coach]) for (const other of others) {
            expect([other, [...slots(other)].filter((slot) => !slots(known).has(slot))]).toEqual([other, []]);
            // A move, or a piece, is never dropped on the way.
            expect([other, [...slots(known)].filter((slot) => !slots(other).has(slot) && slot !== 'q')]).toEqual([other, []]);
        }
    });

    it('have a word in colour where the first one has', () => {
        for (const [known, ...others] of LINES[coach]) for (const other of others) expect([other, other.includes('[')]).toEqual([other, known.includes('[')]);
    });

    it.runIf(coach === 'vera')('stay sober', () => {
        for (const line of LINES[coach]) expect(line.join(' ')).not.toContain('!');
    });
});

describe('a sentence said another way', () => {
    it('keeps the pieces, the moves and the colour, and agrees with them', () => {
        const said = '<strong>Fg5</strong> met ta tour à l’abri, et cloue sa dame e7 sur son roi e8.';
        expect(wordings(said, 'michel').map(plain)).toEqual([
            'Fg5 met ta tour à l’abri, et cloue sa dame e7 sur son roi e8.',
            'Avec Fg5, ta tour est à l’abri, et sa dame e7 est clouée sur son roi e8.',
            'Fg5 met ta tour à l’abri. Et en plus, sa dame e7 est clouée sur son roi e8.',
        ]);
        expect(wordings('Son fou reprend : <b class="tone-threat">tu perds ta tour contre un pion</b>.', 'vera')[1]).toBe('Qui reprend ? Son fou : <b class="tone-threat">tu perds ta tour contre un pion</b>.');
    });

    it('is left alone when nothing else is known for it', () => {
        expect(wordings('Autre chose.', 'michel')).toEqual(['Autre chose.']);
    });
});

it('draws the short words of a move from its position, always the same', () => {
    const at = { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', uci: 'd2d4' };
    const [first, again, other] = [at, at, { ...at, uci: 'e2e4' }].map((ply) => drawnAt(ply)());
    expect(again).toBe(first);
    expect(other).not.toBe(first);
    for (const drawn of [first!, other!]) expect(drawn >= 0 && drawn < 1).toBe(true);
});

describe.each(COACHES)('a mistake told by %s', (coach) => {
    const told = (context: Context, varied: boolean) => {
        const again = Again.of(servedOf(context), { viewer: context.ply.fen.split(' ')[1] === 'w' ? 'white' : 'black', level: 'debutant', coach, varied });
        return (['why', 'play'] as const).flatMap((question) => again.demonstrate(question)?.beats ?? []);
    };
    const all = Object.values(moments as unknown as Record<string, Context>);

    it('is told on the same boards, in one of the wordings of each sentence', () => {
        let others = 0;
        let sentences = 0;
        for (const context of all) {
            const [plainly, varied] = [told(context, false), told(context, true)];
            expect(varied.map(({ boards, shapes }) => ({ boards, shapes }))).toEqual(plainly.map(({ boards, shapes }) => ({ boards, shapes })));
            varied.forEach(({ phrases }, i) => phrases.forEach((phrase, k) => {
                const known = plainly[i]!.phrases[k]!;
                expect(wordings(known, coach)).toContain(phrase);
                expect(plain(phrase)).not.toMatch(/[{}[\]]|undefined/);
                sentences++;
                if (phrase !== known) others++;
            }));
            expect(varied).toHaveLength(plainly.length);
        }
        // Enough of them for two games not to sound the same.
        expect(others / sentences).toBeGreaterThan(0.2);
    }, 20_000);

    it('keeps its words when one comes back to it', () => {
        for (const context of all.slice(0, 12)) expect(told(context, true)).toEqual(told(context, true));
    }, 20_000);
});
