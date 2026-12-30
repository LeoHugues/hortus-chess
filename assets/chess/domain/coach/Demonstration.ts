import type { Move } from 'chess.js';
import { isError } from '../Review.ts';
import type { Uci } from '../types.ts';
import { alsoGood, answer, better, easier } from './Advice.ts';
import { ending } from './Ending.ts';
import type { ProbeLine } from './Evidence.ts';
import { merits } from './Merits.ts';
import { type Blow, captureIn } from './Mistake.ts';
import type { Context, Idea } from './Reasoning.ts';
import { lastMove, play, sideOfFen } from './Scene.ts';
import type { InsightShape } from './Shapes.ts';
import { Sketch } from './Sketch.ts';
import { tinted } from './Staging.ts';
import { mistakeOf, situation, type Step, taleOf, unfold } from './Unfolding.ts';
import { reworded } from './Variants.ts';
import { isMine, speaking, type Voice } from './Voice.ts';

/**
 * Michel's answers to the two questions a move raises, played out on the board: « Pourquoi ? », what it allows, what it
 * brings, or the chance it misses; « Que jouer ? », the move to play instead of it, or in answer to it.
 *
 * An answer is a few beats. A beat is the moves that lead to a board, what is said of that board, what is drawn on it. All
 * of it comes from the lines kept with the review (Evidence.ts), read the way the bubble reads them (Mistake.ts), so that it
 * never says anything else than the bubble did; how a blow is cut into beats is in Unfolding.ts.
 */
export type Question = 'why' | 'play';

/** A board of an answer. */
export interface Board {
    fen: string;
    /** The squares to light: the move that led there, in the game or in the answer. */
    last: Uci | null;
    /** The move played to get there; none when one is taken back. */
    move?: Move;
}

export interface Beat {
    /** The boards gone through, the last one being the one it is about; none, the board as the beat before left it. */
    boards: Board[];
    phrases: string[];
    shapes: InsightShape[];
}

export interface Demonstration {
    question: Question;
    /** The move shown, the one to play instead of it, the answer to it, or the chance it missed. */
    about: 'move' | 'instead' | 'answer' | 'chance';
    beats: Beat[];
    /** The move to play is only named: nothing can be told of it. */
    bare?: boolean;
}

/** What the rest of the game adds to a move. */
export interface Known {
    /** The blow the move before allowed, when this move is the one that strikes it. */
    punishes?: Blow | null;
    /** The rule to take away, when it has not been given yet. */
    lesson?: string;
    /** Of a move tried, the engine's line, when it has just judged it good: the review has kept but its second choice. */
    line?: ProbeLine | undefined;
}

/**
 * @param context the move shown, with those around it
 * @param ideas what Michel reads in it (Reasoning.ts)
 * @returns null when there is nothing to show: the best move was played, or nothing a player could see
 */
export function demonstrate(context: Context, ideas: readonly Idea[], question: Question, voice: Voice, { punishes = null, lesson = '' }: Known = {}): Demonstration | null {
    const shown = question === 'why' ? why(context, ideas, punishes, voice) : toPlay(context, ideas, voice, lesson);
    return shown?.beats.length ? { question, ...shown, beats: told(shown.beats, context.ply, voice) } : null;
}

type Answer = Omit<Demonstration, 'question'>;

/** The beats in the words of this game. */
function told(beats: Beat[], at: { fen: string; uci: string }, voice: Voice): Beat[] {
    if (!voice.varied) return beats;
    const said = reworded(beats.map(({ phrases }) => phrases), at, speaking(voice));
    return beats.map((beat, i) => ({ ...beat, phrases: said[i]! }));
}

/** « À toi »: what a move tried in place of the one shown is for, when it is the one to play, or nearly as good; else null. */
export function tried(context: Context, ideas: readonly Idea[], uci: Uci, voice: Voice, { lesson = '', line }: Known = {}): Demonstration | null {
    const { ply, previous } = context;
    const steps = uci === ply.evidence?.best?.moves[0] ? better(context, ideas, voice) : alsoGood(context, ideas, uci, voice, line);
    return steps.length ? { question: 'play', about: 'instead', beats: told(new Tape(ply.fen).back(ply.fen, previous?.uci ?? null).play(steps).add([lesson]).beats, { fen: ply.fen, uci }, voice) } : null;
}

