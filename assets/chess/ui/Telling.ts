import { Chess, type Move } from 'chess.js';
import type { Again, Tried } from '../domain/coach/Again.ts';
import type { Demonstration, Question } from '../domain/coach/Demonstration.ts';
import type { LineSearch } from '../domain/coach/Evidence.ts';
import type { Moment } from '../domain/coach/Journey.ts';
import type { Quiz } from '../domain/coach/Quiz.ts';
import { escapeHtml, type Line } from '../domain/Speech.ts';
import type { Uci } from '../domain/types.ts';
import type { Engine } from '../ports/Engine.ts';
import { type CoachPart, lines } from './Coach.ts';
import { frenchSan } from './MoveList.ts';
import type { Shown, Stop } from './SceneBoard.ts';

/**
 * An answer of the coach's (domain/coach/Demonstration.ts) as a screen shows it: the boards to go through, what is drawn at
 * each stop (SceneBoard.ts), and a page of the bubble for each of its steps (Coach.ts). The review of a game, « Mes erreurs »
 * and the puzzles all tell it from here.
 */

/** The title of a bubble. */
export const headline = (text: string): string => `<span class="coach-head-text">${escapeHtml(text)}</span>`;

/** What the coach asks, or where he says to look. */
export const musing = (text: string): Line => ({ text, mood: 'think', tone: 'sun' });

/** The boards that moves lead to, from the one shown. */
export function playedOn(from: Shown, moves: readonly Uci[]): Shown[] {
    const way = [from];
    for (const uci of moves) {
        const move = new Chess(way.at(-1)!.fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        way.push({ fen: move.after, last: move.lan, move });
    }
    return way;
}

/** Where a board stands on a way; -1 when it is not on it. */
export const placeOn = (way: readonly Shown[], fen: string): number => way.findIndex((shown) => shown.fen === fen);

/** @param from the board it starts from: after the move it is about */
export function staged(from: Shown, { beats }: Demonstration): { way: Shown[]; stops: Stop[] } {
    let at = 0;
    return { way: [from, ...beats.flatMap(({ boards }) => boards)], stops: beats.map(({ boards, shapes }) => ({ at: (at += boards.length), shapes })) };
}

/** @param first what is said before it */
export const pagesOf = ({ beats }: Demonstration, titleHtml: string, { mood, tone }: Pick<Line, 'mood' | 'tone'>, first = ''): CoachPart[] => beats.map(({ phrases, shapes }, i) => ({
    line: { text: `${i === 0 && first ? `${first} ` : ''}${phrases.join(' ')}`, mood, tone: tone ?? null },
    titleHtml,
    // A step of its own, even with nothing drawn.
    colour: shapes[0]?.tone ?? 'reply',
}));

/** How an answer about a mistake is told: the title of its stop, the coach's face, and the first word when it has just been found. */
export function manner({ lesson, remedy }: Pick<Moment, 'lesson' | 'remedy'>, question: Question, found: string | null = null): Pick<Line, 'mood' | 'tone'> & { title: string; first: string } {
    const play = question === 'play';
    return {
        title: found ? lines().foundTitle(found) : play ? remedy ?? lesson : lesson,
        mood: found && play ? 'cheer' : found || play ? 'happy' : 'think',
        tone: found || play ? 'good' : null,
        first: found && play ? lines().FOUND : '',
    };
}

// —— A move tried in place of a mistake ——

/** A move judged sooner than that needs no word (ms). */
const PATIENCE = 160;
/** A wrong move is seen on the board before it is taken back (ms). */
export const TAKEN_BACK = 450;

/** The engine's lines, for a position the coach reads: once it has left the screen, nothing more is asked of the engine. */
export const probing = (engine: () => Engine, wanted: () => boolean): LineSearch => async (fen, limits) => {
    if (!wanted()) throw new Error('gone');
    return (await engine().search(fen, limits)).lines[0] ?? null;
};

/** @param wait says that it is being looked at, when that takes a moment: the engine's move is known, and the one played; another is not */
export async function judged(again: Again, uci: Uci, search: LineSearch, wait: () => void = () => undefined): Promise<Tried> {
    const waiting = setTimeout(wait, PATIENCE);
    try {
        await again.prepare(search).catch(() => undefined);
        return await again.judge(uci, search);
    } catch {
        return { holds: false, shown: null, moment: null };
    } finally {
        clearTimeout(waiting);
    }
}

/** What a wrong move allows, played on from the board it leads to. */
export function refutation(move: Move, shown: Demonstration, { lesson }: Pick<Moment, 'lesson'>): { way: Shown[]; stops: Stop[]; pages: CoachPart[] } {
    const pages = pagesOf(shown, headline(lesson), { mood: 'oops', tone: 'bad' }, `<strong>${escapeHtml(frenchSan(move.san))}</strong> ?`);
    return { ...staged({ fen: move.after, last: move.lan, move }, shown), pages };
}

/** What is said of a wrong move, when the only thing to show of it would give the move to find away. @param quiz what is asked */
export function notThatOne({ lan, san }: Move, { played }: Again, quiz: Quiz | null): Line {
    const name = escapeHtml(frenchSan(san));
    return lan === played.lan ? lines().retrySame(name) : quiz ? musing(quiz.wrong(lan)) : lines().retryWrong(name);
}
