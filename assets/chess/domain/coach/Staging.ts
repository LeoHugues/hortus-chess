import type { Move } from 'chess.js';
import { between, other, Position, RAY_ROLES, type Side } from '../board/Position.ts';
import type { Square, Uci } from '../types.ts';
import type { Cast } from './Cast.ts';
import type { Demonstration } from './Demonstration.ts';
import type { Blow, Mistake, Remedy } from './Mistake.ts';
import { reasonSentences } from './MistakeWords.ts';
import type { Idea } from './Reasoning.ts';
import { type Actor, type IdeaLine, ideaLine, play } from './Scene.ts';
import { type InsightArrow, type InsightShape, type InsightTone, MAX_ARROWS } from './Shapes.ts';
import { Sketch } from './Sketch.ts';
import type { Theme } from './Tagger.ts';
import { move, toneFor, type Voice } from './Voice.ts';
import { lineWords, remedyFor, sentence, simplerSentence } from './Words.ts';

/**
 * Michel's scenes: a board, what he draws on it, what he says of it. The three come from the same fact (an idea of
 * Reasoning.ts), so that the drawing always shows what the sentence tells.
 *
 * A mistake has two of them, never one over the other: why, on the board after the move; what to play, on the board
 * before it. A chance missed, a move no one could explain, have the second alone. A good move has one, about what it does.
 */
export interface Scene {
    on: Stage;
    phrases: string[];
    shapes: InsightShape[];
}

/** The board of a scene: after the move commented, or before it. */
export type Stage = 'after' | 'before';

/** An idea on its board, before the scenes are put together. `on` null: words with no board of their own. */
export interface Panel {
    on: Stage | null;
    phrases: string[];
    shapes: InsightShape[];
}

/** The two boards of a move. */
export interface Boards {
    before: string;
    after: string;
}

/**
 * The panels in scenes: a scene has one message, so that two drawings never share a board, and that a drawing never comes
 * with the words of another idea; what has no drawing of its own goes with what was just said on the same board.
 */
export function stage(panels: readonly Panel[]): Scene[] {
    const scenes: Scene[] = [];
    let waiting: string[] = [];
    for (const { on, phrases, shapes } of panels) {
        if (!phrases.length && !shapes.length) continue;
        const last = scenes.at(-1);
        if (on === null) {
            if (last) last.phrases.push(...phrases);
            else waiting.push(...phrases);
        } else if (last?.on === on && (!shapes.length || shows(last.shapes, shapes))) {
            last.phrases.push(...phrases);
        } else {
            scenes.push({ on, phrases: [...waiting, ...phrases], shapes });
            waiting = [];
        }
    }
    return waiting.length ? [{ on: 'after', phrases: waiting, shapes: [] }] : scenes;
}

/** Whether a drawing already shows the move another one is about. */
function shows(shapes: readonly InsightShape[], others: readonly InsightShape[]): boolean {
    const first = (all: readonly InsightShape[]) => all.find((shape): shape is InsightArrow => shape.kind === 'arrow');
    const [here, there] = [first(shapes), first(others)];
    return !!here && !!there && here.from === there.from && here.to === there.to && here.tone === there.tone;
}

/** The moves drawn in a scene take, in its words, the colour of their arrow; written the same (« axb4 », then « axb4 »), each its own. */
export function tinted(scene: Scene): Scene {
    const drawn = scene.shapes.flatMap((shape) => (shape.kind === 'arrow' && shape.san ? [shape as InsightArrow & { san: string }] : []));
    if (!drawn.length) return scene;
    const paint = (phrase: string) => phrase.replace(/<strong>([^<]*)<\/strong>/g, (whole, san: string) => {
        const same = drawn.filter((arrow) => arrow.san === san);
        if (same.length > 1) drawn.splice(drawn.indexOf(same[0]!), 1);
        return same.length ? `<strong class="tone-${same[0]!.tone}">${san}</strong>` : whole;
    });
    return { ...scene, phrases: scene.phrases.map(paint) };
}

/** What a move is good for and threatens nobody with: an idea, the opponent's too, as in its words. */
const QUIET: ReadonlySet<Idea['kind']> = new Set<Idea['kind']>(['develops', 'passedPawn', 'trade', 'unpins', 'parries']);

/**
 * What Michel says and draws for an idea.
 * @param answer the best answer to the move, when the engine gave it: green as soon as the reader is the one to play it
 */
