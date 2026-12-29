import { describe, expect, it } from 'vitest';
import { comment } from '../../assets/chess/domain/coach/Commentary.ts';
import { type Context, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { frenchMove } from '../../assets/chess/domain/coach/Voice.ts';
import { commentMove } from '../../assets/chess/domain/Michel.ts';
import { moveScenes } from '../../assets/chess/domain/Speech.ts';
import { Chess } from 'chess.js';
import { claimsOf } from './facts.ts';
import goodMoves from './fixtures/good-moves.json';
import moments from './fixtures/moments.json';
import { LEVELS } from './journeys.ts';

/** Michel's sentences on the moments of the reference, read back and checked on the board (facts.ts). */
const reference = moments as unknown as Record<string, Context>;
/** Good moves, one or two for each thing he says of them. */
const good = goodMoves as unknown as Record<string, Context>;

const sceneOf = ({ ply, previous }: Context, reader: 'w' | 'b') => ({ fen: ply.fen, uci: ply.uci, previous: previous ? { fen: previous.fen, uci: previous.uci } : null, reader });

describe.each([['a mistake', reference, 450], ['a good move', good, 700]] as const)('what Michel says of %s is on the board', (_, all, expected) => {
    let read = 0;

    it.each(Object.keys(all))('%s', (id) => {
        const context = all[id]!;
        const mover = context.ply.fen.split(' ')[1] as 'w' | 'b';
        const san = frenchMove(new Chess(context.ply.fen).move({ from: context.ply.uci.slice(0, 2), to: context.ply.uci.slice(2, 4), promotion: context.ply.uci[4] }).san);
        const ideas = reason(context);
        for (const reader of ['w', 'b'] as const) for (const level of LEVELS) {
            const { scenes } = comment(context, { viewer: reader === 'w' ? 'white' : 'black', level }, ideas);
            const said = moveScenes(commentMove(context.ply.class!, san, reader === mover, () => 0), scenes).map((scene) => scene.text).join(' ').replace(/<[^>]+>/g, '');
            const claims = claimsOf(said, sceneOf(context, reader));
            read += claims.length;
            expect(claims.filter((claim) => !claim.holds).map((claim) => claim.text), said).toEqual([]);
        }
    });

    it('is read, for the most part: a new wording has to be added to facts.ts', () => {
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
