import type { Move } from 'chess.js';
import { exposure } from '../board/Exchange.ts';
import { legalMoves, mateIn } from '../board/Legal.ts';
import { other, Position, type Role } from '../board/Position.ts';
import type { Square, Uci } from '../types.ts';
import { comingTo, gives, leadingTo, outnumbered, sentenceOf, Telling } from './BeatWords.ts';
import { crowning } from './Ending.ts';
import { naturalRecapture, nullMoveFen, scoreFor } from './Evidence.ts';
import { prizes } from './Glance.ts';
import { playNodes } from './Line.ts';
import { type Blow, type Mistake, oddsOn, retaking, strikeIn, takesBack, uncrowns } from './Mistake.ts';
import { LOAD } from './Pedagogy.ts';
import type { Idea } from './Reasoning.ts';
import { type Actor, actor, type Context, ideaLine, play, playAll } from './Scene.ts';
import type { InsightTone } from './Shapes.ts';
import type { Sketch } from './Sketch.ts';
import { strike } from './Staging.ts';
import { EVEN, givenBack, net, type Toll, tollBetween } from './Toll.ts';
import { given, toneFor, type Voice } from './Voice.ts';

/**
 * A blow (Mistake.ts) played out on the board, one beat after the other: what there is to see before it, the moves that
 * bring it, the move that strikes, what it wins, and what it comes to. The moves are those of the engine's lines; where the
 * engine would rather not take back, the obvious recapture is played all the same, for that is what a player asks.
 *
 * It stops as soon as the idea is on the board: past what the reader follows (Pedagogy.ts), what is won is told and no longer
 * shown.
 */
export interface Step {
    moves: readonly Move[];
    phrases: string[];
    draw?: ((sketch: Sketch) => void) | undefined;
    /** The move is only named: nothing can be told of it. */
    bare?: boolean;
}

export interface Tale {
    blow: Blow;
    mistake?: Mistake | undefined;
    /** The engine's moves, from the first one of the blow. */
    moves: readonly Uci[];
    /** The same first move, and those after the obvious recapture. */
    recapture?: readonly Uci[] | undefined;
    /** The position the pieces are counted from. */
    since: string;
    /** It is further back than the board shows: more has been taken there than one remembers. */
    whole?: boolean;
    /** The bubble has said what it comes to: the same is said here. */
    told?: boolean;
    /** What the line comes to in the end, whether the bubble has said so or not. */
    further?: Toll | undefined;
    /** It was there to be struck, and no longer is. */
    past?: boolean;
    /** The moves are named rather than the pieces: the one to play is what has been asked for. */
    named?: boolean;
    /** What there was to see has been told first (situation). */
    seen?: boolean;
    /** It only comes if nothing is done about it. */
    idle?: boolean;
    /** What the engine makes of the line, in pawns for the one who strikes. */
    score?: number | undefined;
}

/** The captures told after the first one, on its square: « Tu reprends (Cxf4), et il reprend aussi (Dxf4). Tu reprends (exf4) ». */
const EXCHANGED = 3;
/** What an attack is worth beyond the pieces, in pawns, for what is given up to be a sacrifice; and the least that is. */
const SACRIFICE = 3;
const LEAST = 1.5;

/** A blow with the lines of the engine it was read in (Evidence.ts), and the position its pieces are counted from. */
export function taleOf(blow: Blow, { ply, previous, earlier, exchange }: Context, ideas: readonly Idea[]): Tale {
    const { best, reply, recaptures = [] } = ply.evidence ?? {};
    const { fen, moves } = blow.line;
    const own = fen === ply.fen;
    const probes = recaptures.flatMap(({ of, line }) => (of === (own ? 'best' : 'reply') || (own && of === 'played') ? [line.moves] : []));
    const lines = [...(blow.branch ? probes : []), own ? best?.moves : reply?.moves, own ? [ply.uci, ...(reply?.moves ?? [])] : undefined];
    const fits = (line: readonly Uci[] | undefined): line is readonly Uci[] => !!line && moves.every((uci, i) => line[i] === uci);
    // The capture taken back counts, and the one it answered: the pieces are those there were before them.
    const first = playNodes(ply.fen, [own ? moves[0]! : ply.uci])[0];
    const last = first && previous && takesBack(first, previous) ? playNodes(previous.fen, [previous.uci])[0] : undefined;
    const score = own && moves[0] !== ply.uci ? best : reply;
    const whole = last && blow.motif === 'retake' ? exchange : undefined;
    return {
        blow,
        mistake: mistakeOf(ideas),
        moves: lines.find(fits) ?? moves,
        recapture: probes.find((line) => line[0] === moves[0]),
        since: uncrowns(own ? moves[0]! : ply.uci, previous) ? previous!.fen : !last ? ply.fen : whole ?? (blow.motif === 'retake' && earlier && takesBack(last, earlier) ? earlier.fen : previous!.fen),
        whole: !!whole,
        score: score ? scoreFor(score, blow.by) / 100 : undefined,
    };
}

