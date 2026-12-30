import { describe, expect, it } from 'vitest';
import { play } from '../../assets/chess/domain/board/Legal.ts';
import { Again, missedIn, type Served, type Tried } from '../../assets/chess/domain/coach/Again.ts';
import type { LineSearch } from '../../assets/chess/domain/coach/Evidence.ts';
import type { Context } from '../../assets/chess/domain/coach/Reasoning.ts';
import { asAnswer } from '../../assets/chess/domain/Review.ts';
import { engineOf, servedOf } from './again.ts';
import { plain } from './answers.ts';
import moments from './fixtures/moments.json';
import puzzles from './fixtures/puzzles.json';

/** What comes of a move tried in place of a mistake, or in a puzzle: the engine says whether it holds, the coach says why. */
const reference = moments as unknown as Record<string, Context>;
/** 1. e4 e5 2. Cf3 d6 3. d4 Fg4 4. dxe5 Fxf3 5. Dxf3 dxe5 6. Fc4: White threatens mate on f7; Black played 6… Cf6, best was 6… Df6. */
const OPERA = reference['ecole-opera/6…Cf6']!;

/** The lines its review kept, and those of the moves tried here: from the point of view of the side to move, as the engine has them. */
function knowing(lines: Record<string, { pv: string[]; cp?: number; mate?: number }>, context = OPERA): LineSearch {
    const kept = engineOf(context);
    return async (fen, limits) => {
        const line = lines[fen.split(' ').slice(0, 2).join(' ')];
        return line ? { pv: line.pv, cp: line.cp ?? null, mate: line.mate ?? null } : kept(fen, limits);
    };
}
const again = (served: Served = servedOf(OPERA)) => Again.of(served, { viewer: 'black', level: 'intermediaire', coach: 'michel' });
const said = ({ shown }: Tried): string => (shown?.beats ?? []).map(({ phrases }) => plain(phrases.join(' '))).join(' ');

describe('a move tried in place of a mistake', () => {
    it('is right when it is the engine’s, and told as « Que jouer ? » tells it', async () => {
        const position = again();
        const tried = await position.judge('d8f6', knowing({}));
        expect(tried).toMatchObject({ holds: true });
        expect(tried.shown).toEqual(position.demonstrate('play'));
    });

    it('shows what the move of the game allowed when it is played again', async () => {
        const position = again();
        const tried = await position.judge('g8f6', knowing({}));
        expect(tried).toMatchObject({ holds: false, moment: { lesson: position.moment!.lesson, rule: position.moment!.rule } });
        expect(tried.shown).toEqual(position.demonstrate('why'));
    });

    it('is right when it is nearly as good', async () => {
        const tried = await again().judge('d8d7', knowing({ 'rn2kbnr/pppq1ppp/8/4p3/2B1P3/5Q2/PPP2PPP/RNB1K2R w': { pv: ['f3b3', 'c7c6'], cp: 136 } }));
        expect(tried.holds).toBe(true);
    });

    it('has its own reason when it is another mistake', async () => {
        const tried = await again().judge('h7h6', knowing({ 'rn1qkbnr/ppp2pp1/7p/4p3/2B1P3/5Q2/PPP2PPP/RNB1K2R w': { pv: ['f3f7'], mate: 1 } }));
        expect(tried).toMatchObject({ holds: false, worth: { cp: null, mate: 1 } });
        expect(said(tried)).toContain('Dxf7#');
        expect(tried.moment!.rule).not.toBe(again().moment!.rule);
    });

    it('is right when it mates, whatever the move to find', async () => {
        const mate = reference['ecole-mat-manque/1.h3']!;
        const position = again({ ...servedOf(mate), best: 'g1f1', around: null });
        expect(await position.judge('a1a8', async () => null)).toMatchObject({ holds: true });
    });

    it('is not judged without the engine: never right by mistake', async () => {
        expect(await again().judge('b8c6', async () => null)).toEqual({ holds: false, shown: null, moment: null });
    });

    it('gives nothing away when the chance is only left again', async () => {
        // 1. Ta8# was there; 1. Tb1 loses nothing, and lets him make room for his king.
        const mate = reference['ecole-mat-manque/1.h3']!;
        const position = Again.of(servedOf(mate), { viewer: 'white', level: 'debutant', coach: 'michel' });
        const tried = await position.judge('a1b1', knowing({ '6k1/5ppp/8/8/8/8/5PPP/1R4K1 b': { pv: ['g7g6', 'b1b8', 'g8g7'], cp: -590 } }, mate));
        expect(tried).toMatchObject({ holds: false, shown: null, moment: { kind: 'chance' }, worth: { cp: 590 } });
        // Where to look is said in its place (ui/Telling.ts), not the move.
        expect(position.ask(false)!.wrong('a1b1')).not.toMatch(/Ta8/);
    });

    it('says what is lost on top of the chance, and still not the chance', async () => {
        // 6… bxc4 took a bishop; 6… g6 leaves it there, and his pawn e5 takes the knight f6.
        const bishop = reference['capucine-leon/6…Ch5']!;
        const position = Again.of(servedOf(bishop), { viewer: 'black', level: 'debutant', coach: 'michel' });
        expect(position.moment).toMatchObject({ kind: 'chance' });
        const { after } = play(bishop.ply.fen, 'g7g6')!;
        const tried = await position.judge('g7g6', knowing({ [after.split(' ').slice(0, 2).join(' ')]: { pv: ['e5f6', 'd8f6'], cp: 420 } }, bishop));
        expect(tried).toMatchObject({ holds: false, moment: { kind: 'fault' } });
        expect(said(tried)).toMatch(/prend ton cavalier/);
        expect(said(tried)).not.toMatch(/bxc4|son fou/);
    });
});

describe('a wrong move of a puzzle', () => {
    const { fen, moves } = { fen: puzzles['1NxIN'].fen, moves: puzzles['1NxIN'].moves.split(' ') };

    it('is served as a mistake would be: the position, what led to it, the rest of the solution', () => {
        const first = missedIn({ fen, moves }, 1, 'd7c6');
        expect(first).toMatchObject({ best: moves[1], pgn: null, around: null, previous: { before: fen, lan: moves[0] }, solution: moves.slice(1), given: true });
        const third = missedIn({ fen, moves }, 3, 'f6g4');
        expect(third).toMatchObject({ best: moves[3], solution: moves.slice(3), given: false });
        expect(third.previous!.lan).toBe(moves[2]);
        // The position is the one the player sees.
        expect(third.fen.split(' ')[1]).toBe('b');
    });
});

describe('asAnswer', () => {
    it.each([
        ['what he has just given is given back', 'blunder', { before: 80, after: 55, given: 55 }, 'miss'],
        ['worse than before he erred', 'blunder', { before: 80, after: 40, given: 55 }, 'blunder'],
        ['he had given nothing', 'mistake', { before: 60, after: 48, given: 55 }, 'mistake'],
        ['no mistake at all', 'good', { before: 80, after: 77, given: 55 }, 'good'],
    ] as const)('%s: %s', (_, cls, chances, expected) => {
        expect(asAnswer(cls, chances)).toBe(expected);
    });
});
