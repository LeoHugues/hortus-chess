import { describe, expect, it } from 'vitest';
import { type Cause, lessonOf } from '../../assets/chess/domain/coach/Causes.ts';
import { comment } from '../../assets/chess/domain/coach/Commentary.ts';
import { demonstrate } from '../../assets/chess/domain/coach/Demonstration.ts';
import { LEVELS } from '../../assets/chess/domain/coach/Pedagogy.ts';
import { PlainCoach } from '../../assets/chess/domain/coach/PlainCoach.ts';
import { hintOf, MEANING, readPuzzle } from '../../assets/chess/domain/coach/PuzzleCoach.ts';
import { type Context, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { explainBest, explainWrong } from '../../assets/chess/domain/coach/Refutation.ts';
import { FINDS, SLIPS, told as saidAt } from '../../assets/chess/domain/coach/Rules.ts';
import { COACHES, type CoachName } from '../../assets/chess/domain/coach/Voice.ts';
import { type Lines, linesOf } from '../../assets/chess/domain/coaches.ts';
import type { MoveClass } from '../../assets/chess/domain/Review.ts';
import type { Line, PuzzleStreak, Random } from '../../assets/chess/domain/Speech.ts';
import { plain, QUESTIONS, VIEWERS } from './answers.ts';
import goodMoves from './fixtures/good-moves.json';
import moments from './fixtures/moments.json';
import { plies, stopOf } from './journeys.ts';
import { shown, stated, told } from './vera.ts';

/**
 * The two coaches say the same things, each in their own way: every reason has its words in both voices, on the same boards,
 * with the same drawings and at the same moments. Whether the words are true is not judged here, but on the board, for the
 * one as for the other (facts.test.ts, answers.test.ts, stops.test.ts).
 */
const both = <T>(say: (coach: CoachName) => T): [T, T] => [say('michel'), say('vera')];
/** Two words that no coach would say otherwise. */
const SHARED = ['Échec et mat'];
/** Véra never shouts. */
const quiet = (said: string) => expect(said).not.toContain('!');

/** Every cause there is: a new one does not compile until it is written here, and fails until both have their words for it. */
const CAUSES = Object.keys({
    mate: 1, wasted: 1, enPrise: 1, exchange: 1, threat: 1, guard: 1, pinned: 1, double: 1, trapped: 1, king: 1, time: 1, endgame: 1, chance: 1,
} satisfies Record<Exclude<Cause, 'subtle'>, 1>) as Cause[];

describe('a reason has its words in both voices', () => {
    it.each(CAUSES)('a cause: %s', (cause) => {
        for (const fault of [undefined, 'left']) {
            const [michel, vera] = both((coach) => lessonOf({ cause, ...(fault ? { fault } : {}) }, { coach })!);
            expect(vera).toMatch(/^\p{Lu}.+[.?]$/u);
            expect(vera).not.toBe(michel);
        }
    });

    it('the ones a game is told by: a title, a rule, for each and at every level', () => {
        for (const tables of [SLIPS, FINDS]) {
            expect(Object.keys(tables.vera)).toEqual(Object.keys(tables.michel));
            for (const [reason, words] of Object.entries(tables.michel)) for (const [part, michel] of Object.entries(words)) for (const level of LEVELS) {
                const vera = saidAt((tables.vera as Record<string, Record<string, typeof michel>>)[reason]![part]!, level);
                if (!SHARED.includes(vera)) expect(vera, `${reason}, ${part}, ${level}`).not.toBe(saidAt(michel, level));
                quiet(vera);
            }
        }
    });

    it('the idea of a puzzle', () => {
        for (const theme of Object.keys(MEANING)) {
            const [michel, vera] = both((coach) => hintOf(theme, coach));
            expect(vera?.mood).toBe(michel?.mood);
            if (vera) expect(vera.text, theme).not.toBe(michel!.text);
        }
    });
});

/** What is said, to compare: all that is not words has to be the same. */
const WORDS = new Set(['phrases', 'text', 'title', 'teaser', 'lesson', 'remedy', 'rule', 'taught']);
const frame = (said: unknown): string => JSON.stringify(said, (key, value: unknown) => (WORDS.has(key) ? typeof value === 'string' || value === null ? !!value : true : value));
const wordsOf = (said: unknown): string[] => {
    const found: string[] = [];
    JSON.stringify(said, (key, value: unknown) => {
        if (WORDS.has(key)) found.push(...[value].flat().filter((text) => typeof text === 'string').map(plain));
        return value;
    });
    return found;
};

describe.each([['a mistake', moments, 0], ['a good move', goodMoves, 5]] as const)('the same is said of %s, in other words', (_, fixtures, most) => {
    const all = fixtures as unknown as Record<string, Context>;
    let alike = 0;

    it.each(Object.keys(all))('%s', (id) => {
        const context = all[id]!;
        const ideas = reason(context);
        const stands = context.ply.fen.split(' ')[1] as 'w' | 'b';
        const heard: Record<CoachName, string[]> = { michel: [], vera: [] };
        const compared = (what: string, turn: (text: string) => string, say: (coach: CoachName) => unknown): void => {
            const said = both(say);
            expect(frame(said[1]), what).toBe(frame(said[0]));
            said.forEach((words, i) => heard[COACHES[i]!].push(...wordsOf(words)));
            // What Michel says goes through the table untouched: it only turns Véra's questions round.
            for (const text of wordsOf(said[0])) expect(turn(text)).toBe(text);
        };
        for (const level of LEVELS) {
            for (const viewer of VIEWERS) {
                compared(`${level}, ${viewer}`, told, (coach) => {
                    const { scenes, taught } = comment(context, { viewer, level, coach }, ideas);
                    return { scenes, taught };
                });
                for (const question of QUESTIONS) compared(`${level}, ${viewer}, ${question}`, shown, (coach) => demonstrate(context, ideas, question, { viewer, level, coach, stands }));
            }
            compared(`${level}, l’arrêt`, stated, (coach) => stopOf(context, level, coach)?.moment);
        }
        heard.vera.forEach(quiet);
        if (heard.michel.join(' ') === heard.vera.join(' ')) alike++;
    });

    it('a move that speaks for itself may be told in the same words, what has to be explained never is', () => {
        expect(alike).toBeLessThanOrEqual(most);
    });
});

describe('where there is no review to read', () => {
    /** The words of both, the frame being the same. */
    const compared = (say: (coach: CoachName) => unknown): [string, string] => {
        const said = both(say);
        expect(frame(said[1])).toBe(frame(said[0]));
        const [michel, vera] = said.map((words) => wordsOf(words).join(' ')) as [string, string];
        quiet(vera);
        return [michel, vera];
    };

    it('a puzzle: why a move is not the one, why the right one is, and the line read step by step', () => {
        const heard = Object.values(moments as unknown as Record<string, Context>).flatMap(({ ply, previous }) => {
            const { best, reply } = ply.evidence!;
            const before = previous ? { fen: previous.fen, uci: previous.uci } : null;
            const theirs = ply.fen.split(' ')[1] === 'w' ? -1 : 1;
            const answer = { pv: reply?.moves ?? [], cp: reply?.cp == null ? null : theirs * reply.cp, mate: reply?.mate == null ? null : theirs * reply.mate };
            return [
                compared((coach) => explainWrong(ply.fen, ply.uci, answer, coach)),
                compared((coach) => explainBest(ply.fen, best!.moves, before, coach)),
                ...(before ? LEVELS.map((level) => compared((coach) => readPuzzle(before.fen, [before.uci, ...best!.moves.slice(0, 3)], [], level, coach))) : []),
            ];
        });
        // « Td8# : c’est mat. » is said the same way by both.
        expect(heard.filter(([michel, vera]) => michel === vera).length / heard.length).toBeLessThan(0.1);
    });

    it('a review made before the engine’s lines were kept', () => {
        const moves = plies.map(({ fen, uci }) => ({ before: fen, lan: uci }));
        const [michel, vera] = [...VIEWERS, null].flatMap((viewer) => plies.flatMap((_, index) => QUESTIONS.map((question) => compared((coach) => new PlainCoach(plies, moves, viewer, coach).demonstrate(index, question)))))
            .reduce(([a, b], [c, d]) => [a + c, b + d]);
        expect(vera).not.toBe(michel);
    });
});

// —— Everyday ——

const CLASSES: readonly MoveClass[] = ['great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder', 'forced'];
const STREAK: PuzzleStreak = { current: 10, best: 10, record: false, milestone: false, broken: 0, counted: true };
const RESULTS = ['win', 'loss', 'draw'] as const;

/** Each of their lines, in every case it has words of its own for: a new one does not compile until it is written here. */
const SAID: { [Name in keyof Lines]: (lines: Lines, random: Random) => ReadonlyArray<Line | string | null> } = {
    NAME: ({ NAME }) => [NAME],
    advice: ({ advice }) => [8, 21, 3].map((hour) => advice('On joue ?', 'happy', { hour, name: 'Léa' })),
    TIPS: ({ TIPS }) => TIPS,
    tip: ({ tip }, random) => [tip(random)],
    puzzleStart: ({ puzzleStart }, random) => [puzzleStart(random)],
    puzzleCorrect: ({ puzzleCorrect }, random) => [puzzleCorrect(random)],
    puzzleWrong: ({ puzzleWrong }, random) => [puzzleWrong(random)],
    puzzleSolved: ({ puzzleSolved }, random) => [puzzleSolved(true, random), puzzleSolved(false, random)],
    puzzleStreakLine: ({ puzzleStreakLine }) => [STREAK, { ...STREAK, milestone: true }, { ...STREAK, record: true }, { ...STREAK, milestone: true, record: true }, { ...STREAK, broken: 7 }].map(puzzleStreakLine),
    puzzleHint: ({ puzzleHint }) => [puzzleHint(1), puzzleHint(2)],
    puzzleSolution: ({ puzzleSolution }) => [puzzleSolution()],
    puzzleAgain: ({ puzzleAgain }, random) => [puzzleAgain(true, random), puzzleAgain(false, random)],
    puzzleRetry: ({ puzzleRetry }) => [puzzleRetry()],
    mistakeStart: ({ mistakeStart }, random) => [mistakeStart('Tim', 'Cf3', random), mistakeStart('Tim', 'Cf3', random, 'Léa')],
    mistakeChecking: ({ mistakeChecking }) => [mistakeChecking()],
    mistakeFound: ({ mistakeFound }) => [mistakeFound(true, false), mistakeFound(false, false, 7), mistakeFound(true, true), mistakeFound(true, false, 3)],
    mistakeAnswer: ({ mistakeAnswer }) => [mistakeAnswer('Cf3')],
    rushStart: ({ rushStart }, random) => [rushStart(3, random)],
    rushSolved: ({ rushSolved }, random) => [rushSolved(1, 1, random), rushSolved(5, 5, random), rushSolved(7, 2, random)],
    rushWrong: ({ rushWrong }) => [rushWrong(1, 3), rushWrong(2, 3), rushWrong(3, 3)],
    rushEnd: ({ rushEnd }) => [rushEnd(12, true), rushEnd(24, false), rushEnd(12, false), rushEnd(3, false)],
    gameOver: ({ gameOver }, random) => RESULTS.map((result) => gameOver(result, random)),
    gameAborted: ({ gameAborted }) => [gameAborted()],
    STEP: ({ STEP }) => Object.values(STEP),
    lessonOver: ({ lessonOver }) => [lessonOver()],
    openingLearned: ({ openingLearned }) => [openingLearned()],
    openingHint: ({ openingHint }) => [openingHint()],
    analysing: ({ analysing }, random) => [analysing(10, random), analysing(50, random), analysing(90, random)],
    reviewSummary: ({ reviewSummary }, random) => [null, 95, 80, 60, 40].flatMap((accuracy) => RESULTS.flatMap((result) => [0, 1, 3].map((blunders) => reviewSummary(accuracy, blunders, blunders, result, random)))),
    commentMove: ({ commentMove }, random) => CLASSES.flatMap((cls) => [commentMove(cls, 'Cf3', true, random), commentMove(cls, 'Cf3', false, random)]),
    reviewStart: ({ reviewStart }) => [reviewStart(true), reviewStart(false)],
    journeyLeft: ({ journeyLeft }) => [journeyLeft(1), journeyLeft(3)],
    journeyOver: ({ journeyOver }) => [journeyOver(1, false), journeyOver(2, false), journeyOver(1, true), journeyOver(2, true)],
    journeyOverTitle: ({ journeyOverTitle }) => [journeyOverTitle(false), journeyOverTitle(true)],
    stopIntro: ({ stopIntro }) => [stopIntro('Cf3', true), stopIntro('Cf3', false)],
    ONE_OF_TWO: ({ ONE_OF_TWO }) => [ONE_OF_TWO],
    FOUND: ({ FOUND }) => [FOUND],
    foundTitle: ({ foundTitle }) => [foundTitle(), foundTitle('Cf3')],
    retryStart: ({ retryStart }) => [retryStart('Cf3')],
    retrySame: ({ retrySame }) => [retrySame('Cf3')],
    retryWrong: ({ retryWrong }) => [retryWrong('Cf3')],
    FINE_MOVE: ({ FINE_MOVE }) => [FINE_MOVE],
    CLEAN_GAME: ({ CLEAN_GAME }) => [CLEAN_GAME],
    reviewOffer: ({ reviewOffer }) => [reviewOffer('dix secondes')],
    reviewFailed: ({ reviewFailed }) => [reviewFailed()],
    reviewUnanalysed: ({ reviewUnanalysed }) => [reviewUnanalysed()],
    reviewVariation: ({ reviewVariation }) => [reviewVariation('Cf3'), reviewVariation('Cf3', 'Ton cavalier sort.')],
};

describe('the lines of every day', () => {
    const face = (line: Line | string | null) => (line && typeof line === 'object' ? [line.mood, line.tone ?? null] : line === null);
    const text = (line: Line | string | null): string => (line && typeof line === 'object' ? line.text : line ?? '');

    it.each(Object.keys(SAID) as Array<keyof Lines>)('%s', (name) => {
        for (const at of [0, 0.3, 0.55, 0.8, 0.99]) {
            const [michel, vera] = both((coach) => SAID[name](linesOf(coach), () => at));
            expect(vera.map(face)).toEqual(michel.map(face));
            vera.forEach((line) => quiet(text(line)));
            // A bare title may be the same; not all she has to say.
            expect(vera.map(text)).not.toEqual(michel.map(text));
        }
    });
});
