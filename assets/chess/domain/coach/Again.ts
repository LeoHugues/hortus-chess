import { Chess, type Move } from 'chess.js';
import { play } from '../board/Legal.ts';
import type { Side } from '../board/Position.ts';
import { type PhaseStarts, phaseStarts } from '../GameReport.ts';
import type { PuzzleStart } from '../LichessPuzzle.ts';
import { asAnswer, classify, isError, type MoveClass } from '../Review.ts';
import type { Uci } from '../types.ts';
import type { Demonstration, Question } from './Demonstration.ts';
import { LINE_PLIES, type LineSearch, nullMoveFen, type ProbeLine, retakes } from './Evidence.ts';
import { type CoachedPly, type CoachOptions, GameCoach, type PlayedMove } from './GameCoach.ts';
import type { Moment } from './Journey.ts';
import type { Quiz } from './Quiz.ts';
import { sideOfFen, winFor } from './Scene.ts';

/**
 * A mistake of a game served again: « Mes erreurs », a step of the session, a position sent by a friend. The coach reads it as
 * in the review it comes from (GameCoach.ts), with the engine's lines kept there, so that the reasons, the boards and the
 * rule are the same. A move tried in its place is judged by the engine, then read the same way. So is a wrong move of a puzzle:
 * nobody has played it in a game, but the coach has the same things to say of it.
 */

/** The position, as the server sends it (App\Training\MistakeSheet). */
export interface Served {
    fen: string;
    /** The move played, as the game has it: « 12. Fxe5 ». */
    played: string;
    best: Uci;
    /** The game, and the place of the move in it (from 1); none for a friend's position. */
    pgn: string | null;
    ply: number;
    /** What its review kept of the moves around this one, from the place `from`. */
    around: { from: number; plies: CoachedPly[] } | null;
    /** The opponent's move that led to it, when there is no game to read it in. */
    previous?: PlayedMove | null;
    /** What there was to play, when it is known: the solution of a puzzle, from its next move. */
    solution?: readonly Uci[];
    /** The opponent has just erred: what a puzzle starts with. */
    given?: boolean;
}

/** What came of a move tried. */
export interface Tried {
    /** The engine's move, or another that would have been no mistake. */
    holds: boolean;
    /** What it is for, when it holds; else what it allows. Null when telling it would give the move to find away. */
    shown: Demonstration | null;
    /** The stop it would have been in a review. */
    moment: Moment | null;
    /** The evaluation a wrong move leads to, from White's point of view. */
    worth?: Worth;
}

const SEARCH = { depth: 14, movetime: 1500 };
/** What the opponent was threatening; how a line known to be won goes on. */
const SHORT = { depth: 9, movetime: 400 };
/** A move of the game nobody has judged. */
const UNREAD: Omit<CoachedPly, 'san'> = { cp: null, mate: null, best: null, bestSan: null, class: 'good', loss: 0 };

type Worth = Pick<CoachedPly, 'cp' | 'mate'>;
const costOf = (best: Worth, reply: Worth, side: Side): number => Math.max(0, winFor(best, side) - winFor(reply, side));

/** The verdict of a review on a move tried. @param led the position before the opponent's move, when its evaluation is known */
function verdict(best: Worth, reply: Worth, led: Worth | null | undefined, side: Side): MoveClass {
    const cost = classify(costOf(best, reply, side), false, false);
    return led && (led.cp !== null || led.mate !== null) ? asAnswer(cost, { before: winFor(best, side), after: winFor(reply, side), given: winFor(led, side) }) : cost;
}

/** What the engine plays from a position, its evaluation from White's point of view; nothing where the game is over. */
async function lineFrom(fen: string, search: LineSearch, limits = SEARCH): Promise<ProbeLine | null> {
    if (new Chess(fen).isGameOver()) return { moves: [], cp: 0, mate: null };
    const found = await search(fen, limits);
    const sign = sideOfFen(fen) === 'w' ? 1 : -1;
    return found && { moves: found.pv, cp: found.cp === null ? null : found.cp * sign, mate: found.mate === null ? null : found.mate * sign };
}

/** The solution of a puzzle as a line of the engine's: it stops where it is won, the engine goes on from there. */
async function solutionFrom(fen: string, moves: readonly Uci[], search: LineSearch): Promise<ProbeLine | null> {
    const end = moves.reduce((at, uci) => play(at, uci)!.after, fen);
    if (new Chess(end).isCheckmate()) return { moves: [...moves], cp: null, mate: Math.ceil(moves.length / 2) * (sideOfFen(fen) === 'w' ? 1 : -1) };
    const then = await lineFrom(end, search, SHORT);
    return then && { ...then, moves: [...moves, ...then.moves].slice(0, LINE_PLIES) };
}