export const mistakeOf = (ideas: readonly Idea[]): Mistake | undefined => ideas.find((idea) => idea.kind === 'mistake')?.mistake;

export const unfold = (tale: Tale, voice: Voice): Step[] => new Unfolding(tale, voice).steps();

/** The move to play and what it comes to; what follows is shown only when it gives a piece up first, or mates. */
export const headline = (tale: Tale, voice: Voice): Step[] => new Unfolding({ ...tale, named: true }, voice).headline();

/** A capture that gives up more than it takes, for an attack worth more: what taking back runs into. Nothing when it is not one. */
export const sacrifice = (tale: Tale, voice: Voice): Step[] => new Unfolding(tale, voice).sacrifice();

/** What a capture comes to, once it has been answered on its square: « un simple échange ». Nothing when it goes on elsewhere. */
export const outcome = (tale: Tale, voice: Voice): string => new Unfolding(tale, voice).outcome();

/** What there is to see on the board before the blow, when it is a piece to take or a guard to remove. A strong player sees it. */
export const situation = (tale: Tale, voice: Voice, last: Move | null): Step | null => (voice.level === 'confirme' ? null : new Unfolding(tale, voice).situation(last));

/** Whether what a blow takes stays won: neither a trade, nor a piece for which the other side takes as much with its next move. */
export function pays({ blow: { by, line: { fen }, takes, ends = takes }, moves, since }: Tale): boolean {
    if (ends === undefined) return true;
    const line = playAll(fen, moves);
    const last = line[ends];
    const toll = last && tollBetween(Position.fromFen(since), Position.fromFen(last.after), other(by));
    return !!toll && net(toll) >= EVEN && !givenBack(since, line, ends);
}

/** How a sentence starts, once the moves before it have been told. */
interface Opening {
    steps: Step[];
    /** The first move still to be played. */
    from: number;
    lead: (next: string) => string;
}

/** What follows a capture on its square. */
interface Sequel {
    moves: Move[];
    /** Better not to take back: this is what happens if one does. */
    supposed?: boolean;
    /** What it comes to, when it only shows further down the line. */
    comes?: Toll;
}

class Unfolding {
    private readonly blow: Blow;
    private readonly line: readonly Move[];
    private readonly tell: Telling;
    private readonly tone: InsightTone;
    /** The most half-moves an answer plays, unless it mates. */
    private readonly most: number;

    constructor(private readonly tale: Tale, private readonly voice: Voice) {
        const { blow, past, named } = tale;
        this.line = playAll(blow.line.fen, tale.moves);
        const [first] = this.line;
        // The moves are on the board: its pieces stand where they are said to, and count for what they are worth there.
        const odds = blow.odds && first?.captured && first.to === blow.targets[0]?.square ? oddsOn(Position.fromFen(first.before), first.to, first.from) : blow.odds;
        this.blow = { ...blow, marks: undefined, ...(odds ? { odds } : {}) };
        this.tell = new Telling(blow.by, voice, past, named);
        this.tone = toneFor(blow.by, voice);
        // The threat itself has been shown first.
        this.most = LOAD[voice.level].moves - (tale.idle ? 1 : 0);
    }

    steps(): Step[] {
        const { motif, next, at } = this.blow;
        if (!this.line[at]) return [];
        if (next) return this.coming();
        switch (motif) {
            case 'take': case 'retake': return this.taking();
            case 'mate': return this.mating();
            case 'checks': return this.hunting();
            case 'promotion': return this.queening();
            case 'shelter': return this.baring();
            default: return this.striking();
        }
    }

    headline(): Step[] {
        const steps = this.steps();
        const { blow, blow: { at, motif, next }, line: [first, reply], tell } = this;
        const [head, then] = steps;
        if (!head || !then || at > 0 || (motif === 'mate' && !next)) return steps;
        // Only a threat: what it wins is not won yet.
        if (next) return [{ ...head, phrases: [sentenceOf(tell.strikes(blow, first!))] }];
        if (motif === 'take' || motif === 'retake') {
            // What it takes is given back, for what comes next; or taking back runs into something.
            const { moves: [back, ...more], supposed, comes } = this.sequel(0);
            if (then.moves.some(({ to }) => to !== first!.to) || (supposed && comes)) return steps;
            const last = supposed ? undefined : more.at(-1) ?? back;
            const given = last && last.color !== blow.by && net(this.tollOn(last) ?? NOTHING) <= -EVEN;
            if (given && motif === 'take' && isDoomed(first!)) return [{ ...head, phrases: [sentenceOf(tell.takesFirst(first!))] }];
            const attack = given ? this.sacrifice() : [];
            if (attack.length) return attack;
            const clause = head.phrases[0]!.replace(/\.$/, '');
            return [{ ...head, phrases: [this.closed(given && !this.regained(last) ? `${clause}, et ${tell.willRetake()}` : clause, this.outcome())] }];
        }
        if (reply?.captured && reply.to === first!.to) return steps;
        const toll = this.lossAt(steps.at(-1)!.moves.at(-1)!);
        return [toll ? { ...head, phrases: [...head.phrases, sentenceOf(tell.tally(toll, true))] } : this.leaving(head)];
    }

