import type { Move } from 'chess.js';
import { see } from '../board/Exchange.ts';
import { other, Position } from '../board/Position.ts';
import type { Square } from '../types.ts';
import { comingTo, sentenceOf, Telling } from './BeatWords.ts';
import { crowning } from './Ending.ts';
import { type Blow, blowIn, captureBy, readFeat, strikeIn } from './Mistake.ts';
import { menaceIn, type Parry, parryOf } from './Parry.ts';
import type { Context, Idea } from './Reasoning.ts';
import { type Actor, actor, lastMove, play, playAll } from './Scene.ts';
import type { InsightTone } from './Shapes.ts';
import { Sketch } from './Sketch.ts';
import { sceneOf } from './Staging.ts';
import { outcome, sacrifice, situation, type Step, type Tale, taleOf, unfold } from './Unfolding.ts';
import { move as moveText, toneFor, type Voice } from './Voice.ts';
import { tollSaid } from './Words.ts';

/** What a strike is told by its name: it comes along with the threat the move answers. */
const NAMED: readonly Blow['motif'][] = ['fork', 'discovery', 'skewer', 'pin', 'trap', 'guard'];

/**
 * « Pourquoi ? » for a good move: what there was before it (a threat, a piece there to take, a guard), the move, and what
 * it leads to. When it punishes a mistake, it says what that mistake allowed. Nothing when the bubble has said it all: a
 * piece in play, the king in safety.
 *
 * @param ideas what the bubble says of it (Reasoning.ts), the main one first
 * @param punishes the blow the move before allowed, when this move is the one that strikes it
 */
export function merits(context: Context, ideas: readonly Idea[], punishes: Blow | null, voice: Voice): Step[] {
    const steps = merited(context, ideas, punishes, voice);
    if (steps.length) return steps;
    const taken = captureBy(context, [context.ply.uci, ...(context.ply.evidence?.reply?.moves ?? [])]);
    return taken ? sacrifice(taleFor(taken, undefined, context, ideas), voice) : [];
}

function merited(context: Context, ideas: readonly Idea[], punishes: Blow | null, voice: Voice): Step[] {
    const { ply } = context;
    const move = play(ply.fen, ply.uci)!;
    const side = move.color;
    const of = (kind: Idea['kind']) => ideas.find((idea) => idea.by === side && idea.kind === kind);
    // What comes of taking back is more to show than a threat.
    const main = ideas[0]?.kind === 'threat' ? of('tactic') ?? ideas[0] : ideas[0];
    if (!main || main.by !== side) return [];
    const line = [ply.uci, ...(ply.evidence?.reply?.moves ?? [])];
    const last = lastMove(context);
    const tell = new Telling(side, voice);
    /** With what the bubble says it wins. */
    const told = (blow: Blow, idea?: Idea): Tale => taleFor(blow, idea, context, ideas);

    if (main.kind === 'mate' || main.kind === 'mates') {
        const mate = readFeat(context);
        return mate ? unfold(told(mate), voice) : [];
    }
    if (main.kind === 'promotes' && !move.captured) {
        const tone = toneFor(side, voice);
        return [{ moves: [], phrases: [sentenceOf(tell.nearsTheEnd(move))], draw: (sketch) => { sketch.line(move.from, move.to, tone); sketch.ring(move.from, tone); } }, ...crowning(playAll(ply.fen, line.slice(0, 3)), tell, voice)];
    }
    if (main.kind === 'trade' && main.detail === 'even' && last?.captured) {
        return [{ moves: [], phrases: [sentenceOf(tell.hasTaken(last))], draw: (sketch) => sketch.ring(last.to, toneFor(side, voice)) }, { moves: [move], phrases: [sentenceOf(`${tell.trades(move)} : ${tell.settles()}`)] }];
    }
    const [threat, pins, parries] = [of('threat'), of('pins'), of('parries')];
    if (main.kind === 'tactic' || (move.captured && ['wins', 'recapture', 'trade'].includes(main.kind))) {
        const nailed = main.theme === 'pin' && main.toll ? attacksNailed(move, main, voice) : [];
        if (nailed.length) return nailed;
        const taken = captureBy(context, line);
        const read = main.kind === 'tactic' ? blowIn(main) : main.kind === 'recapture' && taken && !main.detail ? { ...taken, motif: 'retake' as const } : null;
        // The same blow, with the name the bubble gives it; a trade is that trade, and not what it threatens on the way.
        const known = read && punishes && read.at === punishes.at ? read : punishes ?? read;
        const blow = known ?? (main.kind === 'trade' || main.detail === 'uncrowns' ? taken : null) ?? readFeat(context) ?? taken;
        if (!blow) return [];
        const tale = told(blow, main);
        const seen = situation(tale, voice, last);
        const steps = [...(seen ? [seen] : []), ...unfold({ ...tale, seen: !!seen }, voice)];
        // A piece won, and what the one that took it does there.
        const next = pins && blow.motif === 'take' && steps.at(-1)?.moves.at(-1)?.after === move.after ? sceneOf(pins, move.after, voice) : null;
        return next ? [...steps, { moves: [], phrases: next.phrases, draw: (sketch) => sketch.again(next.shapes) }] : steps;
    }
    const strikes = punishes ? unfold(told(punishes), voice) : [];
    const taken = parries && !strikes.length ? captureBy(context, line) : null;
    // Taking back is what one sees first, whatever the piece it takes was after.
    if (taken && last?.captured && last.to === move.to) {
        const tale = told({ ...taken, motif: 'retake' });
        const seen = situation(tale, voice, last);
        const steps = [...(seen ? [seen] : []), ...unfold({ ...tale, seen: !!seen }, voice)];
        const more = threat ?? pins;
        const next = more && steps.at(-1)?.moves.at(-1)?.after === move.after ? sceneOf(more, move.after, voice) : null;
        return next ? steps.map((step, i) => (i < steps.length - 1 ? step : { ...step, phrases: [...step.phrases, ...next.phrases], draw: (sketch) => sketch.again(next.shapes, move.lan) })) : steps;
    }
    if (parries?.line) return parrying(move, parries, strikes, punishes, threat ?? pins, taken ? outcome(told(taken), voice) : '', voice);
    if (strikes.length) return strikes;
    // What the piece it chases runs into.
    const caught = threat ? strikeIn(ply.fen, line, 2) : null;
    if (caught?.prelude?.kind === 'chase' && (caught.targets.length > 1 || NAMED.includes(caught.motif))) return unfold(told(caught), voice);
    if (threat?.line) return goingOn(move, threat, voice);
    const fork = move.san.includes('+') ? strikeIn(ply.fen, line, 0) : null;
    return fork && fork.targets.length > 1 ? unfold(told(fork), voice) : [];
}

