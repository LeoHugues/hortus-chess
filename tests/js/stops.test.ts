import { describe, expect, it } from 'vitest';
import type { Moment } from '../../assets/chess/domain/coach/Journey.ts';
import type { Level } from '../../assets/chess/domain/coach/Pedagogy.ts';
import type { Context } from '../../assets/chess/domain/coach/Reasoning.ts';
import { COACHES } from '../../assets/chess/domain/coach/Voice.ts';
import { VIEWERS } from './answers.ts';
import goodMoves from './fixtures/good-moves.json';
import moments from './fixtures/moments.json';
import { coachOf, LEVELS, plain, plies, stopOf } from './journeys.ts';
import { judgeStop } from './stops.ts';

/**
 * The stops of a review, read back and checked on the board (stops.ts): the titles, the question, its hints, what is said of
 * every square one may touch and of every move one may try, the rule, the praise.
 */
const wrongsOf = ({ faults, unread }: ReturnType<typeof judgeStop>): string[] => [...faults, ...unread.map((sentence) => `une tournure que stops.ts ne lit pas : ${sentence}`)];
/** A title is never cut on the narrowest phone; a rule is short enough to be remembered. */
const tooLong = ({ teaser, lesson, remedy, rule, quiz }: Moment, level: Level): string[] => [
    ...[teaser, lesson, remedy, quiz?.title].filter((title) => title && title.length > 28),
    ...(rule.length > (level === 'confirme' ? 75 : 63) ? [rule] : []),
] as string[];

describe('the stops of the reference game', () => {
    it.each(COACHES.flatMap((coach) => LEVELS.flatMap((level) => VIEWERS.map((viewer) => [coach, level, viewer] as const))))('are right on their boards: %s, %s, read by %s', (coach, level, viewer) => {
        for (const moment of coachOf(viewer, level, { coach }).moments) expect(wrongsOf(judgeStop(moment, plies, viewer === 'white' ? 'w' : 'b')), moment.lesson).toEqual([]);
    });
});

/** Véra's titles and hints ask more than they state. */
const READ = { michel: [5000, 430], vera: [4800, 370] } as const;

describe.each(COACHES.flatMap((coach) => [[coach, 'a mistake', moments, 225, READ[coach][0]], [coach, 'a good move', goodMoves, 135, READ[coach][1]]] as const))('the stop of %s on %s', (coach, _, fixtures, least, claims) => {
    const all = fixtures as unknown as Record<string, Context>;
    let [stops, read] = [0, 0];

    it.each(Object.keys(all))('is right on its board, at every level: %s', (id) => {
        for (const level of LEVELS) {
            const stop = stopOf(all[id]!, level, coach);
            if (!stop) continue;
            const verdict = judgeStop(stop.moment, stop.plies, stop.reader === 'white' ? 'w' : 'b');
            expect(wrongsOf(verdict), `${level} : ${stop.moment.lesson}`).toEqual([]);
            expect(tooLong(stop.moment, level), level).toEqual([]);
            stops++;
            read += verdict.read;
        }
    });

    it('is there for most of them, and read: a new wording has to be added to stops.ts, or to vera.ts', () => {
        expect(stops).toBeGreaterThanOrEqual(least);
        expect(read).toBeGreaterThanOrEqual(claims);
    });
});

describe('the judge', () => {
    const [threatened, counted, defender] = coachOf('white', 'debutant').moments as [Moment, Moment, Moment];
    const faults = (moment: Moment) => wrongsOf(judgeStop(moment, plies, 'w'));

    it.each([
        ['the lesson', { ...threatened, lesson: 'Ta dame reste attaquée' }],
        ['what to play', { ...threatened, remedy: 'Sauve d’abord ta tour' }],
        ['a square named in a rule', { ...threatened, rule: 'Regarde toujours f4.' }],
        ['the count', { ...counted, praise: { ...counted.praise!, text: counted.praise!.text.replace('deux fois', 'trois fois') } }],
        ['the title of the count', { ...counted, lesson: 'Trois contre un' }],
        ['who guards whom', { ...defender, praise: { ...defender.praise!, text: defender.praise!.text.replace('protégeait', 'attaquait') } }],
        ['a ring in the wrong place', { ...defender, praise: { ...defender.praise!, shapes: [{ kind: 'ring', square: 'e4', tone: 'idea' }] } }],
        ['the answer', { ...threatened, quiz: { ...threatened.quiz!, answers: ['c4'] } }],
        ['two answers for one', { ...threatened, quiz: { ...threatened.quiz!, answers: ['f4', 'd1'] } }],
        ['a hint', { ...threatened, quiz: { ...threatened.quiz!, hints: [{ text: 'Regarde son cavalier c6 : un pion prend en diagonale.', marks: ['c6'] }, threatened.quiz!.hints[1]!] } }],
        ['what is said of another piece', { ...threatened, quiz: { ...threatened.quiz!, wrong: () => 'Rien n’attaque ton pion a2.' } }],
        ['the question of another board', { ...threatened, quiz: { ...threatened.quiz!, after: ['a2a3'] } }],
    ] as Array<[string, Moment]>)('catches what is wrong: %s', (_, moment) => {
        expect(faults(moment)).not.toEqual([]);
    });

    it('has nothing to say of the same ones, as they are', () => {
        for (const moment of [threatened, counted, defender]) expect(faults(moment), plain(moment.lesson)).toEqual([]);
    });
});