export function panelsOf(idea: Idea, boards: Boards, voice: Voice, answer?: Uci): Panel[] {
    const said = sentence(idea, voice);
    const phrases = said ? [said] : [];
    switch (idea.kind) {
        case 'mistake':
            return [mistakePanel(idea.mistake!, reasonSentences(idea.mistake!, voice, !!idea.light), boards, voice, answer)];
        case 'better': {
            const panels: Panel[] = [{ on: 'before', phrases, shapes: toPlay(boards.before, idea.line!.moves[0]!, idea.mistake?.remedy) }];
            const simpler = simplerSentence(idea, voice);
            if (simpler) panels.push({ on: 'before', phrases: [simpler], shapes: toPlay(boards.before, idea.simpler!.line.moves[0]!) });
            return panels;
        }
        case 'answer':
            // Named by the reason already, or played: nothing more to show.
            return [{ on: 'after', phrases, shapes: idea.detail?.includes('told') ? [] : toPlay(boards.after, idea.line!.moves[0]!, idea.remedy) }];
        default: {
            const sketch = new Sketch(boards.after);
            const tone = QUIET.has(idea.kind) ? 'idea' : toneFor(idea.by, voice);
            // The trap closed: the move that wins is the one to play.
            draw(sketch, idea, tone, tone === 'idea' && idea.branch === 'fell' && idea.line?.moves[2] === answer ? 'best' : tone);
            return [{ on: 'after', phrases, shapes: sketch.done() }];
        }
    }
}

/**
 * The scenes of a move of the line he plays out: what it is played for, then what it does, each with its drawing; what the
 * line leads to.
 * @param head the move, as he names it
 * @param read what the move does: its ideas, or the scenes of an older review
 */
export function lineScenes(shown: Demonstration, step: number, head: string, read: { ideas?: readonly Idea[]; scenes: readonly Scene[] }, boards: Boards, voice: Voice): Scene[] {
    const { before, kept, after } = lineWords<Scene>(shown, step, read.ideas ?? read.scenes, voice);
    const own: Panel = { on: 'after', phrases: [head], shapes: step === 0 && shown.better ? served(shown.better, boards.after) : [] };
    const does = kept.flatMap((it) => ('kind' in it ? panelsOf(it, boards, voice) : [it]));
    const words = (phrases: string[]): Panel => ({ on: null, phrases, shapes: [] });
    return stage([own, words(before), ...does, words(after)]).map(tinted);
}

/** What a better move is for, once it is on the board. */
export function served(better: Idea, fen: string): InsightShape[] {
    const remedy = remedyFor(better);
    const sketch = new Sketch(fen);
    if (remedy) purpose(sketch, remedy, true);
    return sketch.done();
}

/** A tactic that starts with the first move of a line, on the board before it: the reader's to play, or the opponent's to fear. */
export function tacticAhead(fen: string, moves: readonly Uci[], by: Side, theme: Theme, cast: Cast, tone: 'idea' | 'threat'): InsightShape[] {
    const sketch = new Sketch(fen);
    tactic(sketch, { kind: 'tactic', by, ...cast, theme, line: ideaLine(fen, moves) }, tone, tone === 'idea' ? 'best' : tone);
    return sketch.done();
}

/** A move to play and nothing else, with what it does. */
export function toPlay(fen: string, uci: Uci, remedy?: Remedy): InsightShape[] {
    const sketch = new Sketch(fen);
    if (sketch.arrow(uci, 'best') && remedy) purpose(sketch, remedy);
    return sketch.done();
}

// —— A mistake ——

function mistakePanel(mistake: Mistake, phrases: string[], boards: Boards, voice: Voice, answer: Uci | undefined): Panel {
    const { blow, by } = mistake;
    if (!blow) {
        // Drawn, or the king that has moved: the king is what to look at. Nothing found: the words go with the better move.
        const sketch = new Sketch(boards.after);
        const board = Position.fromFen(boards.after);
        const harm = toneFor(by === 'w' ? 'b' : 'w', voice);
        if (mistake.cause === 'wasted') sketch.ring(board.king(by === 'w' ? 'b' : 'w') ?? undefined, harm);
        else if (mistake.cause === 'endgame') sketch.ring(board.king(by) ?? undefined, toneFor(by, voice));
        else if (mistake.uncastled) sketch.ring(mistake.moved.square, harm);
        const shapes = sketch.done();
        return { on: shapes.length ? 'after' : null, phrases, shapes };
    }
    const on: Stage = samePlacement(blow.line.fen, boards.before) ? 'before' : 'after';
    const sketch = new Sketch(boards[on]);
    const tone = toneFor(blow.by, voice);
    // Green, the move the reader has to play: the first one, and no other. What it leads to is the idea.
    const first: InsightTone = tone === 'idea' && (on === 'before' || blow.line.moves[0] === answer) ? 'best' : tone;
    const last = lastNamed(blow, phrases);
    for (let i = 0; i <= last; i++) sketch.arrow(blow.line.moves[i], i % 2 ? 'reply' : i ? tone : first);
    if (blow.next) sketch.arrow(blow.next.uci, tone);
    if (blow.motif === 'promotion' && last < 0) sketch.line(blow.striker.square, blow.line.moves[blow.at]!.slice(2, 4), tone);
    strike(sketch, blow, tone, last === blow.at);
    return { on, phrases, shapes: sketch.done() };
}

