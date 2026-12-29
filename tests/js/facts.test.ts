import { describe, expect, it } from 'vitest';
import { comment } from '../../assets/chess/domain/coach/Commentary.ts';
import type { Level } from '../../assets/chess/domain/coach/Pedagogy.ts';
import { type Context, type Idea, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { COACHES, type CoachName, frenchMove } from '../../assets/chess/domain/coach/Voice.ts';
import { linesOf } from '../../assets/chess/domain/coaches.ts';
import { moveScenes } from '../../assets/chess/domain/Speech.ts';
import { Chess } from 'chess.js';
import { claimsOf } from './facts.ts';
import goodMoves from './fixtures/good-moves.json';
import moments from './fixtures/moments.json';
import { LEVELS } from './journeys.ts';
import { told } from './vera.ts';

/** The coaches' sentences on the moments of the reference, read back and checked on the board (facts.ts, vera.ts). */
const reference = moments as unknown as Record<string, Context>;
/** Good moves, one or two for each thing there is to say of them. */
const good = goodMoves as unknown as Record<string, Context>;

/** The bubble of a move, without its tags. */
function bubble(context: Context, coach: CoachName, reader: 'w' | 'b', level: Level, ideas: Idea[]): string {
    const { fen, uci } = context.ply;
    const san = frenchMove(new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    const { scenes } = comment(context, { viewer: reader === 'w' ? 'white' : 'black', level, coach }, ideas);
    return moveScenes(linesOf(coach).commentMove(context.ply.class!, san, reader === fen.split(' ')[1], () => 0), scenes).map((scene) => scene.text).join(' ').replace(/<[^>]+>/g, '');
}

const sceneOf = ({ ply, previous }: Context, reader: 'w' | 'b') => ({ fen: ply.fen, uci: ply.uci, previous: previous ? { fen: previous.fen, uci: previous.uci } : null, reader });

describe.each(COACHES.flatMap((coach) => [[coach, 'a mistake', reference, 450], [coach, 'a good move', good, 700]] as const))('what %s says of %s is on the board', (coach, _, all, expected) => {
    let read = 0;

    it.each(Object.keys(all))('%s', (id) => {
        const context = all[id]!;
        const ideas = reason(context);
        for (const reader of ['w', 'b'] as const) for (const level of LEVELS) {
            const said = told(bubble(context, coach, reader, level, ideas));
            const claims = claimsOf(said, sceneOf(context, reader));
            read += claims.length;
            expect(claims.filter((claim) => !claim.holds).map((claim) => claim.text), said).toEqual([]);
        }
    });

    it('is read, for the most part: a new wording has to be added to facts.ts, or to vera.ts', () => {
        expect(read).toBeGreaterThanOrEqual(expected);
    });
});

describe('the reader', () => {
    it.each([
        // Said once, and wrong: the move had just taken that bishop, nothing attacked that knight yet.
        ['capucine-ines/8…gxf6', 'Son fou f6 n’était pas défendu.'],
        ['capucine-leon-2/5…Fa3', 'Ton cavalier f6 était déjà attaqué deux fois et défendu une seule fois.'],
        ['capucine-leon-2/5…Fa3', 'Tu poses ton fou en a3, où son pion c2 le prend (bxa3).'],
        ['ecole-opera/6…Cf6', 'Db3 attaque ton pion b7 et ton pion a7 en même temps.'],
        ['ecole-opera/6…Cf6', 'Il y avait mat en un coup.'],
        ['ecole-opera/6…Cf6', 'Tu pouvais clouer son cavalier b1 sur son roi.'],
    ])('catches what is wrong: %s « %s »', (id, wrong) => {
        const context = reference[id]!;
        const claims = claimsOf(wrong, sceneOf(context, context.ply.fen.split(' ')[1] as 'w' | 'b'));
        expect(claims.map((claim) => claim.holds)).toContain(false);
    });
});
