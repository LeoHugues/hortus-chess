import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { Again, missedIn, type Served } from '../../assets/chess/domain/coach/Again.ts';
import type { Demonstration } from '../../assets/chess/domain/coach/Demonstration.ts';
import type { Moment } from '../../assets/chess/domain/coach/Journey.ts';
import { lessonOf, ruleOf } from '../../assets/chess/domain/coach/Lessons.ts';
import { readMistake } from '../../assets/chess/domain/coach/Mistake.ts';
import { puzzleHints, readPuzzle } from '../../assets/chess/domain/coach/PuzzleCoach.ts';
import { askAgain } from '../../assets/chess/domain/coach/Quiz.ts';
import type { Context } from '../../assets/chess/domain/coach/Reasoning.ts';
import { COACHES, type Voice } from '../../assets/chess/domain/coach/Voice.ts';
import { isError } from '../../assets/chess/domain/Review.ts';
import type { Color } from '../../assets/chess/domain/types.ts';
import { engineOf, heard, puzzleOf } from './again.ts';
import { QUESTIONS, VIEWERS, wrongs } from './answers.ts';
import moments from './fixtures/moments.json';
import { coachOf, LEVELS, moves, phases, plies } from './journeys.ts';

/**
 * A move is explained the same way wherever it is met: at its stop of the review, among « Mes erreurs », in a session, and in
 * a puzzle where the same move is tried. The same cause, the same boards, the same rule. Whether it is true is judged apart
 * (asked-again.test.ts).
 */
vi.mock('../../assets/chess/domain/coach/Reasoning.ts', async (original) => (await import('./again.ts')).once(await original()));

const reference = moments as unknown as Record<string, Context>;
const VOICES = COACHES.flatMap((coach) => LEVELS.map((level) => ({ coach, level })));
const moverOf = (fen: string): Color => (fen.split(' ')[1] === 'w' ? 'white' : 'black');

/** A stop, without what comes of the game around it: its weight among the others, how many times it has happened. */
const told = (moment: Moment | null | undefined): unknown => {
    if (!moment) return null;
    const { gift, turning, times, score, quiz, ...said } = moment;
    return { ...said, quiz: heard(quiz) };
};
/** An answer, without the rule the review ends it with when the move is no stop: here it has a card of its own. */
const shown = (answer: Demonstration | null): unknown => answer && { ...answer, beats: answer.beats.map((beat) => ({ ...beat, phrases: beat.phrases.filter((phrase) => !phrase.startsWith('<em>À retenir')) })) };

describe('the reference game, served again', () => {
    const game = new Chess();
    for (const { san } of plies) game.move(san);
    /** What the server sends (App\Training\MistakeSheet): the game, and four of the moves its review kept. */
    const served = (index: number): Served => {
        const from = Math.max(1, index);
        return { fen: plies[index]!.fen, played: plies[index]!.san, best: plies[index]!.best!, pgn: game.pgn(), ply: index + 1, around: { from, plies: plies.slice(from - 1, index + 2) } };
    };
    const mistakes = (viewer: Color) => plies.flatMap(({ class: cls, fen }, i) => (isError(cls) && cls !== 'inaccuracy' && moverOf(fen) === viewer ? [i] : []));

    it.each(VOICES.flatMap((voice) => VIEWERS.map((viewer) => [voice.coach, voice.level, viewer] as const)))('says what its review says: %s, %s, to %s', (coach, level, viewer) => {
        const review = coachOf(viewer, level, { coach });
        expect(mistakes(viewer).length).toBeGreaterThan(1);
        for (const index of mistakes(viewer)) {
            const where = `${index} ${plies[index]!.san}`;
            const again = Again.of(served(index), { viewer, level, coach });
            const stop = review.moments.find((moment) => moment.index === index);
            expect(again.lesson, where).toBe(review.lessonOf(index) ?? 'subtle');
            if (stop) expect(told(again.moment), where).toEqual(told(stop));
            for (const question of QUESTIONS) expect(shown(again.demonstrate(question)), `${where}, ${question}`).toEqual(shown(review.demonstrate(index, question)));
            const taught = review.commentAt(index)?.taught;
            if (taught) expect(again.moment!.rule, where).toBe(taught);
            // Tried again on the screen of the review, it is the same mistake.
            const there = Again.at(index, plies, moves, phases, { viewer, level, coach });
            expect([told(there.moment), ...QUESTIONS.map((question) => shown(there.demonstrate(question))), heard(there.ask(false))], where).toEqual([told(again.moment), ...QUESTIONS.map((question) => shown(again.demonstrate(question))), heard(again.ask(false))]);
        }
    });
});

/** The same move, tried in a puzzle that asks for the better one. */
describe.each(Object.entries(reference).filter(([, { previous }]) => previous))('in a puzzle: %s', (_, context) => {
    const viewer = moverOf(context.ply.fen);
    const mistake = readMistake(context)!;

    it.each(VOICES)('has the same reason, the same rule: $coach, $level', async ({ coach, level }) => {
        const voice: Voice = { viewer, level, coach, stands: viewer === 'white' ? 'w' : 'b' };
        const search = engineOf(context);
        const puzzle = puzzleOf(context);
        const again = Again.of(missedIn(puzzle, 1, context.ply.uci), { viewer, level, coach });
        await again.prepare(search);
        const tried = await again.judge(context.ply.uci, search);
        expect(tried.holds).toBe(false);
        expect(again.lesson).toBe(lessonOf(mistake) ?? 'subtle');
        expect(tried.moment!.rule).toBe(ruleOf(mistake, voice));
        if (tried.shown) expect(wrongs(tried.shown, context, viewer, level)).toEqual([]);
        if (mistake.cause !== 'chance') return;
        // What there was to find has the same name, the same hints, the same rule, before and after.
        expect(puzzleHints(puzzle, 1, [], voice)).toEqual(askAgain(context, mistake, false, voice)!.hints);
        expect(readPuzzle(puzzle.fen, puzzle.moves, [], level, coach).rule).toBe(ruleOf(mistake, voice));
    });
});