    outcome(): string {
        const [first] = this.line;
        if (!first || this.steps()[1]?.moves.some(({ to }) => to !== first.to)) return '';
        const { moves: [back, ...more], supposed, comes } = this.sequel(0);
        const taken = this.tollOn(first);
        // Only the pawn that took it would fall.
        if (supposed && first.piece === 'p' && isLoss(taken) && isLoss(this.tollOn(back!))) return this.tell.tally(taken);
        // Taking back would cost him more: the piece is won as it is.
        const last = !back || (supposed && (more.length || comes)) ? first : more.at(-1) ?? back;
        return this.closing(last, supposed && last === back, last !== first);
    }

    sacrifice(): Step[] {
        const { blow: { by }, line: [first, back, next], tale: { score }, tell, tone } = this;
        if (!first?.captured || !next || back?.to !== first.to || next.to === first.to || score === undefined) return [];
        const given = this.tollOn(back);
        if (!given || net(given) > -LEAST || score - Position.fromFen(back.after).materialDiff(by) < SACRIFICE) return [];
        const board = Position.fromFen(next.after);
        const pin = board.attacks(next.to).includes(back.to) ? board.pinsOn(back.color).find(({ pinned, pinner }) => pinned === back.to && pinner !== next.to) : undefined;
        const mate = mateNext(next.after);
        const told = pin ? tell.attacksPinned(next, actor(board, back.to)!, actor(board, pin.behind)!) : tell.follows(next, mate?.san);
        const taking: Step = { moves: [first], phrases: [sentenceOf(tell.takes(first))] };
        if (!told) return [{ ...taking, phrases: [...taking.phrases, tell.sacrifices(given)] }];
        const [clause, won] = [leadingTo(tell.answers(back, first, true), told, this.voice), this.tollOn(next)];
        const draw = (sketch: Sketch) => {
            if (pin) { sketch.line(next.to, back.to, tone); sketch.line(pin.pinner, pin.behind, tone); sketch.ring(back.to, tone); }
            else if (gives(next)) this.checked(sketch);
            else if (mate) sketch.arrow(mate.lan, tone);
        };
        return [taking, { moves: [back, next], phrases: isLoss(won) ? [this.closed(clause, retaking(next.after, next.to) ? tell.inTheEnd(won) : tell.tally(won))] : [sentenceOf(clause), tell.sacrifices(given)], draw }];
    }

    situation(last: Move | null): Step | null {
        const { blow, line, tell, tone } = this;
        const [first] = line;
        const [target] = blow.targets;
        if (!first || !target) return null;
        const seen = (text: string, from: Square, square: Square): Step => ({ moves: [], phrases: [sentenceOf(text)], draw: (sketch) => { sketch.line(from, square, tone); sketch.ring(square, tone); } });
        if (blow.motif === 'retake' && last?.captured) return seen(tell.canBeRetaken(last), first.from, target.square);
        if (last?.promotion && last.to === first.to) return seen(tell.hasCrowned(last), first.from, target.square);
        if (blow.motif === 'take' && blow.at === 0) return seen(tell.exposes(target, blow.striker, blow.odds), first.from, target.square);
        if (blow.motif === 'guard' && first.to === blow.through?.square) return seen(tell.guards(blow.through, target, first.before), first.to, target.square);
        return null;
    }

    // —— A piece taken ——

    private taking(): Step[] {
        const { blow, line, tell, tale } = this;
        const k = blow.takes ?? 0;
        const take = line[k]!;
        const { steps, from, lead } = this.before(k);
        const swapped = !tale.past && !tale.mistake && !!this.regained(take);
        // Answered elsewhere, and as much taken there: that is what there is to see, not what taking back would bring.
        const after = swapped ? { moves: [] } : this.sequel(k);
        const back = blow.motif === 'retake' || (k === 0 && tale.mistake?.fault === 'took');
        // « Attaqué deux fois, défendu une seule fois »: the ones to count are drawn.
        const counted = k === 0 && !back && !tale.seen && outnumbered(blow.odds);
        const clause = lead(back ? tell.retakes(take) : tale.seen ? tell.takesIt(take, blow.odds) : from ? tell.follows(take) : tell.takes(take, k ? undefined : blow.odds));
        const moves = line.slice(from, k + 1);
        const draw = counted ? (sketch: Sketch) => this.around(sketch, take.to) : undefined;
        if (after.moves.length) {
            const rest = this.goesOn(after, take);
            return k ? [...steps, { ...rest, moves: [...moves, ...rest.moves], phrases: [sentenceOf(clause), ...rest.phrases] }] : [{ moves, phrases: [sentenceOf(clause)], draw }, rest];
        }
        const free = back || counted || swapped || tale.seen || from > 0 || (tale.named && !blow.odds?.guards) || naturalRecapture(take.after, take.to) ? '' : `, et ${tell.cannotRetake()}`;
        return [...steps, { moves, phrases: [this.closed(`${clause}${free}`, this.closing(take))], draw }];
    }

