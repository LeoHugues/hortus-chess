import { describe, expect, it } from 'vitest';
import { comment } from '../../assets/chess/domain/coach/Commentary.ts';
import { demonstrate } from '../../assets/chess/domain/coach/Demonstration.ts';
import { playNodes } from '../../assets/chess/domain/coach/Line.ts';
import { readMistake } from '../../assets/chess/domain/coach/Mistake.ts';
import { type Level, LEVELS } from '../../assets/chess/domain/coach/Pedagogy.ts';
import { type Context, type Idea, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { WORTH } from '../../assets/chess/domain/coach/Toll.ts';
import { frenchMove } from '../../assets/chess/domain/coach/Voice.ts';
import { outcomeText } from '../../assets/chess/domain/coach/Words.ts';
import { moveScenes } from '../../assets/chess/domain/Michel.ts';
import type { Color } from '../../assets/chess/domain/types.ts';
import moments from './fixtures/moments.json';
import { REASONS } from './reasons.ts';

/**
 * Why a move is a mistake: Michel's answer against a coach's (reasons.ts), on eighty-four moments: the cause, the pieces, the
 * moves; and what must hold for every sentence, whoever reads it.
 */
const reference = moments as unknown as Record<string, Context>;
const ids = Object.keys(REASONS);
const plain = (html: string) => html.replace(/<[^>]+>/g, '');
const played = (context: Context) => playNodes(context.ply.fen, [context.ply.uci])[0]!.move.after;
const mover = (context: Context): Color => (context.ply.fen.split(' ')[1] === 'w' ? 'white' : 'black');
const against = (color: Color): Color => (color === 'white' ? 'black' : 'white');
/** The material of a side minus the other's, counted on the board itself. */
const ahead = (fen: string, side: 'w' | 'b') => [...fen.split(' ')[0]!].reduce((sum, c) => {
    const role = c.toLowerCase() as keyof typeof WORTH;
    return role in WORTH ? sum + ((c === role) === (side === 'b') ? 1 : -1) * WORTH[role] : sum;
}, 0);

/** What the bubble says of the move, to one of the players. `ideas`: the move's own, worked out once. */
function bubble(context: Context, ideas: Idea[], viewer: Color, level: Level = 'debutant'): string {
    const { scenes } = comment(context, { viewer, level }, ideas);
    const { best } = context.ply.evidence ?? {};
    const [san, better] = [context.ply.uci, best?.moves[0]].map((uci) => (uci ? frenchMove(playNodes(context.ply.fen, [uci])[0]!.move.san) : null));
    return moveScenes(context.ply.class!, san!, better ? { uci: best!.moves[0]!, san: better } : null, viewer === mover(context), context.ply.fen, scenes, () => 0).map((scene) => scene.text).join(' ');
}

describe('the reference', () => {
    it('has a reason for every moment, and a moment for every reason', () => {
        expect(ids.sort()).toEqual(Object.keys(reference).sort());
    });
});

describe.each(ids)('%s', (id) => {
    const context = reference[id]!;
    const expected = REASONS[id]!;
    const mistake = readMistake(context)!;
    const ideas = reason(context);
    const said = plain(bubble(context, ideas, mover(context)));
    const after = played(context);

    it('finds the reason a coach gives', () => {
        expect(expected.causes).toContain(mistake.cause);
        const { blow } = mistake;
        const squares = [mistake.moved.square, mistake.from, ...(blow ? [...blow.targets.map((t) => t.square), ...(blow.marks ?? []), blow.striker.square, blow.through?.square] : [])];
        // Another accepted cause may be about other pieces.
        if (mistake.cause === expected.causes[0]) for (const square of expected.pieces ?? []) expect(squares).toContain(square);
    });

    it('says it with the moves and the pieces', () => {
        if (mistake.cause !== expected.causes[0]) return;
        for (const names of expected.names ?? []) {
            const either = typeof names === 'string' ? [names] : names;
            expect(either.some((san) => said.includes(san)), `${said} : ${either.join(' ou ')}`).toBe(true);
        }
        if (expected.says) expect(said).toMatch(expected.says);
    });

    it('shows only moves that can be played', () => {
        for (const line of [mistake.blow?.line, mistake.remedy?.line]) {
            if (line) expect(playNodes(line.fen, line.moves).map((n) => n.move.lan)).toEqual(line.moves);
        }
        // The line is the one the board shows: the answer to the move, or what should have been played instead of it.
        const { blow } = mistake;
        if (blow) expect(blow.line.fen).toBe(mistake.cause === 'chance' ? context.ply.fen : after);
    });

    // « Meilleur » and « Expliquer »: the lines played out on the board.
    const plies = [context.previous, context.ply].filter((ply) => !!ply);
    const at = plies.length - 1;

    it('plays out the line it tells, up to the gain it announces', () => {
        const shown = demonstrate(plies, at, 'explain', true, mistake);
        // Nothing to play once the game is over: a stalemate.
        if (!shown) return expect(mistake.drawn).toBeDefined();
        const missed = mistake.cause === 'chance';
        expect([shown.kind, shown.from]).toEqual(missed ? ['chance', at] : ['explain', at + 1]);
        const line = playNodes(missed ? context.ply.fen : after, shown.moves);
        expect(line.map((n) => n.move.lan)).toEqual(shown.moves);
        const { blow } = mistake;
        if (!blow) return;
        expect(shown.moves.slice(0, blow.line.moves.length)).toEqual(blow.line.moves.slice(0, shown.moves.length));
        if (!blow.toll) return;
        // Counted on the board, from the position the player had, or from before the capture that is taken back.
        const back = context.previous && ahead(context.previous.fen, 'w') !== ahead(context.ply.fen, 'w') && context.previous.uci.slice(2, 4) === (missed ? shown.moves[0]! : context.ply.uci).slice(2, 4);
        const gain = ahead(line.at(-1)!.move.after, blow.by) - ahead(back ? context.previous!.fen : context.ply.fen, blow.by);
        const worth = (roles: ReadonlyArray<keyof typeof WORTH>) => roles.reduce((sum, role) => sum + WORTH[role], 0);
        expect(gain, `${said} — ${line.map((n) => frenchMove(n.move.san)).join(' ')}`).toBeCloseTo(worth(blow.toll.lost) - worth(blow.toll.won));
        // And the same words for it in the bubble and at the end of the line.
        const loser: Color = blow.by === 'w' ? 'black' : 'white';
        const cost = plain(bubble(context, ideas, loser)).match(/Tu perds ([^.]+)\./)?.[1];
        if (cost) expect(plain(outcomeText(shown.outcome!, { viewer: loser, level: 'debutant' }))).toContain(`tu perds ${cost}`);
    });

    it('shows the reader the move to play: a better one, or the answer to the opponent’s mistake', () => {
        const { best, reply } = context.ply.evidence!;
        const mine = demonstrate(plies, at, 'best', true, mistake);
        expect([mine?.from, mine?.moves[0]]).toEqual(best!.moves[0] === context.ply.uci ? [at + 1, reply!.moves[0]] : [at, best!.moves[0]]);
        const answer = demonstrate(plies, at, 'best', false, mistake);
        if (!answer) return expect(mistake.drawn).toBeDefined();
        expect([answer.from, answer.moves[0]]).toEqual([at + 1, reply!.moves[0]]);
        for (const [fen, moves] of [[mine!.from === at ? context.ply.fen : after, mine!.moves], [after, answer.moves]] as const) {
            expect(playNodes(fen, moves).map((n) => n.move.lan)).toEqual(moves);
        }
    });

    it('speaks plainly to both players, at every level', () => {
        // The answer found, or not.
        const found = reason({ ...context, next: context.ply.evidence?.reply?.moves[0] ?? null });
        const texts = LEVELS.flatMap((level) => [bubble(context, ideas, mover(context), level), bubble(context, ideas, against(mover(context)), level), bubble(context, found, against(mover(context)), level)]);
        for (const words of texts.map(plain)) {
            expect(words.length).toBeGreaterThan(0);
            expect(words).not.toMatch(/moteur|finesse|bout de la suite|coup attendu|undefined|\bnull\b|\bNaN\b/i);
            // « Il fallait » says what for, never a move alone.
            expect(words).not.toMatch(/Il fallait [A-Za-z0-9+#=-]+\./);
            expect(words).not.toMatch(/ {2}| \.|\.\.|: :/);
            for (const sentence of words.split(/(?<=[.!?]) /)) expect(sentence.length, sentence).toBeLessThanOrEqual(130);
        }
    });
});
