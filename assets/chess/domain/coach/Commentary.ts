import type { Color } from '../types.ts';
import { type Cause, LESSONS } from './Causes.ts';
import { type Level, select } from './Pedagogy.ts';
import { type Context, type Idea, type IdeaKind, type PlyInput, reason } from './Reasoning.ts';
import { collectShapes, type InsightShape } from './Shapes.ts';
import { isMine, type Voice } from './Voice.ts';
import { lessonText, sentence, shapesOf } from './Words.ts';

/**
 * Michel's commentary on a move: the reasoning (Reasoning.ts), the choice for the player's level
 * (Pedagogy.ts), the words and the drawings (Words.ts). The page asks for the whole game at once
 * (commentGame), so that the routine ideas are not said again move after move.
 */
export interface Commentary {
    ideas: Idea[];
    phrases: string[];
    shapes: InsightShape[];
    /** The cause whose rule has just been given, at the end of the phrases. */
    taught?: Cause;
}

export interface CommentOptions {
    viewer: Color | null;
    level: Level;
    /** The kinds of ideas said on the last moves. */
    recent?: readonly IdeaKind[];
    /** The causes whose rule has been given already: once a game is enough. */
    taught?: ReadonlySet<Cause>;
}

/** @param reasoned the move's ideas, when already worked out (reason(context)) */
export function comment(context: Context, options: CommentOptions, reasoned: Idea[] = reason(context)): Commentary {
    const viewer = options.viewer === null ? null : options.viewer === 'white' ? 'w' : 'b';
    const ideas = select(reasoned, options.level, options.recent ?? [], viewer);
    const voice: Voice = { viewer: options.viewer, level: options.level };
    const phrases = ideas.map((idea) => sentence(idea, voice)).filter(Boolean);
    const cause = lessonFor(ideas, context.ply, voice);
    const lesson = cause && !options.taught?.has(cause) ? LESSONS[cause] : undefined;
    return {
        ideas,
        phrases: lesson ? [...phrases, lessonText(lesson)] : phrases,
        shapes: collectShapes(ideas.map((idea) => shapesOf(idea, context.ply.uci, voice))),
        ...(cause && lesson ? { taught: cause } : {}),
    };
}

/** The rule to take away: from the player's own mistakes that cost something, until they know them all. */
function lessonFor(ideas: readonly Idea[], ply: PlyInput, voice: Voice): Cause | null {
    const mistake = ideas.find((idea) => idea.kind === 'mistake')?.mistake;
    if (!mistake || ply.class === 'inaccuracy' || voice.level === 'confirme' || !isMine(mistake.by, voice)) return null;
    return mistake.cause;
}

/** How many of its own moves back an idea of a side counts as « just said ». */
const MEMORY = 2;

/** The commentary of every move of a game, in order. */
export function commentGame(plies: readonly PlyInput[], options: Omit<CommentOptions, 'recent'>, ideasAt: (index: number) => Idea[] = (i) => reason(contextAt(plies, i))): Commentary[] {
    const said: IdeaKind[][] = [];
    const taught = new Set<Cause>();
    return plies.map((_, i) => {
        // The same side's last moves: one side developing does not silence the other.
        const recent = Array.from({ length: MEMORY }, (_, k) => said[i - 2 * (k + 1)] ?? []).flat();
        const commentary = comment(contextAt(plies, i), { ...options, recent, taught }, ideasAt(i));
        if (commentary.taught) taught.add(commentary.taught);
        said.push(commentary.ideas.map((idea) => idea.kind));
        return commentary;
    });
}

/** A move of a game with the moves around it: the scene its ideas are read in. */
export function contextAt(plies: readonly PlyInput[], index: number): Context {
    return { ply: plies[index]!, previous: plies[index - 1] ?? null, earlier: plies[index - 2] ?? null, next: plies[index + 1]?.uci ?? null };
}