/** A blow with what the bubble says of it: what it wins, or only the piece that falls (Words.ts). */
export function taleFor(blow: Blow, idea: Idea | undefined, context: Context, ideas: readonly Idea[]): Tale {
    const said = idea && tollSaid(idea);
    const further = idea?.toll ? { lost: idea.toll.won, won: idea.toll.lost } : undefined;
    return { ...taleOf(said ? { ...blow, toll: further } : blow, context, ideas), told: !!said, further };
}

/** The threat there was, what the move does about it, and what it strikes or threatens in turn. @param comes what it comes to, when the move is a capture */
function parrying(move: Move, { line }: Idea, strikes: readonly Step[], punishes: Blow | null, more: Idea | undefined, comes: string, voice: Voice): Step[] {
    const menace = menaceIn(line!);
    const [passed, , then = null] = menace as [Move, Move?, Move?];
    const theirs = toneFor(other(move.color), voice);
    const seen: Step = { moves: [], phrases: [sentenceOf(new Telling(passed.color, voice).threatens(passed, then))], draw: (sketch) => {
        sketch.arrow(passed.lan, theirs);
        if (then) sketch.arrow(then.lan, theirs);
        if (passed.captured) sketch.ring(passed.to, theirs);
    } };
    const parry = parryOf(move, menace);
    const tell = new Telling(move.color, voice);
    const said = tell.parries(move, menace, parry);
    const [strike, ...rest] = strikes;
    if (strike && punishes && (punishes.at > 0 || NAMED.includes(punishes.motif))) return [seen, { ...strike, phrases: punishes.at > 0 && move.captured ? [sentenceOf(said)] : joined(said, move, strike.phrases) }, ...rest];
    // The capture it answers with is what it threatens.
    const same = parry && 'by' in parry && more?.line?.moves[0] === parry.by.lan;
    const next = more && !same ? sceneOf(more, move.after, voice) : null;
    const answered: Step = { moves: [move], phrases: [sentenceOf(comingTo(said, parry?.how !== 'takes' ? '' : comes || next ? comes : tell.vanishes()))], draw: (sketch) => drawParry(sketch, move, passed, parry, voice) };
    if (!next) return [seen, answered];
    const goesOn = (sketch: Sketch) => sketch.again(next.shapes, move.lan);
    // Two drawings never share a board.
    return next.shapes.length && drawn(move, answered) ? [seen, answered, { moves: [], phrases: next.phrases, draw: goesOn }] : [seen, { ...answered, phrases: [...answered.phrases, ...next.phrases], draw: next.shapes.length ? goesOn : answered.draw }];
}

/** Whether there is anything to draw for a step, on the board its move leaves. */
function drawn({ after }: Move, { draw }: Step): boolean {
    const sketch = new Sketch(after);
    draw?.(sketch);
    return sketch.done().length > 0;
}

