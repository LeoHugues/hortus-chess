import type { Color } from '../types.ts';
import { type Level, select } from './Pedagogy.ts';
import { type Context, type Idea, type IdeaKind, type PlyInput, reason } from './Reasoning.ts';
import { collectShapes, type InsightShape } from './Shapes.ts';
import { sentence, shapesOf, type Voice } from './Words.ts';

/**
 * Michel's commentary on a move: the reasoning (Reasoning.ts), the choice for the player's level
 * (Pedagogy.ts), the words and the drawings (Words.ts). The page asks for the whole game at once
 * (commentGame), so that the routine ideas are not said again move after move.
 */
export interface Commentary {
    ideas: Idea[];
    phrases: string[];
    shapes: InsightShape[];
    /** What the move is about: a tactic (material, mate, a blow), or strategy (the position, the principles). */
    nature: Nature;
}

export type Nature = 'tactic' | 'strategy' | null;

const TACTICAL: readonly IdeaKind[] = ['mate', 'tactic', 'wins', 'hangs', 'ignoresThreat', 'promotes'];
const STRATEGIC: readonly IdeaKind[] = ['structure', 'develops', 'center', 'castles', 'kingActivity', 'passedPawn', 'unpins', 'trade'];

/** The nature of the strongest idea that has one. */
export function natureOf(ideas: readonly Idea[]): Nature {
    for (const idea of ideas) {
        if (TACTICAL.includes(idea.kind) || (idea.kind === 'threat' && idea.theme)) return 'tactic';
        if (idea.kind === 'missed' || idea.kind === 'punish' || idea.kind === 'finesse') {
            if (idea.theme || (idea.gain ?? 0) >= 1 || idea.outcome?.nature === 'tactic') return 'tactic';
            if (idea.outcome?.nature === 'strategy' || idea.kind === 'finesse') return 'strategy';
            continue;
        }
        if (STRATEGIC.includes(idea.kind)) return 'strategy';
    }
    return null;
}

export interface CommentOptions {
    viewer: Color | null;
    level: Level;
    /** The kinds of ideas said on the last moves. */
    recent?: readonly IdeaKind[];
}

/** @param reasoned the move's ideas, when already worked out (reason(context)) */
export function comment(context: Context, options: CommentOptions, reasoned: Idea[] = reason(context)): Commentary {
    const viewer = options.viewer === null ? null : options.viewer === 'white' ? 'w' : 'b';
    const ideas = select(reasoned, options.level, options.recent ?? [], viewer);
    const voice: Voice = { viewer: options.viewer, level: options.level };
    return {
        ideas,
        phrases: ideas.map((idea) => sentence(idea, voice)).filter(Boolean),
        shapes: collectShapes(ideas.map((idea) => shapesOf(idea, context.ply.uci))),
        nature: natureOf(ideas),
    };
}

/** How many of its own moves back an idea of a side counts as « just said ». */
const MEMORY = 2;

/** The commentary of every move of a game, in order. */
export function commentGame(plies: readonly PlyInput[], options: Omit<CommentOptions, 'recent'>, ideasAt: (index: number) => Idea[] = (i) => reason(contextAt(plies, i))): Commentary[] {
    const said: IdeaKind[][] = [];
    return plies.map((_, i) => {
        // The same side's last moves: one side developing does not silence the other.
        const recent = Array.from({ length: MEMORY }, (_, k) => said[i - 2 * (k + 1)] ?? []).flat();
        const commentary = comment(contextAt(plies, i), { ...options, recent }, ideasAt(i));
        said.push(commentary.ideas.map((idea) => idea.kind));
        return commentary;
    });
}

/** A move of a game with the moves before it: the scene its ideas are read in. */
export function contextAt(plies: readonly PlyInput[], index: number): Context {
    return { ply: plies[index]!, previous: plies[index - 1] ?? null, earlier: plies[index - 2] ?? null };
}