// —— « Pourquoi ? » ——

function why(context: Context, ideas: readonly Idea[], punishes: Blow | null, voice: Voice): Answer | null {
    const { ply, previous } = context;
    const after = play(ply.fen, ply.uci)?.after;
    if (!after) return null;
    const tape = new Tape(after);
    if (!isError(ply.class)) {
        const steps = merits(context, ideas, punishes, voice);
        return steps.length ? { about: 'move', beats: tape.back(ply.fen, previous?.uci ?? null).play(steps).beats } : null;
    }
    const mistake = mistakeOf(ideas);
    const blow = mistake?.blow ?? sprung(after, ply.evidence?.reply?.moves, ideas);
    if (!blow) return { about: 'move', beats: tape.play(ending(context, mistake, voice)).beats };
    const tale = taleOf(blow, context, ideas);
    if (mistake?.cause !== 'chance') return { about: 'move', beats: tape.play(unfold(tale, voice)).beats };
    // What it missed: the board as it was, what there was to see, and the move.
    const seen = situation({ ...tale, past: true }, voice, lastMove(context));
    return { about: 'chance', beats: tape.back(ply.fen, previous?.uci ?? null).play([...(seen ? [seen] : []), ...unfold({ ...tale, past: true, seen: !!seen }, voice)]).beats };
}

/** The trap has closed on a recapture (Reasoning.ts): what the answer takes. */
function sprung(after: string, reply: readonly Uci[] = [], ideas: readonly Idea[]): Blow | null {
    return ideas.some((idea) => idea.kind === 'tactic' && idea.branch === 'fell') ? captureIn(after, reply) : null;
}

// —— « Que jouer ? » ——

function toPlay(context: Context, ideas: readonly Idea[], voice: Voice, lesson: string): Answer | null {
    const { ply, previous } = context;
    const after = play(ply.fen, ply.uci)?.after;
    if (!after) return null;
    const tape = new Tape(after);
    if (voice.viewer !== null && !isMine(sideOfFen(ply.fen), voice)) return { about: 'answer', beats: tape.play(answer(context, ideas, voice)).beats };
    const steps = better(context, ideas, voice);
    if (!steps.length) return null;
    tape.back(ply.fen, previous?.uci ?? null).play(steps);
    const simpler = easier(context, ideas, voice);
    if (simpler) tape.back(ply.fen, previous?.uci ?? null).take(simpler);
    return { about: mistakeOf(ideas)?.cause === 'chance' ? 'chance' : 'instead', beats: tape.add([lesson]).beats, ...(steps[0]!.bare && !simpler ? { bare: true } : {}) };
}

// —— The answer, as it is put together ——

/** The moves played one after the other, and what is said and drawn on the boards they lead to. */
class Tape {
    readonly beats: Beat[] = [];
    private boards: Board[] = [];
    private at: string;

    /** @param fen the board as it stands: after the move shown */
    constructor(fen: string) {
        this.at = fen;
    }

    get fen(): string {
        return this.at;
    }

    /** The move shown is taken back. */
    back(fen: string, last: Uci | null): this {
        this.at = fen;
        this.boards.push({ fen, last });
        return this;
    }

    take({ moves, phrases, draw }: Step): this {
        for (const move of moves) this.boards.push({ fen: move.after, last: move.lan, move });
        this.at = moves.at(-1)?.after ?? this.at;
        const sketch = new Sketch(this.at);
        draw?.(sketch);
        this.beats.push(tinted({ boards: this.boards, phrases: phrases.filter(Boolean), shapes: sketch.done() }));
        this.boards = [];
        return this;
    }

    play(steps: readonly Step[]): this {
        for (const step of steps) this.take(step);
        return this;
    }

    /** A word more on the last board. */
    add(phrases: readonly string[]): this {
        this.beats.at(-1)?.phrases.push(...phrases.filter(Boolean));
        return this;
    }
}