/** How a threat is answered, on the board where it has been: the piece guarded, the way barred, or what comes of it if it is carried out. */
export function drawParry(sketch: Sketch, move: Move, passed: Move, parry: Parry | null, voice: Voice): void {
    if (!parry) return;
    const tone = toneFor(move.color, voice);
    if (parry.how === 'guards') drawGuard(sketch, move.to, parry.piece, tone);
    if (parry.how === 'covers') {
        // What it stops goes no further than the piece in the way.
        sketch.line(passed.from, move.to, 'reply');
        sketch.ring(move.to, tone);
    }
    if (parry.how === 'checks') for (const from of Position.fromFen(move.after).checkers()) sketch.line(from, Position.fromFen(move.after).king(other(move.color))!, tone);
    if ('on' in parry) sketch.arrow(parry.on.lan, 'reply');
    if ('by' in parry) sketch.arrow(parry.by.lan, tone);
    if ('to' in parry) sketch.spot(parry.to, tone);
}

/** The piece that is now guarded, or sheltered. */
export function drawGuard(sketch: Sketch, from: Square, { square }: Actor, tone: InsightTone): void {
    if (Position.fromFen(sketch.fen).attacks(from).includes(square)) sketch.line(from, square, tone);
    sketch.ring(square, tone);
}

/** « Ton fou lui barre la route, et attaque sa dame. » A question answered stands by itself. */
function joined(said: string, move: Move, [first = '', ...others]: readonly string[]): string[] {
    const own = `${moveText(move.san)} `;
    if (!first.startsWith(own) || said.includes(' ? ')) return [sentenceOf(said), first, ...others];
    const rest = first.slice(own.length);
    return [sentenceOf(`${said}, et ${rest.replace(/^prend .*? et /, '').replace(/\.$/, '')}`), ...others];
}

/** A piece already pinned, and one more that attacks it: it cannot go. Nothing when the move does something else. */
function attacksNailed(move: Move, { actors, toll }: Idea, voice: Voice): Step[] {
    const [pinner, pinned, behind] = actors as [Actor, Actor, Actor];
    if (!Position.fromFen(move.before).pinsOn(pinned.side).some((pin) => pin.pinner === pinner.square && pin.pinned === pinned.square)) return [];
    const attackers = (fen: string) => Position.fromFen(fen).attackers(move.color, pinned.square);
    const from = attackers(move.after).find((square) => square !== pinner.square && !attackers(move.before).includes(square));
    // Not a piece behind the one that has just moved: castling, the rook has moved too.
    if (!from || pinner.square === move.to || (from !== move.to && !/[kq]/.test(move.flags))) return [];
    const tell = new Telling(move.color, voice);
    const tone = toneFor(move.color, voice);
    const gain = { lost: toll!.won, won: toll!.lost };
    const comes = gain.won.length || gain.lost.join('') !== pinned.role ? tell.inTheEnd(gain) : tell.tally(gain);
    return [
        { moves: [], phrases: [sentenceOf(tell.nails(pinner, pinned, behind))], draw: (sketch) => { sketch.line(pinner.square, behind.square, tone); sketch.ring(pinned.square, tone); } },
        { moves: [move], phrases: [sentenceOf(`${tell.attacksNailed(move, pinned)} : ${comes}`)], draw: (sketch) => { sketch.line(from, pinned.square, tone); sketch.ring(pinned.square, tone); } },
    ];
}

/** What a move threatens, played as if nothing were done about it. Nothing for a mere trade: there is no threat to see in it. */
export function goingOn(move: Move, threat: Idea, voice: Voice): Step[] {
    const blow = blowIn(threat);
    const { fen, moves } = threat.line!;
    const next = play(fen, moves[0]!);
    if (!blow || !next) return [];
    if (blow.motif === 'take' && !threat.toll && next.captured && see(Position.fromFen(fen), next.from, next.to, true) <= 0) return [];
    const tell = new Telling(move.color, voice);
    const tone = toneFor(move.color, voice);
    const after = Position.fromFen(move.after);
    const target = next.captured && after.attacks(move.to).includes(next.to) ? actor(after, next.to) : null;
    const first: Step = { moves: [move], phrases: [sentenceOf(blow.motif === 'mate' ? tell.menaces(move, next.san) : target ? tell.attacks(move, target) : tell.prepares(move, next))], draw: (sketch) => {
        // Another piece takes it: what the one just played sees comes first.
        if (target && next.from !== move.to) sketch.line(move.to, target.square, tone);
        else sketch.arrow(next.lan, tone);
        if (target) sketch.ring(target.square, tone);
    } };
    return [first, ...unfold({ blow, moves, since: fen, told: !!threat.toll, idle: true }, voice)];
}