    /** The captures that answer one another on the square: the engine's, or the obvious recapture when it would rather not take back. */
    private sequel(k: number): Sequel {
        const { blow, line, tale } = this;
        const take = line[k]!;
        const ends = blow.ends ?? k;
        const all: Move[] = [];
        for (const next of line.slice(k + 1, ends + 1)) {
            if (!next.captured || next.to !== take.to) break;
            all.push(next);
        }
        // Put off by the line: taken back at once, as long as it comes to the same.
        const last = all.at(-1) ?? take;
        const uci = blow.back ?? (k + all.length < ends ? naturalRecapture(last.after, take.to) : null);
        const back = uci ? play(last.after, uci) : null;
        if (back && agrees(this.tollOn(back), blow.toll)) all.push(back);
        const moves = this.shownOf(take, all, k);
        if (moves.length || k || !tale.recapture) return { moves };
        const probe = playAll(blow.line.fen, tale.recapture);
        const [, retake, next] = probe;
        if (!retake) return { moves };
        const worse = next?.captured && !naturalRecapture(next.after, next.to) ? [retake, next] : [];
        // Taken back there in turn, whatever the engine would rather play; unless that leaves something else to take.
        const again = retaking(retake.after, retake.to)?.move;
        const costs = [worse, !again ? [retake] : prizes(again.after).length ? [] : [retake, again]].find((sequel) => sequel.length && isLoss(this.tollOn(sequel.at(-1)!)));
        if (costs) return { moves: costs, supposed: true };
        // Attacked once more than it is guarded: that has been counted already.
        if (outnumbered(blow.odds)) return { moves };
        const ended = this.settled(probe);
        if (isLoss(ended)) return { moves: [retake], supposed: true, comes: isLoss(blow.toll) ? blow.toll : ended };
        return { moves: blow.toll && isEven(this.tollOn(retake)) ? [retake] : [], supposed: true };
    }

    /** What a line comes to, its last exchange settled: the worse of its last two boards for the one who strikes. */
    private settled(moves: readonly Move[]): Toll | null {
        const falls = moves.filter(({ captured, color }) => captured && color === this.blow.by).at(-1)?.captured;
        const [a, b] = moves.slice(-2).map((move) => this.tollOn(move, falls));
        return a && b ? (net(a) < net(b) ? a : b) : null;
    }

    /**
     * As many of the captures that answer one another as an answer has room for, stopping where the board shows what it all
     * comes to. @param k the place of the capture they answer
     */
    private shownOf(take: Move, all: readonly Move[], k: number): Move[] {
        // The capture that takes back is shown even to one who follows a short line: without it, the count is not what one sees.
        const room = Math.min(EXCHANGED, Math.max(k <= 2 ? 1 : 0, this.most - k - 1));
        const { toll } = this.blow;
        const settled = (n: number) => agrees(this.tollOn(all[n - 1] ?? take), toll);
        if (all.length > room && settled(all.length)) {
            for (let n = room; n >= 0; n--) if (settled(n)) return all.slice(0, n);
        }
        // Never stopped on a piece that is about to be taken back: that is not what it comes to.
        return all.slice(0, k ? room : EXCHANGED);
    }

    /** « Tu reprends (Cxf4+), et il reprend aussi (Dxf4) : une pièce de perdue. », « Même si tu reprends (bxc3), tu perds ta dame contre un pion. » */
    private goesOn({ moves, supposed, comes }: Sequel, take: Move): Step {
        const { tell, blow, line, voice, tale: { recapture } } = this;
        const [back, again, more] = moves as [Move, Move?, Move?];
        const answer = tell.answers(back, take, supposed);
        if (!again) {
            // What taking back runs into.
            const [caught, then] = comes && recapture ? [strikeIn(blow.line.fen, recapture, 2), playAll(blow.line.fen, recapture)[2]] : [];
            const ended = then && this.settled(playAll(blow.line.fen, recapture!));
            if (caught && then && isLoss(ended)) return { moves: [back, then], phrases: [sentenceOf(leadingTo(answer, tell.strikes(caught, then), voice)), sentenceOf(tell.inTheEnd(ended))], draw: (sketch) => strike(sketch, caught, this.tone) };
            const toll = supposed ? this.tollOn(back) : this.lossAt(back);
            if (supposed) return { moves, phrases: [sentenceOf(comes ? given(`même ${answer}`, tell.inTheEnd(comes), voice) : isLoss(toll) ? given(`même ${answer}`, tell.tally(toll, true), voice) : given(answer, `${tell.comes()} ${tell.evens(false)}`, voice))] };
            // Nothing won there: what the trade was for.
            const fork = toll ? null : strikeIn(blow.line.fen, line.map((m) => m.lan), blow.takes! + 2);
            const next = line[blow.takes! + 2];
            if (fork && next && fork.targets.length > 1) return { moves: [back, next], phrases: [sentenceOf(leadingTo(answer, tell.strikes(fork, next), voice)), tell.mustChoose()], draw: (sketch) => strike(sketch, fork, this.tone) };
            return { moves, phrases: [this.closed(answer, this.closing(back))] };
        }
        const told = leadingTo(answer, again.to === back.to ? tell.retakesToo(again) : tell.follows(again), voice);
        return { moves, phrases: more ? [sentenceOf(told), this.closed(tell.answers(more, again), this.closing(more))] : [this.closed(told, this.closing(again, supposed))] };
    }

