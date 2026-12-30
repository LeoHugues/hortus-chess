import { describe, expect, it, vi } from 'vitest';
import { Again } from '../../assets/chess/domain/coach/Again.ts';
import { lessonOf, ruleOf } from '../../assets/chess/domain/coach/Lessons.ts';
import { readMistake } from '../../assets/chess/domain/coach/Mistake.ts';
import type { Context } from '../../assets/chess/domain/coach/Reasoning.ts';
import { COACHES } from '../../assets/chess/domain/coach/Voice.ts';
import { servedOf, storyOf } from './again.ts';
import { QUESTIONS, wrongs } from './answers.ts';
import moments from './fixtures/moments.json';
import { LEVELS } from './journeys.ts';
import { judgeQuestion, type Verdict } from './stops.ts';

/**
 * What a coach says of a mistake served again (« Mes erreurs », a session), read back on the board by the judges of the review
 * (stops.ts, beats.ts): the question he asks in place of the review's own, with the problem named or not, its hints, what he
 * says of every move one may try, then his two answers, at every level.
 */
vi.mock('../../assets/chess/domain/coach/Reasoning.ts', async (original) => (await import('./again.ts')).once(await original()));

const wrongsOf = ({ faults, unread }: Verdict): string[] => [...faults, ...unread.map((sentence) => `une tournure que stops.ts ne lit pas : ${sentence}`)];

describe.each(COACHES)('asked again by %s', (coach) => {
    it.each(Object.entries(moments as unknown as Record<string, Context>))('%s', (_, context) => {
        const me = context.ply.fen.split(' ')[1] as 'w' | 'b';
        const viewer = me === 'w' ? 'white' : 'black';
        const story = storyOf(context);
        const mistake = readMistake(context)!;
        for (const level of LEVELS) {
            const again = Again.of(servedOf(context), { viewer, level, coach });
            const { moment } = again;
            const [named, open] = [again.ask(true)!, again.ask(false)!];
            expect(wrongsOf(judgeQuestion(named, moment!, story, me, 2)), `${level}, nommée`).toEqual([]);
            // With no name to it, the problem is the first hint; too far ahead for a beginner, only its target is shown.
            const target = open.hints.length === 3 && /^(?:La cible est|Ta cible \?) /.test(open.hints[1]!.text);
            expect(wrongsOf(judgeQuestion(open, moment!, story, me, named.text !== open.text || target ? 3 : 2)), `${level}, sans nom`).toEqual([]);
            for (const question of QUESTIONS) {
                const answer = again.demonstrate(question);
                if (answer) expect(wrongs(answer, context, viewer, level), `${level}, ${question}`).toEqual([]);
            }
            expect([again.lesson, moment!.rule], level).toEqual([lessonOf(mistake) ?? 'subtle', ruleOf(mistake, { viewer, level, coach, stands: me })]);
        }
    });
});
