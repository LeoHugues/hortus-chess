import { play } from '../../assets/chess/domain/board/Legal.ts';
import type { Served } from '../../assets/chess/domain/coach/Again.ts';
import { type LineSearch, nullMoveFen, type ProbeLine } from '../../assets/chess/domain/coach/Evidence.ts';
import type { Quiz } from '../../assets/chess/domain/coach/Quiz.ts';
import type { Context, Idea, PlyInput } from '../../assets/chess/domain/coach/Reasoning.ts';
import type { StoryPly } from '../../assets/chess/domain/coach/Story.ts';
import type { PuzzleStart } from '../../assets/chess/domain/LichessPuzzle.ts';
import { isError } from '../../assets/chess/domain/Review.ts';

/**
 * A mistake met again (domain/coach/Again.ts) with neither server nor engine: a moment of the fixtures as the server would
 * send it, or as a puzzle where the same move is tried, and the lines its review kept standing for the engine's.
 */

/**
 * What there is to see in a move is the same for both coaches, and at every level: to be worked out once.
 * vi.mock('../../assets/chess/domain/coach/Reasoning.ts', async (original) => (await import('./again.ts')).once(await original()));
 */
export function once<Real extends typeof import('../../assets/chess/domain/coach/Reasoning.ts')>(real: Real): Real {
    const known = new Map<string, Idea[]>();
    const reason = (context: Context): Idea[] => {
        const key = JSON.stringify(context);
        if (!known.has(key)) known.set(key, real.reason(context));
        return known.get(key)!;
    };
    return { ...real, reason };
}

/** An engine that knows the lines of a moment, from any of their positions on, and nothing else. */
export function engineOf({ ply, previous }: Context): LineSearch {
    const known = new Map<string, ProbeLine>();
    const learn = (fen: string | null | undefined, line: ProbeLine | null | undefined): void => {
        if (!fen || !line) return;
        let at = fen;
        [...line.moves, null].forEach((uci, i) => {
            if (!known.has(at)) known.set(at, { ...line, moves: line.moves.slice(i) });
            if (uci) at = play(at, uci)!.after;
        });
    };
    const after = play(ply.fen, ply.uci)!.after;
    const { best, reply, recaptures } = ply.evidence!;
    learn(ply.fen, best);
    learn(after, reply);
    learn(nullMoveFen(ply.fen), previous?.evidence?.threat);
    learn(previous?.fen, previous?.evidence?.best);
    for (const { of, line } of recaptures ?? []) if (of !== 'threat') learn(of === 'reply' ? after : ply.fen, line);
    return async (fen) => {
        const line = known.get(fen);
        const side = fen.split(' ')[1] === 'w' ? 1 : -1;
        return line ? { cp: line.cp === null ? null : line.cp * side, mate: line.mate === null ? null : line.mate * side, pv: line.moves } : null;
    };
}

/** The moves of a moment, as a review keeps them. */
export const storyOf = ({ ply, previous }: Context): StoryPly[] => [...(previous ? [previous] : []), ply].map((input: PlyInput) => ({
    ...input, san: play(input.fen, input.uci)!.san, loss: isError(input.class ?? 'good') ? 20 : 0, cp: null, mate: null, best: input.evidence?.best?.moves[0] ?? null, bestSan: null,
} as StoryPly));

/** A moment as « Mes erreurs » gets it, with what its review kept of the moves around. */
export function servedOf(context: Context): Served {
    const plies = storyOf(context);
    const { ply, previous } = context;
    return {
        fen: ply.fen, played: plies.at(-1)!.san, best: ply.evidence!.best!.moves[0]!, pgn: null, ply: plies.length,
        around: { from: 1, plies: plies as unknown as NonNullable<Served['around']>['plies'] }, previous: previous ? { before: previous.fen, lan: previous.uci } : null,
    };
}

/** A moment as a puzzle: the move that led to it, then the line there was to play. */
export const puzzleOf = ({ ply, previous }: Context): Pick<PuzzleStart, 'fen' | 'moves'> => ({ fen: previous!.fen, moves: [previous!.uci, ...ply.evidence!.best!.moves] });

/** A question as it is heard, whatever is tried and found: two of them can then be compared. */
export function heard(quiz: Quiz | null): unknown {
    if (!quiz) return null;
    const { tell, wrong, ...said } = quiz;
    return { ...said, told: [null, ...quiz.answers].map(tell), ...(quiz.does === 'touch' ? { wrong: [...'abcdefgh'].flatMap((file) => [...'12345678'].map((rank) => wrong(`${file}${rank}`))) } : {}) };
}