    // —— Two targets, a line uncovered, a piece with no way out ——

    private striking(): Step[] {
        const { blow, line, tell, tone } = this;
        const { at, takes, motif, targets } = blow;
        const strikes = line[at]!;
        const { steps, from, lead } = this.before(at);
        // Its target has just moved, and been named.
        const again = at > 1 && line[at - 1]!.to === targets[0]?.square;
        const struck: Step = {
            moves: line.slice(from, at + 1),
            phrases: [sentenceOf(this.unsettled ? tell.attacksStill(blow) : lead(motif === 'guard' ? tell.disarms(strikes, line[at + 1], blow) : tell.strikes(blow, strikes, again, at === 0 && this.takesBack(strikes))))],
            draw: (sketch) => {
                // What falls next, once its guard is gone.
                const taker = motif === 'guard' && takes !== undefined ? line[takes] : undefined;
                if (taker) sketch.line(taker.from, targets[0]!.square, tone);
                strike(sketch, blow, tone);
            },
        };
        const shown = this.falls() ?? this.baited() ?? this.presses() ?? this.flees();
        return shown ? [...steps, struck, shown] : [...steps, this.leaving(struck)];
    }

    /** The answer, and the piece that falls all the same: « Ta dame s’en va (Dd7), et Cxe7+ prend ton fou : une pièce de perdue. » */
    private falls(): Step | null {
        const { blow: { at, takes, ends, branch, back }, line, tell } = this;
        if (takes !== at + 2 || takes >= this.most) return null;
        const [strikes, reply, take] = line.slice(at, at + 3) as [Move, Move, Move?];
        if (!take) return null;
        const told = leadingTo(tell.answers(reply, strikes, branch), tell.follows(take), this.voice);
        const all: Move[] = [];
        const first = back ? play(take.after, back) : (ends ?? takes) > takes || this.tale.told ? retaking(take.after, take.to)?.move : null;
        for (let next = first; next; next = retaking(next.after, take.to)?.move) all.push(next);
        const [taken, again] = this.shownOf(take, all, takes);
        const last = again ?? taken ?? take;
        if (!this.lossAt(last)) return null;
        if (!taken) return { moves: [reply, take], phrases: [this.closed(told, this.closing(take))] };
        const answer = tell.answers(taken, take);
        return { moves: [reply, take, taken, ...(again ? [again] : [])], phrases: [sentenceOf(told), this.closed(again ? leadingTo(answer, tell.retakesToo(again), this.voice) : answer, this.closing(last))] };
    }

    /** The bait taken, or a piece that takes something as it gets away: what comes next. */
    private baited(): Step | null {
        const { blow, line, tell, tale, tone } = this;
        const [strikes, reply, next] = line;
        if (blow.at > 0 || blow.takes !== undefined || !reply?.captured || !next || tale.idle) return null;
        const answer = tell.answers(reply, strikes!, true);
        const then = strikeIn(blow.line.fen, line.map((m) => m.lan), 2);
        const [target] = blow.targets;
        if (then && then.targets.length > 1) {
            const toll = this.lossAt(next);
            return { moves: [reply, next], phrases: [sentenceOf(leadingTo(answer, tell.strikes(then, next), this.voice)), toll ? this.due(toll, then.targets) : tell.mustChoose()], draw: (sketch) => strike(sketch, then, tone) };
        }
        if (reply.from !== target?.square || then?.targets[0]?.square !== reply.to) return null;
        return { moves: [reply, next], phrases: [sentenceOf(`${leadingTo(answer, tell.chasesOn(next, target!), this.voice)} : ${tell.tempo()}`)], draw: (sketch) => strike(sketch, then, tone) };
    }

    /** A check answered, and what the line goes on to take or to threaten, when the bubble has said what it wins. */
    private presses(): Step | null {
        const { blow: { at, targets: [target] }, line, tell, tale, tone } = this;
        const [strikes, reply, next] = line.slice(at, at + 3) as [Move, Move?, Move?];
        if (!tale.told || at > 0 || !reply || reply.captured || !next || tale.idle || target?.role !== 'k') return null;
        const mate = mateNext(next.after);
        const told = tell.follows(next, mate?.san);
        const toll = this.lossAt(next);
        if (!told || !toll) return null;
        return { moves: [reply, next], phrases: [this.closed(leadingTo(tell.answers(reply, strikes), told, this.voice), this.closing(next))], draw: (sketch) => { if (!next.captured) sketch.arrow(mate?.lan, tone); } };
    }

