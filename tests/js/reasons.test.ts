import { describe, expect, it } from 'vitest';
import { comment } from '../../assets/chess/domain/coach/Commentary.ts';
import { playNodes } from '../../assets/chess/domain/coach/Line.ts';
import { readMistake } from '../../assets/chess/domain/coach/Mistake.ts';
import { type Level, LEVELS } from '../../assets/chess/domain/coach/Pedagogy.ts';
import { type Context, type Idea, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { frenchMove } from '../../assets/chess/domain/coach/Voice.ts';
import { moveExplanation } from '../../assets/chess/domain/Michel.ts';
import type { Color } from '../../assets/chess/domain/types.ts';
import moments from './fixtures/moments.json';
import { REASONS } from './reasons.ts';

/**
 * Why a move is a mistake: Michel's answer against a coach's (reasons.ts), on seventy moments: the cause, the pieces, the
 * moves; and what must hold for every sentence, whoever reads it.
 */
const scenes = moments as unknown as Record<string, Context>;
const ids = Object.keys(REASONS);
const plain = (html: string) => html.replace(/<[^>]+>/g, '');
const mover = (context: Context): Color => (context.ply.fen.split(' ')[1] === 'w' ? 'white' : 'black');
const against = (color: Color): Color => (color === 'white' ? 'black' : 'white');

/** What the bubble says of the move, to one of the players. `ideas`: the move's own, worked out once. */
function bubble(context: Context, ideas: Idea[], viewer: Color, level: Level = 'debutant'): string {
    const { phrases } = comment(context, { viewer, level }, ideas);
    const { best } = context.ply.evidence ?? {};
    const [san, better] = [context.ply.uci, best?.moves[0]].map((uci) => (uci ? frenchMove(playNodes(context.ply.fen, [uci])[0]!.move.san) : null));
    return moveExplanation(context.ply.class!, san!, better ?? null, viewer === mover(context), phrases, () => 0).text;
}

describe('the reference', () => {
    it('has a reason for every moment, and a moment for every reason', () => {
        expect(ids.sort()).toEqual(Object.keys(scenes).sort());
    });
});

describe.each(ids)('%s', (id) => {
    const context = scenes[id]!;
    const expected = REASONS[id]!;
    const mistake = readMistake(context)!;
    const ideas = reason(context);
    const said = plain(bubble(context, ideas, mover(context)));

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
        const after = playNodes(context.ply.fen, [context.ply.uci])[0]!.move.after;
        if (blow) expect(blow.line.fen).toBe(mistake.cause === 'chance' ? context.ply.fen : after);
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