/** The last move of the blow that the words name, as far as the arrows go: the line is drawn up to there. */
function lastNamed(blow: Blow, phrases: readonly string[]): number {
    const words = phrases.join(' ');
    // A pawn on its way to the last rank, further than the arrows go: its road is drawn, not its moves.
    if (blow.motif === 'promotion' && blow.at >= MAX_ARROWS) return -1;
    return blow.line.sans.slice(0, MAX_ARROWS).reduce((last, san, i) => (words.includes(move(san)) ? i : last), -1);
}

/**
 * What a blow is after: its targets ringed; as long as it is the last move drawn, a line to each of them from the piece
 * that strikes, through the one in between for a pin, a skewer, an attack uncovered.
 */
function strike(sketch: Sketch, blow: Blow, tone: InsightTone, struck = true): void {
    const { striker, targets, through, motif } = blow;
    const [first, second] = targets;
    if (struck || blow.next) {
        if (motif === 'pin' && through) sketch.line(striker.square, through.square, tone);
        else if (motif === 'skewer' && second) sketch.line(striker.square, second.square, tone);
        else if (motif === 'discovery' && first) {
            sketch.line(striker.square, first.square, tone);
            if (second && through) sketch.line(through.square, second.square, tone);
        } else if (['fork', 'attack', 'chase', 'trap'].includes(motif)) for (const target of targets) sketch.line(striker.square, target.square, tone);
    }
    for (const square of blow.marks ?? targets.map((t) => t.square)) sketch.ring(square, tone);
}

/**
 * What the move to play does, once it is drawn: what it takes, guards or attacks.
 * @param done the move is on the board already: what it takes is no longer there
 */
function purpose(sketch: Sketch, remedy: Remedy, done = false): void {
    const { piece, blow, line } = remedy;
    const played = play(line.fen, line.moves[0]!);
    if (!played) return;
    const board = Position.fromFen(played.after);
    switch (remedy.does) {
        case 'takes': case 'retakes': case 'removes':
            if (!done) sketch.ring(piece?.square, 'idea');
            break;
        case 'queens':
            if (!done) sketch.ring(played.to, 'idea');
            break;
        case 'guards': case 'covers':
            if (piece && board.attacks(played.to).includes(piece.square)) sketch.line(played.to, piece.square, 'idea');
            sketch.ring(piece?.square, 'idea');
            break;
        case 'strikes':
            if (blow?.next) sketch.arrow(blow.next.uci, 'idea');
            // « Qui cloue sa tour d7 »: the piece pinned, and not what it lets go.
            if (blow) strike(sketch, blow.motif === 'pin' ? { ...blow, marks: undefined, targets: blow.targets.slice(0, 1) } : blow, 'idea');
            break;
        case 'mate': case 'check':
            checks(sketch, board, 'idea');
            break;
        default:
            break;
    }
}

// —— What a move does ——