/** A wrong move in a puzzle, as a position to explain. @param found how many moves had been played, the opponent's first one included */
export function missedIn({ fen, moves }: Pick<PuzzleStart, 'fen' | 'moves'>, found: number, wrong: Uci): Served {
    let at = fen;
    let previous: PlayedMove | null = null;
    for (const lan of moves.slice(0, found)) {
        previous = { before: at, lan };
        at = play(at, lan)!.after;
    }
    return { fen: at, played: play(at, wrong)!.san, best: moves[found]!, pgn: null, ply: found + 1, around: null, previous, solution: moves.slice(found), given: found === 1 };
}

/** The game up to the mistake, and one move further: what else would have punished it. Without it, the mistake alone. */
function gameOf({ fen, played, pgn, ply, previous }: Served): { moves: Move[]; own: Move } {
    if (pgn) {
        const game = new Chess();
        game.loadPgn(pgn);
        const moves = game.history({ verbose: true }).slice(0, ply + 1);
        const own = moves[ply - 1];
        if (own) return { moves, own };
    }
    const own = new Chess(fen).move(played.replace(/^\d+[.…]+\s*/, ''));
    const led = previous ? play(previous.before, previous.lan) : null;
    return { moves: led ? [led, own] : [own], own };
}

export class Again {
    private reader: GameCoach | null;
    private reading: Promise<void> | null = null;

    private constructor(private readonly plies: CoachedPly[], private readonly moves: readonly PlayedMove[], private readonly phases: PhaseStarts, private readonly best: Uci, private readonly puzzle: Pick<Served, 'solution' | 'given'>, private readonly options: CoachOptions) {
        // Its review kept the lines that explain it.
        this.reader = this.plies[this.index]!.evidence?.best?.moves[0] === best ? this.readWith(plies, moves) : null;
    }

    static of(served: Served, options: Omit<CoachOptions, 'only'>): Again {
        const { best, around } = served;
        const { moves, own } = gameOf(served);
        const plies = moves.map((move, i): CoachedPly => around?.plies[i + 1 - around.from] ?? { ...UNREAD, san: move.san, ...(move === own ? { class: 'blunder', best } : {}) });
        return new Again(plies, moves, phaseStarts([moves[0]!.before, ...moves.map(({ after }) => after)]), best, served, { ...options, only: moves.indexOf(own) });
    }

    /** A mistake of the review on the screen, tried again there (its index from 0). */
    static at(index: number, plies: readonly CoachedPly[], moves: readonly PlayedMove[], phases: PhaseStarts, options: Omit<CoachOptions, 'only'>): Again {
        return new Again([...plies], moves, phases, plies[index]!.best!, {}, { ...options, only: index });
    }

    /** The place of the mistake among the moves (from 0). */
    private get index(): number {
        return this.options.only!;
    }

    private readWith(plies: readonly CoachedPly[], moves: readonly PlayedMove[]): GameCoach | null {
        return GameCoach.of(plies, moves, this.phases, this.options);
    }

    /** The lines its review did not keep (an older one, a friend's position) are asked of the engine, once. */
    prepare(search: LineSearch): Promise<void> {
        if (this.reader) return Promise.resolve();
        return (this.reading ??= this.complete(search).finally(() => (this.reading = null)));
    }

    private async complete(search: LineSearch): Promise<void> {
        const { index } = this;
        const { before: fen, lan } = this.moves[index]!;
        const best = await this.toPlay(search);
        const reply = best && (await lineFrom(play(fen, lan)!.after, search));
        if (!best || !reply) return;
        const ply = this.puzzle.solution ? { ...this.plies[index]!, class: await this.missed(best, reply, search) } : this.plies[index]!;
        this.plies[index] = { ...ply, evidence: { best, reply, recaptures: await retakes({ fen, uci: lan, class: ply.class }, { best, reply }, search) } };
        // What the opponent was threatening.
        const passed = index ? nullMoveFen(fen) : null;
        const threat = passed && (await lineFrom(passed, search, SHORT));
        if (threat) this.plies[index - 1] = { ...this.plies[index - 1]!, evidence: { threat, reply: best } };
        this.reader = this.readWith(this.plies, this.moves);
    }