    /** With nothing won at once, the piece that gets away. */
    private flees(): Step | null {
        const { blow: { at, takes, targets: [target, second] }, line, tell, tale } = this;
        const reply = line[at + 1];
        if (at > 0 || takes !== undefined || second || !target || target.role === 'k' || reply?.from !== target.square || reply.captured || tale.idle) return null;
        return { moves: [reply], phrases: [sentenceOf(this.unsettled ? tell.mustFleeStill(target) : tell.mustFlee(target))] };
    }

    /** A strike, and what it leaves the other side with: « d5 attaque son cavalier c6 : un temps de gagné. » */
    private leaving(struck: Step): Step {
        const [said = '', ...more] = struck.phrases;
        const [left, tempo] = [this.leftWith(), this.tell.tempo()];
        const short = left === sentenceOf(tempo) && !more.length && !said.includes(' : ');
        return { ...struck, phrases: short ? [this.closed(said.replace(/\.$/, ''), tempo)] : [...struck.phrases, left] };
    }

    /** What the other side is left with, when no piece has been shown to fall. */
    private leftWith(): string {
        const { tell, line, tale, blow: { at, motif, toll, targets, through } } = this;
        const [first, second] = targets;
        if (isLoss(toll)) return this.due(toll, targets);
        if (tale.idle) return sentenceOf(tell.mustSee());
        if (motif === 'pin' && first && !second) return through!.role === 'k' && canMove(line[at]!.after, first.square) ? '' : sentenceOf(tell.isNailed(first, through!));
        if (motif === 'skewer' && first && second) return sentenceOf(tell.uncovers(first, second));
        if (second) return tell.mustChoose();
        const taken = this.lossAt(line[at]!);
        return sentenceOf(taken ? tell.tally(taken, true) : this.voice.level === 'confirme' ? tell.tempo() : `${tell.mustSee()} : ${tell.tempo()}`);
    }

    /** What a strike is about to win: what it is after, or something else in the end. */
    private due(toll: Toll, struck: readonly Actor[]): string {
        const { tell } = this;
        return sentenceOf(struck.some(({ role }) => kind(toll.lost).includes(kind([role]))) ? tell.tally(toll, true) : tell.inTheEnd(toll));
    }

    /** The answer takes back what the mistake has just taken with. */
    private takesBack(first: Move): boolean {
        const { mistake, blow } = this.tale;
        return !!mistake?.took && mistake.by !== blow.by && first.to === mistake.moved.square;
    }

    /** The piece was attacked already, and the capture only had it taken back: the first move attacks it still. */
    private get unsettled(): boolean {
        const { mistake } = this.tale;
        return !!mistake?.pressed && this.blow.takes === undefined && this.takesBack(this.line[0]!);
    }

    // —— A threat ——

    /** What it prepares is played as if nothing were done about it. */
    private coming(): Step[] {
        const { blow, tale, tell, tone, voice } = this;
        const next = blow.next!;
        const [first] = this.line as [Move];
        const threat: Step = { moves: [first], phrases: [sentenceOf(tell.menaces(first, next.san))], draw: (sketch) => { sketch.arrow(next.uci, tone); } };
        const shown = this.baited();
        if (shown) return [threat, shown];
        const passed = nullMoveFen(first.after);
        if (!passed) return [threat];
        const then: Blow = { ...blow, next: undefined, at: 0, line: ideaLine(passed, [next.uci], 1) };
        return [threat, ...new Unfolding({ blow: then, moves: [next.uci], since: passed, past: tale.past ?? false, idle: true }, voice).steps()];
    }

    // —— The king ——

    /** One check after another. */
    private hunting(): Step[] {
        const { blow: { at, toll, targets: [king] }, line, tell, tale } = this;
        const { steps, from, lead } = this.before(at);
        const [first, reply, second] = line.slice(at, at + 3) as [Move, Move?, Move?];
        const draw = (sketch: Sketch) => this.checked(sketch);
        const struck: Step = { moves: line.slice(from, at + 1), phrases: [sentenceOf(lead(tell.checks(first)))], draw };
        // What it wins is further on, when the bubble has said so.
        const comes = tale.told && isLoss(toll) ? [sentenceOf(tell.inTheEnd(toll))] : [];
        if (comes.length || !reply || !second || !gives(second) || at + 2 >= this.most) return [...steps, { ...struck, phrases: [...struck.phrases, sentenceOf(tell.bare(king!)), ...comes] }];
        const told = leadingTo(tell.answers(reply, first), tell.checks(second, true), this.voice);
        return [...steps, struck, { moves: [reply, second], phrases: reply.piece === 'k' && !second.captured ? [sentenceOf(`${told} : ${tell.bare(king!, true)}`)] : [sentenceOf(told), sentenceOf(tell.bare(king!))], draw }];
    }

