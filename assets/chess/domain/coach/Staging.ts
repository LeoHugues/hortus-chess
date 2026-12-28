import type { Move } from 'chess.js';
import { between, other, Position, RAY_ROLES, type Side } from '../board/Position.ts';
import type { Square, Uci } from '../types.ts';
import type { Cast } from './Cast.ts';
import { hinted } from './BeatWords.ts';
import type { Blow, Mistake } from './Mistake.ts';
import { reasonSentences } from './MistakeWords.ts';
import type { Idea } from './Reasoning.ts';
import { type Actor, type IdeaLine, ideaLine, play } from './Scene.ts';
import { type InsightArrow, type InsightShape, type InsightTone, MAX_ARROWS } from './Shapes.ts';
import { Sketch } from './Sketch.ts';
import type { Theme } from './Tagger.ts';
import { move, toneFor, type Voice } from './Voice.ts';
import { sentence } from './Words.ts';

/**
 * Michel's scenes: what he says of a move, what he draws of it on the board it has just been played on. Both come from the
 * same fact (an idea of Reasoning.ts), so that the drawing always shows what the sentence tells. What needs other boards,
 * why a move is a mistake and what to play instead, is played out when it is asked for (Demonstration.ts).
 */
export interface Scene {
    phrases: string[];
    shapes: InsightShape[];
}

/**
 * What is said of a move, put together: a scene has one message, so that two drawings never share a board, and that a drawing
 * never comes with the words of another idea; what has no drawing of its own goes with what was just said.
 */
export function stage(told: readonly Scene[]): Scene[] {
    const scenes: Scene[] = [];
    for (const { phrases, shapes } of told) {
        if (!phrases.length && !shapes.length) continue;
        const last = scenes.at(-1);
        if (last && (!shapes.length || shows(last.shapes, shapes))) last.phrases.push(...phrases);
        else scenes.push({ phrases: [...phrases], shapes });
    }
    return scenes;
}

/** Whether a drawing already shows the move another one is about. */
function shows(shapes: readonly InsightShape[], others: readonly InsightShape[]): boolean {
    const first = (all: readonly InsightShape[]) => all.find((shape): shape is InsightArrow => shape.kind === 'arrow');
    const [here, there] = [first(shapes), first(others)];
    return !!here && !!there && here.from === there.from && here.to === there.to && here.tone === there.tone;
}

/** The moves drawn in a scene take, in its words, the colour of their arrow; written the same (« axb4 », then « axb4 »), each its own. */
export function tinted<T extends Scene>(scene: T): T {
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
 * @param fen the board the move leaves
 * @param answer the best answer to the move, when the engine gave it: green as soon as the reader is the one to play it
 */
export function sceneOf(idea: Idea, fen: string, voice: Voice, answer?: Uci): Scene {
    if (idea.mistake) return mistaken(idea.mistake, !!idea.light, fen, voice, answer);
    const said = sentence(idea, voice);
    const sketch = new Sketch(fen);
    const tone = QUIET.has(idea.kind) ? 'idea' : toneFor(idea.by, voice);
    // The trap closed: the move that wins is the one to play.
    draw(sketch, idea, tone, tone === 'idea' && idea.branch === 'fell' && idea.line?.moves[2] === answer ? 'best' : tone);
    return { phrases: said ? [said] : [], shapes: sketch.done() };
}

/** A tactic that starts with the first move of a line, on the board before it: the reader's to play, or the opponent's to fear. */
export function tacticAhead(fen: string, moves: readonly Uci[], by: Side, theme: Theme, cast: Cast, tone: 'idea' | 'threat'): InsightShape[] {
    const sketch = new Sketch(fen);
    tactic(sketch, { kind: 'tactic', by, ...cast, theme, line: ideaLine(fen, moves) }, tone, tone === 'idea' ? 'best' : tone);
    return sketch.done();
}

// —— A mistake ——

function mistaken(mistake: Mistake, light: boolean, fen: string, voice: Voice, answer: Uci | undefined): Scene {
    const { blow, by, cause } = mistake;
    if (blow && cause === 'chance') return hint(blow, fen, voice);
    const sketch = new Sketch(fen);
    const phrases = reasonSentences(mistake, voice, light);
    if (!blow) {
        // Drawn, or the king that has moved: the king is what to look at.
        const board = Position.fromFen(fen);
        const harm = toneFor(other(by), voice);
        if (cause === 'wasted') sketch.ring(board.king(other(by)) ?? undefined, harm);
        else if (cause === 'endgame') sketch.ring(board.king(by) ?? undefined, toneFor(by, voice));
        else if (mistake.uncastled) sketch.ring(mistake.moved.square, harm);
        return { phrases, shapes: sketch.done() };
    }
    const tone = toneFor(blow.by, voice);
    // Green, the move the reader has to play: the first one, and no other. What it leads to is the idea.
    const first: InsightTone = tone === 'idea' && blow.line.moves[0] === answer ? 'best' : tone;
    const last = lastNamed(blow, phrases);
    for (let i = 0; i <= last; i++) sketch.arrow(blow.line.moves[i], i % 2 ? 'reply' : i ? tone : first);
    if (blow.next) sketch.arrow(blow.next.uci, tone);
    if (blow.motif === 'promotion' && last < 0) sketch.line(blow.striker.square, blow.line.moves[blow.at]!.slice(2, 4), tone);
    strike(sketch, blow, tone, last === blow.at);
    return { phrases, shapes: sketch.done() };
}

/** A chance missed, before the move is asked for: what to look at, on the board as the game went on. */
function hint(blow: Blow, fen: string, voice: Voice): Scene {
    const sketch = new Sketch(fen);
    const board = Position.fromFen(fen);
    const pieces = blow.motif === 'promotion' ? [blow.striker] : blow.targets.slice(0, 2).map((target, i) => ({ ...target, square: blow.marks?.[i] ?? target.square }));
    for (const { square, role, side } of pieces) {
        const there = board.at(square);
        if (there?.role === role && there.side === side) sketch.ring(square, toneFor(blow.by, voice));
    }
    return { phrases: [hinted(blow, voice)], shapes: sketch.done() };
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
export function strike(sketch: Sketch, blow: Blow, tone: InsightTone, struck = true): void {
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
