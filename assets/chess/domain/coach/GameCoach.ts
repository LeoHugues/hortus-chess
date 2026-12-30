import { phaseAt, type PhaseStarts, type ReportPly } from '../GameReport.ts';
import type { Color, Uci } from '../types.ts';
import { type Commentary, comment, commentGame, contextAt } from './Commentary.ts';
import { demonstrate, type Demonstration, type Question, tried } from './Demonstration.ts';
import { type PlyEvidence, type ProbeLine, readEvidence } from './Evidence.ts';
import { type Feat, featsOf } from './Feats.ts';
import { type Answers, type Habits, journeyOf, type Moment, momentOf } from './Journey.ts';
import { lessonOf } from './Lessons.ts';
import { type Blow, type Mistake, readMistake } from './Mistake.ts';
import type { Level } from './Pedagogy.ts';
import { askAgain, type Quiz } from './Quiz.ts';
import { type Idea, type PlyInput, reason } from './Reasoning.ts';
import { sideOfFen } from './Scene.ts';
import { type Story, storyOf, type StoryPly } from './Story.ts';
import { net } from './Toll.ts';
import type { CoachName, Voice } from './Voice.ts';
import { lessonText } from './Words.ts';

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
    /** Who speaks: Michel, unless told otherwise. */
    coach?: CoachName | undefined;
    /** Not in the same words from one game to the next (Variants.ts). */
    varied?: boolean | undefined;
    /** The mistakes this player keeps making. */
    habits?: Habits;
    /** How the game ended for him, and who moved first: what it is told by (Story.ts). */
    result?: 'win' | 'loss' | 'draw' | null;
    first?: Color;
    /** One mistake of the game served again (Again.ts), its index from 0: the only stop there is. */
    only?: number | undefined;
}

/**
 * The coach's reading of a reviewed game: the comment of each move, the word of the game, the player's
 * fine moves. Computed once, when the review is shown; only for a review that kept the engine's lines
 * (an older one has its verdicts alone, until it is made again).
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
    private readonly answers = new Map<string, Demonstration | null>();
    private stops: Moment[] | null = null;
    /** What there is to say of a move, before the stops are chosen: the rule, which depends on them, is left out. */
    private readonly known: Answers = {
        why: (index) => !!this.demonstrate(index, 'why'),
        play: (index) => {
            const shown = demonstrate(contextAt(this.inputs, index), this.ideasAt(index), 'play', this.voiceAt(index));
            return !!shown && !shown.bare;
        },
    };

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

    /** What the coach says of a move of the game as one comes to it (its index from 0). */
    commentAt(index: number): Commentary | null {
        this.comments ??= commentGame(this.inputs, this.options, this.ideasAt);
        return this.comments[index] ?? null;
    }

    /** The few moves worth a stop, for this reader and at this level (Journey.ts), in the order they were played. */
    get moments(): readonly Moment[] {
        this.stops ??= this.choose();
        return this.stops;
    }

    private choose(): Moment[] {
        const { viewer, habits, result, first, only } = this.options;
        if (!viewer) return [];
        if (only !== undefined) {
            const mistake = this.mistakeMet(only);
            return mistake ? [momentOf(this.inputs, only, mistake, this.known.play(only), this.options)] : [];
        }
        const told = result === undefined ? {} : { told: this.story(viewer, result, first)?.ply ?? null };
        return journeyOf(this.inputs, this.options, this.ideasAt, this.known, { habits, ...told });
    }

    private voiceAt(index: number): Voice {
        return { ...this.options, stands: sideOfFen(this.inputs[index]!.fen) };
    }

    /** The answer to « Pourquoi ? » or « Que jouer ? » about a move of the game (its index from 0), or null if there is none. */
    demonstrate(index: number, question: Question): Demonstration | null {
        const ply = this.inputs[index];
        if (!ply) return null;
        const asked = `${question}${index}`;
        if (!this.answers.has(asked)) {
            this.answers.set(asked, demonstrate(contextAt(this.inputs, index), this.ideasAt(index), question, this.voiceAt(index), { punishes: this.allowedBefore(index), lesson: question === 'play' ? this.lessonAt(index) : '' }));
        }
        return this.answers.get(asked)!;
    }

    /**
     * « À toi »: what a move tried in place of the one played is for, or null when it is not a good one.
     * @param line the engine's, when it has just judged it good
     */
    tried(index: number, uci: Uci, line?: ProbeLine): Demonstration | null {
        return this.inputs[index] ? tried(contextAt(this.inputs, index), this.ideasAt(index), uci, this.voiceAt(index), { lesson: this.lessonAt(index), line }) : null;
    }

    /** The move to find in place of a mistake, asked again (Quiz.ts, askAgain). */
    askAgain(index: number, named: boolean): Quiz | null {
        const mistake = this.mistakeMet(index);
        return mistake ? askAgain(contextAt(this.inputs, index), mistake, named, this.voiceAt(index)) : null;
    }

    /** The rule to take away, where the comments of the game give it; a stop of the way has its own, apart (Moment.rule). */
    private lessonAt(index: number): string {
        if (this.moments.some((moment) => moment.index === index)) return '';
        const rule = this.commentAt(index)?.taught;
        return rule ? lessonText(rule, this.options) : '';
    }

    private mistakeAt(index: number): Mistake | undefined {
        return this.ideasAt(index).find((idea) => idea.kind === 'mistake')?.mistake;
    }

    /** The mistake there was, even where the comments of the game have something plainer to say (the pawns it ruins). */
    private mistakeMet(index: number): Mistake | null {
        return this.mistakeAt(index) ?? readMistake(contextAt(this.inputs, index));
    }

    /** Whether a mistake loses a piece, or the game: what there is to see of it when the better move is not to be told (Again.ts). */
    losesAt(index: number): boolean {
        const { cause, blow } = this.mistakeMet(index) ?? {};
        return cause === 'mate' || (!!blow?.toll && net(blow.toll) >= 2);
    }

    /** What a mistake of the game teaches (its index from 0), to be kept with it: the same thing from one game to the next. */
    lessonOf(index: number): string | null {
        const mistake = this.inputs[index] && this.mistakeAt(index);
        return mistake ? lessonOf(mistake) : null;
    }

    /** The blow the move before allowed, when a move of the game is the one that strikes it. */
    private allowedBefore(index: number): Blow | null {
        const blow = index ? this.mistakeAt(index - 1)?.blow : undefined;
        return blow?.line.moves[0] === this.inputs[index]?.uci && blow ? blow : null;
    }

    story(player: Color, result: 'win' | 'loss' | 'draw' | null, first: Color = 'white'): Story | null {
        return storyOf(this.inputs, player, result, first, this.ideasAt, this.options.coach);
    }

    feats(player: Color): Feat[] {
        return featsOf(this.inputs, player, this.ideasAt);
    }
}

/**
 * The comment of a move of a line that is no game's (the solution of a puzzle): the rest of the line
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