    /** Up to the mate, however long: every move is forced. */
    private mating(): Step[] {
        const { blow: { at, theme }, line, tell, tone } = this;
        const steps: Step[] = [];
        for (let k = at % 2; k <= at; k += 2) {
            const [last, reply, move] = [line[k - 2], line[k - 1], line[k]!];
            const forced = last && reply ? [sentenceOf(tell.isForced(reply, last))] : [];
            const mate = gives(move) ? null : mateNext(move.after);
            const told = k === at ? tell.mates(move, theme) : [sentenceOf(mate ? tell.menaces(move, mate.san) : tell.follows(move) || tell.closesIn(move))];
            steps.push({ moves: reply && k ? [reply, move] : [move], phrases: [...forced, ...told], draw: (sketch) => { this.checked(sketch); sketch.arrow(mate?.lan, tone); } });
        }
        const [first] = steps;
        if (this.tale.idle && first) first.phrases[0] = sentenceOf(tell.unanswered(first.phrases[0]!.replace(/\.$/, '')));
        return steps;
    }

    private baring(): Step[] {
        const { blow: { at, targets: [king] }, line, tell } = this;
        const { steps, from, lead } = this.before(at);
        const [taking, back] = line.slice(at, at + 2) as [Move, Move?];
        const taken: Step = { moves: line.slice(from, at + 1), phrases: [sentenceOf(lead(tell.takes(taking)))] };
        const bare = tell.unshelters(king!);
        const draw = (sketch: Sketch) => sketch.ring(king!.square, this.tone);
        return back ? [...steps, taken, { moves: [back], phrases: [sentenceOf(leadingTo(tell.answers(back, taking), bare, this.voice))], draw }] : [...steps, { ...taken, phrases: [...taken.phrases, sentenceOf(bare)], draw }];
    }

    // —— A pawn on its way ——

    private queening(): Step[] {
        const { blow: { at }, line, tell, tone } = this;
        const [first] = line as [Move];
        const last = line[at]!;
        if (!at) return crowning(line, tell, this.voice, this.tale.idle ? tell.unanswered : undefined);
        // Another piece clears the way for it.
        if (first.piece !== 'p') {
            const { steps, from, lead } = this.before(at);
            return [...steps, { moves: line.slice(from, at + 1), phrases: [sentenceOf(lead(tell.queens(last)))] }];
        }
        const runs: Step = { moves: [first], phrases: [sentenceOf(tell.runs(first))], draw: (sketch) => { sketch.line(first.to, `${first.to[0]}${last.to[1]}`, tone); sketch.ring(first.to, tone); } };
        return at === 2 ? [runs, { moves: line.slice(1, at + 1), phrases: [sentenceOf(leadingTo(tell.answers(line[at - 1]!, line[at - 2]!), tell.queens(last), this.voice))] }] : [runs];
    }

    // —— What they share ——

    /** The moves before the one that tells: the first on a board of its own, when there is something to say of it. */
    private before(at: number): Opening {
        const { line, tell, blow, tone, tale } = this;
        const idle = (clause: string) => (tale.idle ? tell.unanswered(clause) : clause);
        if (at < 2) return { steps: [], from: 0, lead: idle };
        const [set, reply, then] = line.slice(at - 2, at + 1) as [Move, Move, Move];
        const said = tell.sets(set, reply, then, blow);
        if (!said) return { steps: [], from: 0, lead: (next) => idle(tell.puts(set, next)) };
        const piece = blow.prelude?.kind === 'chase' ? blow.prelude.piece!.square : then.to;
        const draw = (sketch: Sketch) => {
            if (gives(set)) this.checked(sketch);
            else if (reply.to === set.to) { sketch.line(then.from, set.to, tone); sketch.ring(set.to, tone); } else if (!set.captured && blow.prelude?.kind !== 'saves') { sketch.line(set.to, piece, tone); sketch.ring(piece, tone); }
        };
        const supposed = blow.branch || (reply.captured && !set.captured && !gives(set));
        return { steps: [{ moves: line.slice(0, at - 1), phrases: [sentenceOf(idle(said))], draw }], from: at - 1, lead: (next) => leadingTo(tell.answers(reply, set, !!supposed), next, this.voice) };
    }

    /** « … : une pièce de perdue. » */
    private closed = (clause: string, closing: string): string => sentenceOf(comingTo(clause, closing));

