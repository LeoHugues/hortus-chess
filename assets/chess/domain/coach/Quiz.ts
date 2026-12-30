import type { Side } from '../board/Position.ts';
import type { Square, Uci } from '../types.ts';
import type { Question } from './Demonstration.ts';
import { better, followUp, parry, punish, seize } from './Finding.ts';
import { look } from './Looking.ts';
import type { Mistake } from './Mistake.ts';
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

export { followUp };
