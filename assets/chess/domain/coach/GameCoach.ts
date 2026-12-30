import { phaseAt, type PhaseStarts, type ReportPly } from '../GameReport.ts';
import type { Color, Uci } from '../types.ts';
import { type Commentary, comment, commentGame, contextAt } from './Commentary.ts';
import { demonstrate, type Demonstration } from './Demonstration.ts';
import { type PlyEvidence, readEvidence } from './Evidence.ts';
import { type Feat, featsOf } from './Feats.ts';
import type { Level } from './Pedagogy.ts';
import { type Idea, type PlyInput, reason } from './Reasoning.ts';
import { type Story, storyOf, type StoryPly } from './Story.ts';

/** A move of a reviewed game, with the engine's lines that explain it. */
export interface CoachedPly extends ReportPly {
    evidence?: PlyEvidence | undefined;
}

/** What the coach needs of a move played: the position before it, and the move. */
export interface PlayedMove {
    before: string;
    lan: Uci;
}

export interface CoachOptions {
    /** The reader (the side the report is for), or null in a free analysis. */
    viewer: Color | null;
    level: Level;
}

/**
 * Michel's reading of a reviewed game: the comment of each move, the word of the game, the player's
 * fine moves. Computed once, when the review is shown; only for a review that kept the engine's lines
 * (the older ones are commented the old way, domain/Insight.ts).
 */
export class GameCoach {
    private comments: Commentary[] | null = null;
    /** The ideas of each move, worked out once for the comments, the story and the mentions. */
    private readonly ideas = new Map<number, Idea[]>();
    private readonly ideasAt = (index: number): Idea[] => {
        if (!this.ideas.has(index)) this.ideas.set(index, reason(contextAt(this.inputs, index)));
        return this.ideas.get(index)!;
    };
    private readonly inputs: StoryPly[];

    private constructor(inputs: StoryPly[], private readonly options: CoachOptions) {
        this.inputs = inputs;
    }

    static of(plies: readonly CoachedPly[], moves: readonly PlayedMove[], phases: PhaseStarts, options: CoachOptions): GameCoach | null {
        if (!plies.some((p) => p.evidence) || moves.length < plies.length) return null;
        const inputs = plies.map((ply, i): StoryPly => ({
            fen: moves[i]!.before,
            uci: moves[i]!.lan,
            class: ply.class,
            evidence: readEvidence(ply.evidence),
            phase: phaseAt(i, phases),
            san: ply.san,
            loss: ply.loss,
            cp: ply.cp,
            mate: ply.mate,
        }));
        return new GameCoach(inputs, options);
    }

    /** The comment of a move of the game (its index from 0). */
    commentAt(index: number): Commentary | null {
        this.comments ??= commentGame(this.inputs, this.options, this.ideasAt);
        return this.comments[index] ?? null;
    }

    /** The line « Meilleur » or « Expliquer » plays out from a move of the game (its index from 0). */
    demonstrate(index: number, kind: 'best' | 'explain'): Demonstration | null {
        const ply = this.inputs[index];
        if (!ply) return null;
        const mover: Color = ply.fen.split(' ')[1] === 'b' ? 'black' : 'white';
        const mistake = this.ideasAt(index).find((idea) => idea.mistake)?.mistake ?? null;
        const shown = demonstrate(this.inputs, index, kind, this.options.viewer === null || this.options.viewer === mover, mistake);
        // Played instead of the move, or after it: what was better, or the answer to it.
        const better = shown?.kind !== 'best' ? null : shown.from === index ? this.betterAt(index) : this.ideasAt(index).find((idea) => idea.kind === 'answer');
        return shown && better ? { ...shown, better } : shown;
    }

    /** What was better than a move of the game, as its comment tells it. */
    betterAt(index: number): Idea | null {
        return this.ideasAt(index).find((idea) => idea.kind === 'better') ?? null;
    }

    story(player: Color, result: 'win' | 'loss' | 'draw' | null, first: Color = 'white'): Story | null {
        return storyOf(this.inputs, player, result, first, this.ideasAt);
    }

    feats(player: Color): Feat[] {
        return featsOf(this.inputs, player, this.ideasAt);
    }
}

/**
 * The comment of a move of a line Michel plays out (« Meilleur », « Expliquer »): the rest of the line
 * stands for the engine's answer, so the tactics it leads to are named.
 * @param moves the moves from the start, the line included
 * @param index the move commented
 * @param beyond how the engine's line goes on after them
 * @param won the line ends where it is won: the solution of a puzzle
 */
export function commentLineMove(moves: readonly PlayedMove[], index: number, phases: PhaseStarts, options: CoachOptions, beyond: readonly Uci[] = [], won = false): Commentary {
    const input = (i: number): PlyInput | null => {
        const move = moves[i];
        if (!move) return null;
        const rest = [...moves.slice(i + 1).map((m) => m.lan), ...beyond];
        return { fen: move.before, uci: move.lan, class: null, phase: phaseAt(i, phases), evidence: rest.length ? { reply: { moves: rest, cp: null, mate: null, won } } : {} };
    };
    return comment({ ply: input(index)!, previous: input(index - 1), earlier: input(index - 2) }, { ...options, recent: [] });
}