    /** What it comes to once a move is on the board: what is lost, what is got back, or nothing. @param ahead that move is not shown */
    private closing(last: Move, supposed = false, ahead = false): string {
        const { tell, tale, tale: { mistake }, blow } = this;
        const shown = this.tollOn(last);
        const toll = supposed ? shown : this.lossAt(last);
        // Of a line that is not the engine's, what the bubble counts is all there is to say.
        const next = supposed || tale.past || blow.branch ? undefined : this.line[this.line.indexOf(last) + 1];
        const later = next && this.regained(last);
        // A mistake is counted from what was there to have: got back or not, that is what it cost.
        if (later && (!mistake || blow.motif === 'retake' || !isLoss(toll))) return tell.willTake(later, ahead ? 'then' : isEven(this.tollOn(later)) ? 'even' : 'more');
        if (next?.promotion && next !== this.line[0] && !mistake) return tell.willQueen(next);
        if (isLoss(toll)) return tale.whole ? tell.inTheEnd(toll) : !shown || agrees(shown, toll) ? tell.tally(toll) : this.stays(shown, last) && net(shown) > net(toll) ? tell.tally(shown) : tell.inTheEnd(toll);
        if (!shown) return '';
        // Won there, and given back: at once, or further on.
        if (net(shown) >= EVEN) {
            const back = retaking(last.after, last.to)?.move;
            return back && isEven(this.tollOn(back)) ? tell.evens(false) : '';
        }
        if (isEven(shown) && isLoss(tale.further)) return tell.inTheEnd(tale.further);
        // It had taken something itself, and has it no more.
        if (isEven(shown)) return tale.since !== blow.line.fen && (blow.takes ?? 0) > 0 && !mistake ? tell.settles() : tell.evens(!!mistake?.took && mistake.by !== blow.by);
        if (last.color === blow.by) return tell.recovers(shown);
        return `${new Telling(last.color, this.voice, tale.past).tally({ lost: shown.won, won: shown.lost })} quand même`;
    }

    /**
     * What is lost for good once a move is on the board: counted there, or as the engine's line ends when the piece that took
     * can still be taken back; as the bubble says it, when it has. Nothing when the line gives as much back.
     */
    private lossAt(last: Move): Toll | null {
        const { blow: { toll, takes, motif }, tale } = this;
        const shown = this.tollOn(last);
        if (motif === 'retake') return isLoss(shown) ? shown : null;
        // Nothing taken yet: what the position was counted from had more on it.
        const took = !!last.captured || this.line.slice(0, this.line.indexOf(last) + 1).some(({ captured, color }) => captured && color === this.blow.by);
        if (tale.told || !took || (takes !== undefined && !isLoss(toll) && !tale.idle)) return isLoss(toll) ? toll : null;
        const open = !!last.captured && !!retaking(last.after, last.to);
        if (!open && isLoss(shown)) return shown;
        return isLoss(toll) ? toll : null;
    }

    /** What is won on a board is won for good: nothing takes it back there, nor further down the line. */
    private stays(shown: Toll, last: Move): boolean {
        const ends = this.line.slice(-2).map((move) => this.tollOn(move));
        return !retaking(last.after, last.to) && ends.some((toll) => !!toll && net(toll) > net(shown) - EVEN);
    }

    /** What evens it out with the next move, elsewhere (Toll.ts). */
    private regained = (last: Move): Move | null => givenBack(this.tale.since, this.line, this.line.indexOf(last));

    private tollOn = (last: Move, told: Role | null = this.blow.targets[0]?.role ?? null): Toll | null => tollBetween(Position.fromFen(this.tale.since), Position.fromFen(last.after), other(this.blow.by), told);

    /** A capture that will be answered: the piece behind the one that took, and the one that can take back. */
    private around(sketch: Sketch, square: Square): void {
        const board = Position.fromFen(sketch.fen);
        const [behind] = board.attackers(this.blow.by, square);
        const [guard] = board.attackers(other(this.blow.by), square);
        if (behind) sketch.line(behind, square, this.tone);
        if (guard) sketch.line(guard, square, 'reply');
    }

    private checked(sketch: Sketch): void {
        const board = Position.fromFen(sketch.fen);
        const king = board.king(board.turn);
        const checkers = board.checkers();
        if (!king || !checkers.length) return;
        for (const from of checkers) sketch.line(from, king, this.tone);
        sketch.ring(king, this.tone);
    }
}

const NOTHING: Toll = { lost: [], won: [] };
const isLoss = (toll: Toll | null | undefined): toll is Toll => !!toll && net(toll) >= EVEN;
const isEven = (toll: Toll | null | undefined): boolean => !!toll && Math.abs(net(toll)) < EVEN;

/** The mate that comes next, if the other side does nothing about it. */
function mateNext(fen: string): Move | null {
    const passed = nullMoveFen(fen);
    return passed ? mateIn(passed) ?? null : null;
}

const canMove = (fen: string, square: Square): boolean => legalMoves(fen).some(({ from }) => from === square);

/** A piece already lost where it stands: attacked, and with nowhere to go. */
function isDoomed({ before, from }: Move): boolean {
    const board = Position.fromFen(before);
    return exposure(board, from, true) > 0 && legalMoves(before).every((move) => move.from !== from || !!move.captured || exposure(Position.fromFen(move.after), move.to, true) > 0);
}

/** A knight is as good as a bishop. */
const kind = (roles: readonly Role[]): string => roles.map((role) => (role === 'b' ? 'n' : role)).sort().join('');
/** Two counts that say the same. */
const agrees = (a: Toll | null, b: Toll | null | undefined): boolean => kind(a?.lost ?? []) === kind(b?.lost ?? []) && kind(a?.won ?? []) === kind(b?.won ?? []);
