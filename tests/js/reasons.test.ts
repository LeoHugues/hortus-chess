import { describe, expect, it } from 'vitest';
import { comment } from '../../assets/chess/domain/coach/Commentary.ts';
import { demonstrate, type Demonstration, type Question } from '../../assets/chess/domain/coach/Demonstration.ts';
import { playNodes } from '../../assets/chess/domain/coach/Line.ts';
import { readMistake } from '../../assets/chess/domain/coach/Mistake.ts';
import { type Level, LEVELS } from '../../assets/chess/domain/coach/Pedagogy.ts';
import { type Context, type Idea, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { COACHES, type CoachName, frenchMove } from '../../assets/chess/domain/coach/Voice.ts';
import { linesOf } from '../../assets/chess/domain/coaches.ts';
import { moveScenes } from '../../assets/chess/domain/Speech.ts';
import type { Color } from '../../assets/chess/domain/types.ts';
import { plain, played, QUESTIONS, sentencesOf } from './answers.ts';
import moments from './fixtures/moments.json';
import { REASONS } from './reasons.ts';

/**
 * Why a move is a mistake: the answer of Michel and of Véra against a real coach's (reasons.ts), on eighty-seven moments: the
 * cause, the pieces, the moves; and what must hold for every sentence, whoever says it and whoever reads it.
 */
const reference = moments as unknown as Record<string, Context>;
const ids = Object.keys(REASONS);
const playedOf = (context: Context) => playNodes(context.ply.fen, [context.ply.uci])[0]!.move.after;
const mover = (context: Context): Color => (context.ply.fen.split(' ')[1] === 'w' ? 'white' : 'black');
const against = (color: Color): Color => (color === 'white' ? 'black' : 'white');

/** What the bubble says of the move, to one of the players. `ideas`: the move's own, worked out once. */
function bubble(context: Context, ideas: Idea[], viewer: Color, coach: CoachName, level: Level = 'debutant'): string {
    const { scenes } = comment(context, { viewer, level, coach }, ideas);
    const san = frenchMove(playNodes(context.ply.fen, [context.ply.uci])[0]!.move.san);
    return plain(moveScenes(linesOf(coach).commentMove(context.ply.class!, san, viewer === mover(context), () => 0), scenes).map((scene) => scene.text).join(' '));
}

const answer = (context: Context, ideas: Idea[], question: Question, viewer: Color, coach: CoachName = 'michel', level: Level = 'debutant'): Demonstration | null => demonstrate(context, ideas, question, { viewer, level, coach });

const answered = (shown: Demonstration | null): string[] => (shown ? sentencesOf(shown) : []);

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
    const me = mover(context);
    const [why, play] = QUESTIONS.map((question) => answer(context, ideas, question, me));
    /** All that is said to the one who made it: the bubble, « Pourquoi ? », « Que jouer ? ». */
    const said = (coach: CoachName): string => [bubble(context, ideas, me, coach), ...QUESTIONS.flatMap((question) => answered(answer(context, ideas, question, me, coach)))].join(' ');
    const after = playedOf(context);

    it('finds the reason a coach gives', () => {
        expect(expected.causes).toContain(mistake.cause);
        const { blow } = mistake;
        const squares = [mistake.moved.square, mistake.from, ...(blow ? [...blow.targets.map((t) => t.square), ...(blow.marks ?? []), blow.striker.square, blow.through?.square] : [])];
        // Another accepted cause may be about other pieces.
        if (mistake.cause === expected.causes[0]) for (const square of expected.pieces ?? []) expect(squares).toContain(square);
    });

    it.each(COACHES)('says it with the moves and the pieces: %s', (coach) => {
        if (mistake.cause !== expected.causes[0]) return;
        for (const names of expected.names ?? []) {
            const either = typeof names === 'string' ? [names] : names;
            expect(either.some((san) => said(coach).includes(san)), `${said(coach)} : ${either.join(' ou ')}`).toBe(true);
        }
        if (expected.says) expect(said(coach)).toMatch(expected.says);
    });

    it('shows only moves that can be played', () => {
        for (const line of [mistake.blow?.line, mistake.remedy?.line]) {
            if (line) expect(playNodes(line.fen, line.moves).map((n) => n.move.lan)).toEqual(line.moves);
        }
        // The line is the one the board shows: the answer to the move, or what should have been played instead of it.
        const { blow } = mistake;
        if (blow) expect(blow.line.fen).toBe(mistake.cause === 'chance' ? context.ply.fen : after);
    });

    it('plays it out on the board it is about', () => {
        // Nothing to play once the game is over: a stalemate.
        if (mistake.drawn) return expect(why!.about).toBe('move');
        const first = (shown: Demonstration | null | undefined) => (shown ? played(shown)[0] : undefined);
        // A chance missed is shown where it was, before the move; a mistake, by the answer to it.
        if (why) expect([why.about, first(why)?.before]).toEqual(mistake.cause === 'chance' ? ['chance', context.ply.fen] : ['move', after]);
        const { best, reply } = context.ply.evidence!;
        // What to play: the better move to the one who erred, the answer to the other.
        expect([first(play)?.before, first(play)?.lan]).toEqual(best!.moves[0] === context.ply.uci ? [after, reply!.moves[0]] : [context.ply.fen, best!.moves[0]]);
        const theirs = first(answer(context, ideas, 'play', against(me)));
        expect([theirs?.before, theirs?.lan]).toEqual([after, reply!.moves[0]]);
    });

    it.each(COACHES)('speaks plainly to both players, at every level: %s', (coach) => {
        // The answer found, or not.
        const found = reason({ ...context, next: context.ply.evidence?.reply?.moves[0] ?? null });
        const heard = (level: Level, viewer: Color, all: Idea[]) => [
            bubble(context, all, viewer, coach, level),
            ...QUESTIONS.map((question) => answered(answer(context, all, question, viewer, coach, level)).join(' ')).filter(Boolean),
        ];
        const texts = LEVELS.flatMap((level) => [...heard(level, me, ideas), ...heard(level, against(me), ideas), ...heard(level, against(me), found)]);
        for (const words of texts) {
            expect(words.length).toBeGreaterThan(0);
            expect(words).not.toMatch(/moteur|finesse|bout de la suite|coup attendu|undefined|\bnull\b|\bNaN\b/i);
            // « Il fallait » says what for, never a move alone.
            expect(words).not.toMatch(/Il fallait [A-Za-z0-9+#=-]+\./);
            expect(words).not.toMatch(/ {2}| \.|\.\.|: :/);
            for (const sentence of words.split(/(?<=[.!?]) /)) expect(sentence.length, sentence).toBeLessThanOrEqual(130);
        }
    });
});