    /** The best move, and what follows it. */
    private async toPlay(search: LineSearch): Promise<ProbeLine | null> {
        const { before: fen } = this.moves[this.index]!;
        if (this.puzzle.solution) return solutionFrom(fen, this.puzzle.solution, search);
        const first = play(fen, this.best);
        const then = first && (await lineFrom(first.after, search));
        return then && { ...then, moves: [this.best, ...then.moves] };
    }

    /** What a review would call a wrong move of a puzzle, for what it costs: the reason depends on it (Mistake.ts). */
    private async missed(best: ProbeLine, reply: ProbeLine, search: LineSearch): Promise<MoveClass> {
        const led = this.puzzle.given ? await lineFrom(this.before!.before, search, SHORT) : null;
        const cost = verdict(best, reply, led, sideOfFen(this.played.before));
        // Nearly as good as the solution: there was still something to find.
        return isError(cost) ? cost : 'miss';
    }

    /** The move of the game. */
    get played(): PlayedMove {
        return this.moves[this.index]!;
    }

    /** The move that led to the position, when it is known. */
    get before(): PlayedMove | null {
        return this.moves[this.index - 1] ?? null;
    }

    /** The engine's line from the position, its move first. */
    get line(): readonly Uci[] {
        return this.plies[this.index]!.evidence?.best?.moves ?? [this.best];
    }

    /** The stop of the review: its titles, its question, its rule. Null when nothing can be read in it. */
    get moment(): Moment | null {
        return this.reader?.moments[0] ?? null;
    }

    /** What it teaches, as it is kept with the mistake (App\Training\Lessons): « subtle » when it has no name, null until it is read. */
    get lesson(): string | null {
        return this.reader && (this.reader.lessonOf(this.index) ?? 'subtle');
    }

    /** « Pourquoi ? », about the move of the game; « Que jouer ? », in its place. */
    demonstrate(question: Question): Demonstration | null {
        return this.reader?.demonstrate(this.index, question) ?? null;
    }

    /** The move to find. @param named the problem is named, as at the stop; else there is only the board */
    ask(named: boolean): Quiz | null {
        return this.reader?.askAgain(this.index, named) ?? null;
    }

    /** What a move tried is for, or what it allows. */
    async judge(uci: Uci, search: LineSearch): Promise<Tried> {
        const { index, reader } = this;
        const { before: fen, lan } = this.moves[index]!;
        const ply = this.plies[index]!;
        const move = play(fen, uci)!;
        const found = reader?.tried(index, uci) ?? null;
        if (found || uci === this.best || move.san.endsWith('#')) return { holds: true, shown: found, moment: this.moment };
        if (uci === lan) return this.refuted(ply, this.moves[index]!);
        const reply = await lineFrom(move.after, search);
        const best = ply.evidence?.best;
        if (!reply || !best) return { holds: false, shown: null, moment: null };
        const quality = verdict(best, reply, this.plies[index - 2], move.color);
        if (!isError(quality)) return { holds: true, shown: reader?.tried(index, uci, { ...reply, moves: [uci, ...reply.moves] }) ?? null, moment: this.moment };
        const recaptures = [...(ply.evidence?.recaptures ?? []).filter(({ of }) => of === 'best'), ...(await retakes({ fen, uci, class: quality }, { reply }, search))];
        return this.refuted({ ...ply, san: move.san, class: quality, loss: costOf(best, reply, move.color), cp: reply.cp, mate: reply.mate, evidence: { best, reply, recaptures } }, { before: fen, lan: uci });
    }

    /**
     * What a wrong move allows. Of a chance left again, what there was to take is the move to find, and is not told: the move is
     * read by itself, and shown when it loses something all the same.
     */
    private refuted(ply: CoachedPly, move: PlayedMove): Tried {
        const { index } = this;
        const worth = { cp: ply.cp, mate: ply.mate };
        const readAs = (own: CoachedPly): GameCoach | null => this.readWith([...this.plies.slice(0, index), own], [...this.moves.slice(0, index), move]);
        const reader = readAs(ply);
        const moment = reader?.moments[0] ?? null;
        if (moment?.kind !== 'chance') return { holds: false, shown: moment && reader!.demonstrate(index, 'why'), moment, worth };
        const { best: _, ...evidence } = ply.evidence!;
        const alone = readAs({ ...ply, evidence });
        return alone?.losesAt(index) ? { holds: false, shown: alone.demonstrate(index, 'why'), moment: alone.moments[0]!, worth } : { holds: false, shown: null, moment, worth };
    }
}
