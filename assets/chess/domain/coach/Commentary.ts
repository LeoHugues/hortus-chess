import type { Color } from '../types.ts';
import { ruleOf } from './Lessons.ts';
import { type Level, select } from './Pedagogy.ts';
import { type Context, type Idea, type IdeaKind, type PlyInput, reason } from './Reasoning.ts';
import { play, sideOfFen } from './Scene.ts';
import { type Scene, sceneOf, stage, tinted } from './Staging.ts';
import { reworded } from './Variants.ts';
import { type CoachName, isMine, speaking, type Voice } from './Voice.ts';

/**
 * The coach's commentary on a move, as one comes to it: the reasoning (Reasoning.ts), the choice for the player's level
 * (Pedagogy.ts), the scenes that show it, words and drawings together (Staging.ts). Of a mistake, why it is one; of a chance
 * missed, what there was to see. What to play is left for the reader to ask (Demonstration.ts), or to find.
 *
 * The page asks for the whole game at once (commentGame), so that the routine ideas are not said again move after move.
 */
export interface Commentary {
    ideas: Idea[];
    scenes: Scene[];
    /** The words of the scenes, one after the other. */
    phrases: string[];
    /** The rule to take away, given with what to play: at the end of that answer. */
    taught?: string;
}

export interface CommentOptions {
    viewer: Color | null;
    level: Level;
    /** Who speaks: Michel, unless told otherwise. */
    coach?: CoachName | undefined;
    /** Not in the same words from one game to the next (Variants.ts). */
    varied?: boolean | undefined;
    /** The kinds of ideas said on the last moves. */
    recent?: readonly IdeaKind[];
    /** The rules given already: once a game is enough. */
    taught?: ReadonlySet<string>;
}

/** @param reasoned the move's ideas, when already worked out (reason(context)) */
export function comment(context: Context, options: CommentOptions, reasoned: Idea[] = reason(context)): Commentary {
    const viewer = options.viewer === null ? null : options.viewer === 'white' ? 'w' : 'b';
    const ideas = select(reasoned, options.level, options.recent ?? [], viewer);
    const { fen, uci, evidence } = context.ply;
    const voice: Voice = { viewer: options.viewer, level: options.level, coach: options.coach, stands: sideOfFen(fen) };
    const after = play(fen, uci)?.after ?? fen;
    const staged = stage(ideas.map((idea) => sceneOf(idea, after, voice, evidence?.reply?.moves[0]))).map(tinted);
    const said = options.varied ? reworded(staged.map((scene) => scene.phrases), context.ply, speaking(voice)) : null;
    const scenes = said ? staged.map((scene, i) => ({ ...scene, phrases: said[i]! })) : staged;
    const rule = lessonFor(ideas, context.ply, voice);
    return { ideas, scenes, phrases: scenes.flatMap((scene) => scene.phrases), ...(rule && !options.taught?.has(rule) ? { taught: rule } : {}) };
}

/** The rule to take away: from the player's own mistakes that cost something, until they know them all. */
function lessonFor(ideas: readonly Idea[], ply: PlyInput, voice: Voice): string | undefined {
    const mistake = ideas.find((idea) => idea.kind === 'mistake')?.mistake;
    if (!mistake || mistake.cause === 'subtle' || ply.class === 'inaccuracy' || voice.level === 'confirme' || !isMine(mistake.by, voice)) return undefined;
    return ruleOf(mistake, voice);
}

/** How many of its own moves back an idea of a side counts as « just said ». */
const MEMORY = 2;

/** The commentary of every move of a game, in order. */
export function commentGame(plies: readonly PlyInput[], options: Omit<CommentOptions, 'recent'>, ideasAt: (index: number) => Idea[] = (i) => reason(contextAt(plies, i))): Commentary[] {
    const said: IdeaKind[][] = [];
    const taught = new Set<string>();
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
    return { ply: plies[index]!, previous: plies[index - 1] ?? null, earlier: plies[index - 2] ?? null, exchange: exchangeTo(plies, index - 1), next: plies[index + 1]?.uci ?? null };
}

/** The position before the first of three captures or more on one square, up to this one. */
function exchangeTo(plies: readonly PlyInput[], index: number): string | undefined {
    const takesThere = ({ fen, uci }: PlyInput) => uci.slice(2, 4) === plies[index]!.uci.slice(2, 4) && !!play(fen, uci)?.captured;
    let first = index + 1;
    while (first > 0 && takesThere(plies[first - 1]!)) first--;
    return index - first > 1 ? plies[first]!.fen : undefined;
}
