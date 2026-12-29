import type { Side } from '../board/Position.ts';
import type { Square, Uci } from '../types.ts';
import type { Question } from './Demonstration.ts';
import { better, followUp, parry, punish, seize, targetOf } from './Finding.ts';
import { look } from './Looking.ts';
import type { Blow, Mistake } from './Mistake.ts';
import type { Context } from './Scene.ts';
import type { InsightShape } from './Shapes.ts';
import type { Voice } from './Voice.ts';

/**
 * Look before you read: on a mistake the player could have seen, the coach asks first, on the board. One question a stop, the
 * one a coach would ask at this level.
 *
 *   - A beginner learns to see: he touches a piece (Looking.ts), the one in danger, the one that can take.
 *   - A club player is given the name of the problem and finds the move (Finding.ts): the parry, the fork, or how the
 *     opponent punishes the move played.
 *   - A strong one gets the board, and has to find better.
 *
 * Hints come one at a time, as in the puzzles: where to look, then the piece.
 */
export interface Said {
    title: string;
    text: string;
    shapes: InsightShape[];
}

export interface Hint {
    text: string;
    /** The squares to light up. */
    marks: Square[];
}

export interface Quiz {
    does: 'touch' | 'play';
    /** Whose pieces are to be touched, whose move is to be found. */
    side: Side;
    /** The moves from the position before the player's move to the board it is asked on: none, the move, or the move and its answer. */
    after: Uci[];
    title: string;
    text: string;
    /** The squares, or the moves, that answer it: any of them. */
    answers: string[];
    /** All of them are to be found, one after the other: the two targets of a fork. */
    all?: boolean;
    hints: Hint[];
    /** The answer to it is one of the coach's own (Demonstration.ts), and not what `tell` says. */
    shown: Question | null;
    /** What is said of an answer; of null, once the player gives up. */
    tell(answer: string | null): Said;
    /** Why a square, or a move, is not the one. */
    wrong(tried: string): string;
}

/** What there is to know of a mistake to ask for the move that was there. */
export type Problem = Pick<Mistake, 'cause' | 'blow' | 'remedy' | 'pressed' | 'drawn'>;

/** What the game knows of a mistake, beyond the mistake itself. */
export interface Around {
    /** Whether anything can be said of the move to play: one that is only named is not asked for. */
    explained: boolean;
    /** Another answer of the opponent's, as good as the first. */
    rival: Uci | null;
}

/** The question about a mistake, for this level; null when it is better told than asked. */
export function quizOf(context: Context, mistake: Mistake, { explained, rival }: Around, voice: Voice): Quiz | null {
    const { cause, blow } = mistake;
    const own = (ask: (context: Context, mistake: Mistake, voice: Voice) => Quiz | null) => (explained ? ask(context, mistake, voice) : null);
    if (voice.level === 'confirme') return own(better);
    if (voice.level === 'debutant') return look(context, mistake, voice) ?? (cause === 'chance' ? own(seize) : null);
    if (cause === 'chance') return own(seize);
    if (cause === 'threat') return own(parry);
    return (blow ? punish(context, mistake, rival, voice) : null) ?? own(better);
}

/**
 * The same mistake met again (« Mes erreurs »): the move to find, at every level. The first time the problem is named, as at
 * its stop; after that there is only the board, as in a game, and the problem is the first hint.
 */
export function askAgain(context: Context, mistake: Problem, named: boolean, voice: Voice): Quiz | null {
    // With no blow to name, there is only the move to find.
    const problem = !mistake.blow ? null : mistake.cause === 'chance' ? seize(context, mistake, voice) : mistake.cause === 'threat' ? parry(context, mistake, voice) : null;
    const open = better(context, mistake, voice);
    if (named || !open) return problem ?? open;
    if (problem) return { ...open, hints: [{ text: problem.text, marks: [] }, ...problem.hints] };
    // Too far ahead to be named to a beginner; what it is after can be shown all the same.
    const target = mistake.cause === 'chance' && mistake.blow ? targetOf(context, mistake.blow, voice) : null;
    return target ? { ...open, hints: [open.hints[0]!, target, ...open.hints.slice(1)] } : open;
}

/**
 * Help with the move to find in a puzzle, the same as with a chance missed: what there is to find, its target, the piece that
 * plays.
 * @param named what there is to find, when the puzzle has a name for it that is not read in the line
 */
export function clues(context: Context, blow: Blow | null, named: string | null, voice: Voice): Hint[] {
    const hints = askAgain(context, { cause: 'chance', ...(blow ? { blow } : {}) }, false, voice)?.hints ?? [];
    return named ? [{ text: named, marks: [] }, ...hints.slice(-2)] : hints;
}

export { followUp };