/** @param first the colour of the first move drawn, when its side plays it */
function draw(sketch: Sketch, idea: Idea, tone: InsightTone, first = tone): void {
    const [a, b, c] = idea.actors;
    const board = Position.fromFen(sketch.fen);
    switch (idea.kind) {
        case 'tactic':
        case 'threat':
            tactic(sketch, idea, tone, first);
            break;
        case 'mates': {
            // As far as it is told, move by move; further, the king it falls on.
            const { moves } = idea.line!;
            if (idea.detail === 'next') moves.slice(0, moves.length > 3 ? 1 : 3).forEach((uci, i) => sketch.arrow(uci, i % 2 ? 'reply' : tone));
            else if (moves.length === 2) {
                if (idea.detail !== 'threat') sketch.arrow(moves[0], 'reply');
                sketch.arrow(moves[1], tone);
            }
            sketch.ring(a?.square, tone);
            break;
        }
        case 'parries':
            // The threat is no more: what is drawn is the piece now guarded, when that is how.
            if (a && board.at(a.square)?.side === idea.by) {
                const guard = moverOf(idea, sketch.fen);
                if (guard && board.attacks(guard).includes(a.square)) {
                    sketch.line(guard, a.square, tone);
                    sketch.ring(a.square, tone);
                }
            }
            break;
        case 'pins':
            if (a && c) sketch.line(a.square, c.square, tone);
            sketch.ring(b?.square, tone);
            break;
        case 'unpins':
            sketch.ring(b?.square, tone);
            break;
        case 'trade':
            if (idea.detail === 'offer' && a && b) sketch.line(a.square, b.square, tone);
            break;
        case 'structure':
            for (const uci of comingTo(idea.actors, idea.line, sketch.fen)) sketch.arrow(uci, 'reply');
            for (const pawn of idea.actors) sketch.ring(pawn.square, tone);
            break;
        case 'passedPawn':
            if (a) sketch.line(a.square, `${a.square[0]}${a.side === 'w' ? 8 : 1}`, tone);
            break;
        case 'develops':
            if (a) centre(sketch, a, idea.detail?.split(',').filter(Boolean) ?? [], tone);
            break;
        case 'check':
        case 'mate':
            checks(sketch, board, tone);
            break;
        default:
            break;
    }
}

/**
 * A tactic of the move, or the one it threatens. The moves that show it first: the threat, the trap up to the move that
 * wins, a tactic to come up to where its pieces are in place; then those pieces, from where they stand on the board shown.
 */
function tactic(sketch: Sketch, idea: Pick<Idea, 'kind' | 'by' | 'actors' | 'line' | 'branch' | 'theme' | 'at' | 'toll'>, tone: InsightTone, first: InsightTone): void {
    const { line, branch, theme, actors, by, at = 1 } = idea;
    if (!line) return;
    const road = new Road(line, sketch.fen);
    const board = Position.fromFen(sketch.fen);
    const until = branch ? Math.max(3, at) : idea.kind === 'threat' || at > road.done ? at : 0;
    for (let k = road.done; k < until; k++) sketch.arrow(line.moves[k], k % 2 ? 'reply' : k === road.done ? first : tone);
    const ring = (actor: Actor | undefined) => sketch.ring(actor && road.home(actor, at), tone);
    const [a, b, c, d] = actors;
    // The trap closed on the piece it wins. The line may stop short of it: the only one there is, of the kind the words name.
    if (branch && at < until) {
        const [named] = idea.toll?.won ?? [];
        const [only, ...others] = named && named !== 'p' ? board.all(other(by)).filter(([, p]) => p.role === named) : [];
        return sketch.ring(road.prize(by, until - 1) ?? (others.length ? undefined : only?.[0]) ?? road.taken(until - 1), tone);
    }
    switch (theme) {
        case 'fork':
            for (const target of [b, c]) {
                if (a && target) sketch.line(a.square, target.square, tone);
                ring(target);
            }
            break;
        case 'pin':
        case 'skewer':
            if (a && c) sketch.line(a.square, c.square, tone);
            ring(b);
            if (theme === 'skewer') ring(c);
            break;
        case 'discoveredAttack':
            if (a && b) sketch.line(a.square, b.square, tone);
            ring(b);
            if (c && d && !later(idea)) {
                sketch.line(c.square, d.square, tone);
                ring(d);
            }
            break;
        case 'doubleCheck':
            for (const checker of [a, b]) if (checker && c) sketch.line(checker.square, c.square, tone);
            ring(c);
            break;
        case 'deflection':
            // What the piece drawn away was guarding.
            if (a && b) sketch.line(a.square, b.square, tone);
            ring(b);
            break;
        case 'capturingDefender':
            ring(b);
            break;
        case 'hangingPiece':
            if (until) ring(a);
            break;
        case 'promotion': {
            // The pawn takes its last step, or has a way to go.
            const step = until ? line.moves[until - 1]! : '';
            if (step[4]) sketch.ring(road.taken(until - 1), tone);
            else if (a) {
                sketch.line(a.square, `${a.square[0]}${a.side === 'w' ? 8 : 1}`, tone);
                if (step.slice(2, 4) !== a.square) ring(a);
            }
            break;
        }
        case 'trappedPiece':
        case 'exposedKing':
            ring(a);
            break;
        default:
            if (idea.kind === 'threat') {
                // What it takes, or the king it checks.
                if (a) ring(a);
                else if (/[+#]/.test(line.sans[0]!)) sketch.ring(board.king(other(by)) ?? undefined, tone);
            } else if (a && !theme) {
                // The piece that falls, and the one that attacks it already.
                const hunters = board.attackers(by, road.home(a, at));
                const played = line.moves[road.done - 1]?.slice(2, 4);
                const hunter = hunters.find((square) => square === played) ?? hunters[0];
                if (hunter) sketch.line(hunter, road.home(a, at), tone);
                ring(a);
            }
    }
}

/** A tactic whose pieces are not in place yet. */
const later = (idea: Pick<Idea, 'at'>): boolean => (idea.at ?? 1) >= 3;

/** A piece in play and the squares of the centre it holds. */
function centre(sketch: Sketch, piece: Actor, squares: readonly Square[], tone: InsightTone): void {
    if (RAY_ROLES.has(piece.role)) for (const square of squares) if (!squares.some((s) => between(piece.square, s).includes(square))) sketch.line(piece.square, square, tone);
    for (const square of squares.slice(0, 2)) sketch.spot(square, tone);
}

/** The pieces that give check, and their king. */
function checks(sketch: Sketch, board: Position, tone: InsightTone): void {
    const king = board.king(board.turn);
    if (king) for (const from of board.checkers()) sketch.line(from, king, tone);
}

// —— The lines of the ideas, seen from the board shown ——

const samePlacement = (a: string, b: string): boolean => a.split(' ')[0] === b.split(' ')[0];

/** The line of an idea seen from the board shown: it may start before the move commented. */
class Road {
    /** How many of its moves are on the board already. */
    readonly done: number;
    private readonly moves: Move[] = [];

    constructor(line: IdeaLine, shown: string) {
        let at = line.fen;
        let done = samePlacement(at, shown) ? 0 : -1;
        for (const uci of line.moves) {
            const next = play(at, uci);
            if (!next) break;
            this.moves.push(next);
            at = next.after;
            if (done < 0 && samePlacement(at, shown)) done = this.moves.length;
        }
        this.done = Math.max(0, done);
    }

    /** The moves still to be played. */
    get coming(): Move[] {
        return this.moves.slice(this.done);
    }

    /** Where a piece seen on a square once `at` moves are played (taken there by the last of them, perhaps) stands on the board shown. */
    home({ square, side }: Pick<Actor, 'square' | 'side'>, at: number): Square {
        let from = square;
        for (let k = Math.min(at, this.moves.length) - 1; k >= this.done; k--) {
            const move = this.moves[k]!;
            // Back along its own moves: another side's move there is the one that takes it.
            if (move.to === from && move.color === side) from = move.from;
        }
        return from;
    }

    /** Where the piece a move takes stands on the board shown. */
    taken(k: number): Square | undefined {
        const move = this.moves[k];
        return move?.captured ? this.home({ square: move.flags.includes('e') ? `${move.to[0]}${move.from[1]}` : move.to, side: other(move.color) }, k) : undefined;
    }

    /** Where the first piece a side takes from the k-th move on stands on the board shown; a pawn does not count. */
    prize(by: Side, from: number): Square | undefined {
        const k = this.moves.findIndex((move, i) => i >= from && move.color === by && !!move.captured && move.captured !== 'p');
        return k < 0 ? undefined : this.taken(k);
    }
}

/** The moves of a line until some pieces stand where they are said to. */
function comingTo(pieces: readonly Actor[], line: IdeaLine | undefined, fen: string): Uci[] {
    const coming = line ? new Road(line, fen).coming : [];
    const there = (at: string) => {
        const board = Position.fromFen(at);
        return pieces.every((p) => board.at(p.square)?.role === p.role && board.at(p.square)?.side === p.side);
    };
    if (there(fen)) return [];
    const last = coming.findIndex((move) => there(move.after));
    return coming.slice(0, last + 1).map((move) => move.lan);
}

/** The square of the piece that has just moved, for an idea about the threat it answers. */
function moverOf(idea: Idea, fen: string): Square | null {
    // The threat was read on the board before the move: the piece on a square it did not hold there.
    const before = Position.fromFen(idea.line!.fen);
    for (const [square, piece] of Position.fromFen(fen).all(idea.by)) {
        const was = before.at(square);
        if (!was || was.side !== piece.side || was.role !== piece.role) return square;
    }
    return null;
}
