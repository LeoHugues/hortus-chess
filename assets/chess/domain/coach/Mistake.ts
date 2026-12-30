import { Chess } from 'chess.js';
import { exposure, isFreeToTake, see } from '../board/Exchange.ts';
import { legalMoves } from '../board/Legal.ts';
import { between, other, Position, RAY_ROLES, type Role, type Side } from '../board/Position.ts';
import { kingShelter } from '../board/Structure.ts';
import type { Square, Uci } from '../types.ts';
import type { Cause } from './Causes.ts';
import { nullMoveFen, type PlyEvidence, type ProbeLine } from './Evidence.ts';
import { isCastling, type LineNode, playNodes, TacticalLine } from './Line.ts';
import type { Idea } from './Reasoning.ts';
import { type Actor, actor, type Context, type IdeaLine, ideaLine, type PlyInput, sideOfFen, winFor } from './Scene.ts';
import { isTrapped, mateTheme, type Theme } from './Tagger.ts';
import { balance, evenOut, type Exchange, exchanges, type Toll, tollBetween, tollOf, WORTH } from './Toll.ts';

/**
 * Why a move is a mistake, read the way a coach reads it over the player's shoulder: not « the engine prefers », but
 * which piece is lost, since when it could be taken, and by what.
 *
 *   1. The two lines of the engine (the answer to the move, the move that should have been) are turned into exchanges
 *      (Toll.ts); what happens in both is no reason, what is left is what the move costs, or what it missed.
 *   2. The piece that matters is followed back, move by move, to the moment it became takeable: before the move (a threat
 *      not seen), by the move (put there, left without its guard, unpinned), or later, by a blow that has a name.
 *   3. With nothing taken, what the first move of the answer does: two targets, a threat, a piece chased, checks.
 *   4. Nothing a club player could tell himself: `subtle`, and Michel says so rather than make one up.
 *
 * Everything said is checked on the board (attacks, the exchange evaluation, the pins): the lines come from the engine,
 * the reasons from the position.
 */

/** How a line wins something, by the names a coach uses. */
export type Motif =
    /** It was there to take. */
    | 'take'
    /** Taking back what has just been taken. */
    | 'retake'
    /** One piece, two targets. */
    | 'fork'
    /** A piece steps aside, another one attacks. */
    | 'discovery'
    /** The piece attacked steps aside: the one behind falls. */
    | 'skewer'
    /** A piece nailed in front of another. */
    | 'pin'
    /** The piece attacked has no square left. */
    | 'trap'
    /** The guard taken, chased or lured away. */
    | 'guard'
    /** A piece attacked that nothing defends, or that is worth more than the attacker. */
    | 'attack'
    /** The same, and it gets away: a move won. */
    | 'chase'
    /** One check after another. */
    | 'checks'
    /** A pawn that queens. */
    | 'promotion'
    /** The pawns in front of the king broken. */
    | 'shelter'
    | 'mate';

/** What a line does to a side. */
export interface Blow {
    /** The side that strikes. */
    by: Side;
    motif: Motif;
    line: IdeaLine;
    /** The move that strikes: its place in the line. */
    at: number;
    /** The blow is still to come: the move at `at` only threatens it. */
    next?: { uci: Uci; san: string };
    /** The capture that wins the piece: its place in the line. */
    takes?: number;
    /** The piece that strikes (for a discovery, the one uncovered). */
    striker: Actor;
    /** What it strikes, the most telling first: the king, the queen… */
    targets: Actor[];
    /** The guard taken or lured, the piece that steps aside, the piece pinned. */
    through?: Actor;
    /** A line uncovered: what still stands in front of the target. */
    front?: Actor;
    /** The name of the mate, when it has one. */
    theme?: Theme;
    /** What the first move does, when the blow comes later. */
    prelude?: Prelude;
    /**
     * What has changed hands on the board once it is over, when something is lost: after the move `ends` of the line, and
     * the recapture that the line puts off (`back`), played at once.
     */
    toll?: Toll;
    ends?: number;
    back?: Uci;
    /** The line where the piece just taken is taken back the obvious way: « si tu reprends… ». */
    branch?: boolean;
    /** How many times the piece there to take was attacked, and guarded. */
    odds?: Odds;
    /** Where the targets stand on the board the line starts from: what to point at. */
    marks?: Square[];
    /** The piece the line takes, there as well, when it is none of those attacked. */
    falls?: Actor;
}

export interface Odds {
    attackers: number;
    guards: number;
}

export interface Prelude {
    kind: 'check' | 'chase' | 'trade' | 'saves' | 'move';
    piece?: Actor;
}

/** What the move commented has to do with it. */
export type Fault =
    /** It took a piece that was guarded. */
    | 'took'
    /** It put the piece there. */
    | 'put'
    /** The piece was attacked already, the blow threatened already. */
    | 'before'
    /** The piece that moved was guarding it. */
    | 'left'
    /** The piece that moved was pinned in front of it. */
    | 'unpinned'
    /** The piece that moved was closing the line. */
    | 'opened'
    /** It now stands between a piece and its guard. */
    | 'cut';

/** What the move that should have been does about it. */
export interface Remedy {
    /** The side that plays it. */
    by: Side;
    line: IdeaLine;
    does: 'takes' | 'retakes' | 'retakesWith' | 'removes' | 'saves' | 'guards' | 'covers' | 'castles' | 'queens' | 'check' | 'mate' | 'strikes' | 'plain';
    /** What it takes (`removes`: the piece that was attacking), saves or guards; `retakesWith`: the piece that should have. */
    piece?: Actor;
    /** With `covers`: the piece it stands in the way of; with `removes`: the one that was attacked. */
    against?: Actor;
    blow?: Blow;
}

export interface Mistake {
    cause: Cause;
    /** The side that made it. */
    by: Side;
    /** The piece moved, on its arrival square, and where it came from. */
    moved: Actor;
    from: Square;
    /** What it took, and the pieces that were guarding it. */
    took?: { piece: Actor; guards: Actor[] };
    fault?: Fault;
    /** With the fault « before »: the piece struck was attacked already, not only threatened to be. */
    pressed?: boolean;
    /** The opponent's blow; for a chance missed, the one the mover could have struck. */
    blow?: Blow;
    remedy?: Remedy;
    /** The king has just lost the right to castle. */
    uncastled?: boolean;
    /** How the game is drawn on the spot. */
    drawn?: 'stalemate' | 'material';
}

// —— The lines ——

interface Reel {
    fen: string;
    nodes: LineNode[];
    /** The position the line starts from, then after each move. */
    boards: Position[];
    /** The position the pieces are counted from: before the move the line answers, before the capture it takes back. */
    base: Position;
}

function reelOf(fen: string, moves: readonly Uci[], base: Position): Reel {
    const nodes = playNodes(fen, moves);
    return { fen, nodes, boards: [nodes[0]?.before ?? Position.fromFen(fen), ...nodes.map((n) => n.after)], base };
}

/** Where the piece taken stood (beside the arrival square, for a capture in passing). */
function takenSquare(node: LineNode): Square {
    return node.move.flags.includes('e') ? `${node.move.to[0]}${node.move.from[1]}` : node.move.to;
}

/** Where the piece standing on a square after a move stood before it. */
function origin(node: LineNode, square: Square): Square {
    if (node.move.to === square) return node.move.from;
    if (isCastling(node)) {
        const rank = node.move.to[1]!;
        if (node.move.flags.includes('k') && square === `f${rank}`) return `h${rank}`;
        if (node.move.flags.includes('q') && square === `d${rank}`) return `a${rank}`;
    }
    return square;
}

/** The squares of a piece along a line, from the start (index 0) to the move `k` that finds it on `square`. */
function trail(nodes: readonly LineNode[], k: number, square: Square): Square[] {
    const out: Square[] = [];
    let at = square;
    for (let i = k; i >= 0; i--) {
        out[i] = at;
        if (i > 0) at = origin(nodes[i - 1]!, at);
    }
    return out;
}

const price = (role: Role): number => (role === 'k' ? 100 : WORTH[role]);
const toActors = (found: Array<[Square, { role: Role; side: Side }]>): Actor[] =>
    found.map(([square, p]) => ({ square, role: p.role, side: p.side })).sort((a, b) => price(b.role) - price(a.role));

/** Whether a piece attacks another for good: the king, or a piece the exchange wins. */
function bites(position: Position, from: Square, target: Square): boolean {
    const piece = position.at(target);
    if (!piece || !isFreeToTake(position, from, target)) return false;
    return piece.role === 'k' || see(position, from, target, true) > 0;
}

/** What a piece attacks for good, the most precious first. */
function preyOf(position: Position, from: Square): Actor[] {
    return toActors(position.attackedEnemies(from).filter(([s]) => bites(position, from, s)));
}

/** The attacks a move uncovers: a line piece behind the one that has just left its square. */
function uncovered(before: Position, after: Position, node: LineNode): Array<{ slider: Actor; target: Actor }> {
    const out: Array<{ slider: Actor; target: Actor }> = [];
    for (const [square, piece] of after.all(node.mover)) {
        if (square === node.move.to || !RAY_ROLES.has(piece.role) || !before.attacks(square).includes(node.move.from)) continue;
        for (const [target, p] of after.attackedEnemies(square)) {
            if (!between(square, target).includes(node.move.from) || !bites(after, square, target)) continue;
            out.push({ slider: { square, ...piece }, target: { square: target, role: p.role, side: p.side } });
        }
    }
    return out.sort((a, b) => price(b.target.role) - price(a.target.role));
}

const isMinorOrMore = (piece: Actor) => piece.role !== 'p';
/** A pawn attacked along with a piece only counts when the line takes it before long. */
const countsIn = (reel: Reel, at: number, target: Actor) =>
    isMinorOrMore(target) || reel.nodes.slice(at + 1, at + 4).some((n) => !!n.move.captured && n.move.to === target.square);

/** What a move strikes, on the board as it stands after it. `victim`: the piece the line goes on to take, if known. */
function strikeAt(reel: Reel, at: number, victim: Square | null = null): Pick<Blow, 'motif' | 'striker' | 'targets' | 'through'> | null {
    const node = reel.nodes[at]!;
    const after = reel.boards[at + 1]!;
    const before = reel.boards[at]!;
    const striker = actor(after, node.move.to)!;
    // Taken back at once for as much as it took: a trade, not a blow.
    const back = reel.nodes[at + 1];
    const traded = !!node.move.captured && back?.move.to === node.move.to && WORTH[node.move.captured] >= WORTH[node.move.piece];
    const prey = traded ? [] : preyOf(after, node.move.to);
    const hidden = uncovered(before, after, node);
    const wanted = (piece: Actor) => victim === null || piece.square === victim;

    // A piece steps aside and another attacks, itself striking elsewhere or not.
    const shown = hidden.find((h) => isMinorOrMore(h.target) && (wanted(h.target) || prey.some(wanted)));
    if (shown) {
        const others = prey.filter((p) => p.square !== shown.target.square && isMinorOrMore(p));
        return { motif: 'discovery', striker: shown.slider, targets: [shown.target, ...others.slice(0, 1)], through: striker };
    }
    const main = prey.find(wanted);
    if (!main) return null;
    const second = prey.find((p) => p.square !== main.square && (isMinorOrMore(p) || isMinorOrMore(main)))
        // Two pawns at once, as long as the line does take one of them.
        ?? (victim === null ? undefined : prey.find((p) => p.square !== main.square));
    if (second) return { motif: 'fork', striker, targets: toActors([main, second].map((p) => [p.square, p])) };
    if (main.role === 'k') return null;
    // A line piece that goes through: what it attacks steps aside, and the next one is there.
    const behind = behindOf(after, node.move.to, main.square);
    if (behind && behind.role !== 'k' && isMinorOrMore(behind) && price(main.role) >= price(behind.role)) {
        return { motif: 'skewer', striker, targets: [main, behind] };
    }
    if (isTrapped(node.move.after, main.square)) return { motif: 'trap', striker, targets: [main] };
    return { motif: 'attack', striker, targets: [main] };
}

/** The piece right behind another, on the line of a piece that attacks it. */
function behindOf(position: Position, from: Square, front: Square): Actor | null {
    const slider = position.at(from);
    const first = position.at(front);
    if (!slider || !first || !RAY_ROLES.has(slider.role)) return null;
    const open = position.with({ [front]: null });
    const beyond = open.attackedEnemies(from).find(([s]) => between(from, s).includes(front));
    return beyond && bites(open, from, beyond[0]) ? { square: beyond[0], role: beyond[1].role, side: beyond[1].side } : null;
}

/** The pieces that guard a square and can really take back on it. */
function guardsOf(position: Position, side: Side, square: Square): Square[] {
    return position.attackers(side, square).filter((from) => isFreeToTake(position, from, square));
}

/** How many times a piece is attacked, and guarded, by pieces free to take. @param taker the piece that takes it: a guard it pinned is free again */
export function oddsOn(position: Position, square: Square, taker?: Square): Odds {
    const side = position.at(square)!.side;
    const taken = taker ? position.with({ [taker]: null, [square]: position.at(taker)! }) : position;
    return { attackers: guardsOf(position, other(side), square).length, guards: Math.max(guardsOf(position, side, square).length, guardsOf(taken, side, square).length) };
}

// —— The accounts ——

interface Haul {
    exchange: Exchange;
    worth: number;
    /** When it starts, counted from the position before the move commented. */
    when: number;
}

/** An exchange weighs from half a pawn: two pieces for a rook and a pawn count. */
const WEIGHT = 0.5;

function hauls(list: readonly Exchange[], side: Side, shift: number): Haul[] {
    return list
        .map((exchange) => ({ exchange, worth: balance(exchange, side), when: exchange.at[0]! + shift }))
        // What could still be taken back when the line stops is no gain by itself.
        .filter((h) => h.worth >= WEIGHT && (tollOf(h.exchange, other(side)).lost.length > 0 || h.exchange.made[side] > 0));
}

/** The one to talk about: the first that weighs at least half of the heaviest. */
function principal(list: readonly Haul[]): Haul | null {
    const heaviest = Math.max(0, ...list.map((h) => h.worth));
    return list.find((h) => h.worth >= heaviest / 2) ?? null;
}

/** A line this long is cut in the middle of the play: what starts in its last two moves is not settled. */
const LONG = 8;
const settled = (list: Exchange[], length: number) => (length < LONG ? list : list.filter((e) => e.at[0]! < length - 2));

const total = (list: readonly Exchange[], side: Side) => list.reduce((sum, e) => sum + balance(e, side), 0);

// —— What a line wins ——

/** Past this place in the line, a blow is out of a club player's sight. */
const SIGHT = 4;

interface Win {
    blow: Blow;
    /** The board from which the piece could be taken without a break: 0, as the line starts. */
    since: number;
    /** Where the piece won stands as the line starts. */
    home: Square;
}

/** How a line wins what an exchange brings: the piece followed back to the moment it became takeable. */
function winOf(reel: Reel, exchange: Exchange, by: Side): Win | null {
    const { nodes, boards } = reel;
    const k = exchange.at.find((i) => i >= 0 && nodes[i]!.mover === by);
    if (k === undefined) return null;
    const node = nodes[k]!;
    const { toll, ends, back } = netToll(reel, exchange, by, k);
    const base = { by, takes: k, ends, ...(back ? { back } : {}), ...(toll.lost.length ? { toll } : {}), line: ideaLine(reel.fen, nodes.map((n) => n.move.lan), k + 1) };
    if (!node.move.captured) {
        return node.move.promotion ? { blow: { ...base, motif: 'promotion', at: k, striker: actor(boards[k]!, node.move.from)!, targets: [] }, since: 0, home: trail(nodes, k, node.move.from)[0]! } : null;
    }
    const square = takenSquare(node);
    const victims = trail(nodes, k, square);
    const takers = trail(nodes, k, node.move.from);
    const victim = actor(boards[k]!, square)!;
    const taker = actor(boards[k]!, node.move.from)!;
    const prices = victims.map((s, i) => exposure(boards[i]!, s, true));
    const home = victims[0]!;
    const taking = (at: number): Blow => ({ ...base, motif: 'take', at, striker: taker, targets: [victim], odds: oddsOn(boards[at]!, square, takers[at]) });

    // Nothing is lost in the end: only a piece there to take from the start, and taken soon, is still worth a word.
    if (!toll.lost.length && !(prices[0]! > 0 && k <= 2)) return null;
    // Guarded, and taken all the same: the guard cannot take back, or the capture itself strikes.
    if (!prices[k]) {
        const strike = strikeAt(reel, k);
        if (strike && !isAside(strike, victim)) return { blow: { ...base, ...strike, at: k, ...prelude(reel, k) }, since: k + 1, home };
        return { blow: { ...taking(k), ...prelude(reel, k) }, since: k + 1, home };
    }
    let since = k;
    while (since > 0 && prices[since - 1]! > 0) since--;
    if (since === 0) return { blow: { ...taking(k), ...prelude(reel, k) }, since, home };

    const turned = since - 1;
    const found = nodes[turned]!.mover === by ? struck(reel, turned, victims[turned + 1]!, takers[turned + 1]!) : yielded(reel, turned, victims, takers);
    if (!found || isAside(found.strike, victim)) return { blow: { ...taking(k), ...prelude(reel, k) }, since, home };
    return { blow: { ...base, ...found.strike, at: found.at, ...prelude(reel, found.at) }, since, home };
}

/** What the board shows once an exchange is over, everything taken on the way counted: what the loser gives and gets. */
function netToll(reel: Reel, exchange: Exchange, by: Side, first: number): { toll: Toll; ends: number; back: Uci | null } {
    // The captures that follow one another closely; the same square may see another exchange much later.
    let ends = first;
    for (const at of exchange.at) if (at > ends && at - ends <= 3) ends = at;
    const running = exchanges(reel.nodes);
    for (let grown = true; grown;) {
        const until = Math.max(ends, ...running.flatMap((e) => (e.at[0]! <= ends ? e.at.filter((at) => at - ends <= 3) : [])));
        grown = until > ends;
        ends = until;
    }
    // The piece that took last falls too, only later: a recapture put off is no less certain.
    const later = exchange.at.find((at) => at > ends);
    const back = later !== undefined && reel.nodes[later]!.mover !== by ? retaking(reel.nodes[ends]!.move.after, exchange.square) : null;
    const victim = reel.nodes[first]!.move.captured ?? null;
    return { toll: tollBetween(reel.base, back?.after ?? reel.boards[ends + 1]!, other(by), victim) ?? tollOf(exchange, other(by)), ends, back: back?.move.lan ?? null };
}

/** Taking on a square with the least valuable piece, when it wins something. */
export function retaking(fen: string, square: Square): LineNode | null {
    const takers = legalMoves(fen).filter((m) => m.to === square && m.captured).sort((a, b) => price(a.piece) - price(b.piece));
    const node = takers[0] ? playNodes(fen, [takers[0].lan])[0] : undefined;
    return node && see(node.before, node.move.from, square, true) > 0 ? node : null;
}

type Strike = Pick<Blow, 'motif' | 'striker' | 'targets' | 'through' | 'front'>;

/** A pawn attacked on the way, when it is a piece that the line takes: not what the move was for. */
const isAside = ({ motif, targets }: Strike, victim: Actor): boolean => motif === 'attack' && targets[0]!.role === 'p' && isMinorOrMore(victim);

/** A move of the side that wins made the piece takeable: how. */
function struck(reel: Reel, at: number, victim: Square, taker: Square): { strike: Strike; at: number } | null {
    const node = reel.nodes[at]!;
    const before = reel.boards[at]!;
    const after = reel.boards[at + 1]!;
    const strike = strikeAt(reel, at, victim);
    if (strike) return { strike, at };
    const prize = actor(after, victim)!;
    const striker = actor(after, taker)!;
    // The guard has just been taken.
    if (node.move.captured) {
        const gone = actor(before, takenSquare(node))!;
        if (before.attacks(gone.square).includes(victim)) return { strike: { motif: 'guard', striker, targets: [prize], through: gone }, at };
    }
    // The guard has just been pinned.
    const pin = after.pinsOn(prize.side).find((p) => p.absolute && p.pinner === node.move.to && after.holds(p) && after.attacks(p.pinned).includes(victim));
    if (pin) return { strike: { motif: 'pin', striker: actor(after, pin.pinner)!, targets: [actor(after, pin.pinned)!, prize], through: actor(after, pin.behind)! }, at };
    // One more attack on it, behind the piece that takes or beside it: with another target in sight, both cannot be held.
    const reach = after.attacks(node.move.to);
    if (!reach.includes(victim) && !(reach.includes(taker) && between(node.move.to, victim).includes(taker))) return null;
    const elsewhere = preyOf(after, node.move.to).find((p) => p.square !== victim);
    if (elsewhere) return { strike: { motif: 'fork', striker: actor(after, node.move.to)!, targets: toActors([prize, elsewhere].map((p) => [p.square, p])) }, at };
    return { strike: { motif: 'attack', striker, targets: [prize] }, at };
}

/** A move of the side that loses made the piece takeable: what forced it. */
function yielded(reel: Reel, turned: number, victims: readonly Square[], takers: readonly Square[]): { strike: Strike; at: number } | null {
    const at = turned - 1;
    if (at < 0) return null;
    const node = reel.nodes[turned]!;
    const first = reel.nodes[at]!;
    const board = reel.boards[turned]!;
    const victim = victims[turned]!;
    const taker = takers[turned]!;
    const prize = actor(board, victim)!;
    const moved = actor(board, node.move.from)!;
    // It moved itself: attacked, and no good square; or thrown in front of something worth more.
    if (victims[turned + 1] !== victim) {
        const strike = strikeAt(reel, at, victim) ?? strikeAt(reel, at);
        return strike ? { strike, at } : null;
    }
    // It was behind the piece that stepped aside.
    if (between(taker, victim).includes(node.move.from)) {
        const strike = strikeAt(reel, at);
        if (taker === first.move.to) return { strike: { motif: 'skewer', striker: actor(board, taker)!, targets: [moved, prize] }, at };
        const shown = uncovered(reel.boards[at]!, board, first).find((u) => u.slider.square === taker);
        if (shown || between(taker, victim).includes(first.move.from)) return { strike: { motif: 'discovery', striker: actor(board, taker)!, targets: [prize], through: actor(board, first.move.to)!, front: moved }, at };
        return strike ? { strike, at } : null;
    }
    // Its guard went away: lured by the bait, or chased.
    if (board.attacks(node.move.from).includes(victim)) {
        if (node.move.to === first.move.to) return { strike: { motif: 'guard', striker: actor(board, taker)!, targets: [prize], through: moved }, at };
        const strike = strikeAt(reel, at, node.move.from);
        if (strike) return { strike: strike.motif === 'attack' || strike.motif === 'trap' ? { motif: 'guard', striker: actor(board, taker)!, targets: [prize], through: moved } : strike, at };
    }
    const strike = strikeAt(reel, at);
    // What a check attacks along with the king is not what it wins when another piece falls: the check alone was needed.
    return strike && !(board.isCheck() && !strike.targets.some(({ square }) => square === victim)) ? { strike, at } : null;
}

/** What the first move does when the blow comes later. */
function prelude(reel: Reel, at: number): { prelude?: Prelude } {
    if (at < 2) return {};
    const [first, second] = reel.nodes;
    const before = reel.boards[0]!;
    const after = reel.boards[1]!;
    if (after.isCheck()) return { prelude: { kind: 'check' } };
    const chased = preyOf(after, first!.move.to).find((p) => p.square === second!.move.from);
    if (chased) return { prelude: { kind: 'chase', piece: chased } };
    if (first!.move.captured) return { prelude: { kind: 'trade' } };
    if (exposure(before, first!.move.from, true) > 0 && exposure(after, first!.move.to, true) === 0) return { prelude: { kind: 'saves', piece: actor(after, first!.move.to)! } };
    return { prelude: { kind: 'move' } };
}

/** A blow a club player can follow: near enough, or announced by the first move. */
function isClear(win: Win, reel: Reel): boolean {
    const { blow } = win;
    if (blow.at <= 2) return blow.takes === undefined || blow.takes <= 6;
    return blow.at === SIGHT && reel.nodes.slice(0, SIGHT).every((n, i) => i % 2 === 1 || !!n.move.captured || n.move.san.includes('+'));
}

// —— Nothing taken: what the first move does ——

/** What the first move of a line threatens to do next, the opponent passing: a mate, a fork from a safe square. */
function announced(reel: Reel): Blow | null {
    const first = reel.nodes[0]!;
    const passed = nullMoveFen(first.move.after);
    if (!passed) return null;
    const by = first.mover;
    const line = ideaLine(reel.fen, [first.move.lan], 1);
    let found: Blow | null = null;
    let best = 0;
    for (const move of legalMoves(passed)) {
        const after = Position.fromFen(move.after);
        if (move.san.includes('#')) {
            return { by, motif: 'mate', line, at: 0, next: { uci: move.lan, san: move.san }, striker: actor(after, move.to)!, targets: toActors([[after.king(other(by))!, { role: 'k', side: other(by) }]]) };
        }
        if (move.from !== first.move.to || exposure(after, move.to, true) > 0) continue;
        const prey = preyOf(after, move.to).filter(isMinorOrMore);
        if (prey.length < 2) continue;
        // Two pieces of value: what is left once the best one has gone.
        const weight = price(prey[1]!.role);
        if (weight > best) {
            best = weight;
            found = { by, motif: 'fork', line, at: 0, next: { uci: move.lan, san: move.san }, striker: actor(after, move.to)!, targets: prey.slice(0, 2) };
        }
    }
    return found;
}

/** What the first move of a line strikes, when the line takes nothing. */
function gestureOf(reel: Reel, by: Side): Blow | null {
    const [first, second] = reel.nodes;
    if (!first || first.mover !== by) return null;
    const line = (plies: number) => ideaLine(reel.fen, reel.nodes.map((n) => n.move.lan), plies);
    let strike = strikeAt(reel, 0);
    if (strike?.motif === 'fork' && !strike.targets.every((t) => countsIn(reel, 0, t))) {
        const piece = strike.targets.find((t) => isMinorOrMore(t) && t.role !== 'k');
        strike = piece ? { ...strike, motif: 'attack', targets: [piece] } : null;
    }
    if (strike && strike.motif !== 'attack' && strike.motif !== 'trap') return { by, ...strike, at: 0, line: line(2) };
    const coming = announced(reel) ?? nailed(reel);
    // What it threatens to take is attacked: that is plainer than what taking it would strike.
    const plain = coming?.motif === 'fork' && strike && isMinorOrMore(strike.targets[0]!) && coming.next?.uci.slice(2, 4) === strike.targets[0]!.square;
    if (coming && !plain) return coming;
    if (strike && isMinorOrMore(strike.targets[0]!)) {
        const [target] = strike.targets;
        const flees = second?.move.from === target!.square && !second.move.captured;
        return { by, ...strike, motif: flees ? 'chase' : 'attack', at: 0, line: line(flees ? 2 : 1), odds: oddsOn(reel.boards[1]!, target!.square) };
    }
    return null;
}

/** A piece pinned to its king by the first move, and what it was guarding taken next. */
function nailed(reel: Reel): Blow | null {
    const first = reel.nodes[0]!;
    const after = reel.boards[1]!;
    const side = other(first.mover);
    const pin = after.pinsOn(side).find((p) => p.absolute && p.pinner === first.move.to && after.holds(p) && after.at(p.pinned)!.role !== 'p');
    if (!pin || reel.boards[0]!.isPinned(pin.pinned)) return null;
    const guarded = after.attacks(pin.pinned);
    const used = reel.nodes.findIndex((n, i) => i > 0 && i <= SIGHT && n.mover === first.mover && !!n.move.captured && (n.move.to === pin.pinned || guarded.includes(n.move.to)));
    if (used < 0) return null;
    const prize = trail(reel.nodes, used, takenSquare(reel.nodes[used]!))[1]!;
    if (prize !== pin.pinned && !guarded.includes(prize)) return null;
    const targets = [pin.pinned, prize].filter((s, i, all) => all.indexOf(s) === i && after.at(s)?.side === side).map((s) => actor(after, s)!);
    return { by: first.mover, motif: 'pin', at: 0, takes: used, line: ideaLine(reel.fen, reel.nodes.map((n) => n.move.lan), used + 1), striker: actor(after, pin.pinner)!, targets, through: actor(after, pin.behind)! };
}

/** The blow that comes once a check or a trade has been answered: « après Txg6, Cxe5 attaque la dame et la tour ». */
function afterTrade(reel: Reel, by: Side): Blow | null {
    const [first, , third] = reel.nodes;
    if (!first || !third || !(first.move.captured || first.move.san.includes('+'))) return null;
    const strike = strikeAt(reel, 2);
    if (!strike || !['fork', 'discovery', 'skewer'].includes(strike.motif) || !strike.targets.every((t) => countsIn(reel, 2, t))) return null;
    return { by, ...strike, at: 2, line: ideaLine(reel.fen, reel.nodes.map((n) => n.move.lan), 3), ...prelude(reel, 2) };
}

/** Two checks or more in the answer: the king is the target. Taking a queen with check is another story. */
function checksOf(reel: Reel, by: Side): Blow | null {
    const at = reel.nodes.flatMap((n, i) => (n.mover === by && n.move.san.includes('+') && n.move.captured !== 'q' && i <= 6 ? [i] : []));
    if (at.length < 2 || at[0]! > 2) return null;
    const node = reel.nodes[at[0]!]!;
    const king = reel.boards[at[0]! + 1]!.king(other(by))!;
    return { by, motif: 'checks', at: at[0]!, line: ideaLine(reel.fen, reel.nodes.map((n) => n.move.lan), at[1]! + 1), striker: actor(node.after, node.move.to)!, targets: [{ square: king, role: 'k', side: other(by) }], ...prelude(reel, at[0]!) };
}

/** The pawns in front of the king broken by the first exchange of the answer. */
function shelterOf(reel: Reel, by: Side): Blow | null {
    const side = other(by);
    const before = kingShelter(reel.boards[0]!, side);
    if (!before.castled || before.shield < 2) return null;
    const until = Math.min(4, reel.nodes.length);
    for (let i = 1; i < until; i += 2) {
        const node = reel.nodes[i]!;
        if (node.move.piece !== 'p' || !node.move.captured) continue;
        const after = kingShelter(reel.boards[i + 1]!, side);
        if (after.king !== before.king || after.shield >= before.shield) continue;
        const taking = reel.nodes[i - 1]!;
        return { by, motif: 'shelter', at: i - 1, line: ideaLine(reel.fen, reel.nodes.map((n) => n.move.lan), i + 1), striker: actor(taking.after, taking.move.to)!, targets: [{ square: before.king!, role: 'k', side }], ...prelude(reel, i - 1) };
    }
    return null;
}

/** Exchanging the queens, the move that calms everything down. */
function tradesQueens(reel: Reel): boolean {
    const [first, second] = reel.nodes;
    return !!first && first.move.piece === 'q' && first.move.captured === 'q' && second?.move.to === first.move.to;
}

// —— The mistake ——

/** A threat, or a parry, counts when it moves the winning chances by this much (in points of 100). */
const THREAT_WIN = 10;
/** A mate is told up to this many moves. */
const MATE_IN = 4;

/** The threat the opponent's last move made (a capture or a check, what a player can be asked to see): the move that carries it out. */
function pending(previous: PlyInput | null | undefined): Uci | null {
    const evidence = previous?.evidence;
    if (!previous || !evidence?.threat?.moves.length || !evidence.reply) return null;
    const by = sideOfFen(previous.fen);
    if (winFor(evidence.threat, by) - winFor(evidence.reply, by) < THREAT_WIN) return null;
    const passed = nullMoveFen(playNodes(previous.fen, [previous.uci])[0]?.move.after ?? previous.fen);
    const move = passed ? playNodes(passed, evidence.threat.moves.slice(0, 1))[0]?.move : null;
    return move && (move.captured || move.san.includes('+')) ? move.lan : null;
}

function faultOf(own: LineNode, victim: Square): Fault | null {
    const { before, after, mover } = own;
    const { from, to } = own.move;
    if (victim === to) return own.move.captured ? 'took' : 'put';
    if (exposure(before, victim, true) > 0) return 'before';
    if (before.pinsOn(mover).some((p) => p.pinned === from && p.behind === victim)) return 'unpinned';
    if (before.attacks(from).includes(victim) && !after.attacks(to).includes(victim)) return 'left';
    const theirs = other(mover);
    if (after.attackers(theirs, victim).some((s) => between(s, victim).includes(from))) return 'opened';
    if (before.attackers(mover, victim).some((s) => s !== from && between(s, victim).includes(to))) return 'cut';
    return null;
}

/** What the move had to do with a blow that comes after it: it let go of a square or a line, or brought a target. */
function openedFor(own: LineNode, reel: Reel, blow: Blow): Fault | null {
    const { before, after, mover } = own;
    const { from, to } = own.move;
    const strike = reel.nodes[blow.at]!;
    // The piece that moved walks into it.
    if (blow.targets.some((t) => t.square === to)) return 'put';
    for (const target of blow.targets) {
        if (target.role === 'k' || blow.at > 0) continue;
        // A line it was closing.
        if (between(blow.striker.square, target.square).includes(from)) return 'opened';
        if (before.attacks(from).includes(target.square) && !after.attacks(to).includes(target.square) && !guardsOf(after, mover, target.square).length) return 'left';
    }
    if (blow.at === 0 && between(strike.move.from, strike.move.to).includes(from)) return 'opened';
    return null;
}

const CAUSE_OF_FAULT: Record<Fault, Cause> = { took: 'exchange', put: 'enPrise', before: 'threat', left: 'guard', opened: 'guard', cut: 'guard', unpinned: 'pinned' };

function causeOf(motif: Motif): Cause {
    switch (motif) {
        case 'fork': case 'discovery': case 'skewer': case 'attack': return 'double';
        case 'trap': return 'trapped';
        case 'chase': return 'time';
        case 'pin': return 'pinned';
        case 'guard': return 'guard';
        case 'checks': case 'shelter': return 'king';
        case 'promotion': return 'endgame';
        case 'mate': return 'mate';
        default: return 'threat';
    }
}

/** The mistake a move makes, read off the evidence; null without the engine's lines. */
export function readMistake(context: Context): Mistake | null {
    const { ply, previous } = context;
    const evidence = ply.evidence ?? {};
    const own = playNodes(ply.fen, [ply.uci])[0];
    if (!own) return null;
    const by = own.mover;
    const theirs = other(by);
    const base = {
        by,
        moved: actor(own.after, own.move.to)!,
        from: own.move.from,
        ...(own.move.captured ? { took: { piece: actor(own.before, takenSquare(own))!, guards: guardsOf(own.after, theirs, own.move.to).map((s) => actor(own.after, s)!) } } : {}),
        ...(losesCastling(ply.fen, own) ? { uncastled: true } : {}),
    };
    // Taking back wins nothing: the count starts before the capture taken back.
    const countedFrom = (node: LineNode | undefined) => (node && previous && takesBack(node, previous) ? Position.fromFen(previous.fen) : own.before);
    const wanted = evidence.best?.moves.length ? reelOf(ply.fen, evidence.best.moves, countedFrom(playNodes(ply.fen, evidence.best.moves.slice(0, 1))[0])) : null;
    const answer = evidence.reply?.moves.length ? reelOf(own.move.after, evidence.reply.moves, countedFrom(own)) : null;
    const made = (mistake: Omit<Mistake, 'by' | 'moved' | 'from'>): Mistake => {
        const remedy = mistake.cause === 'chance' || !wanted ? null : remedyOf(wanted, mistake, own, previous ?? null);
        const reel = mistake.cause === 'chance' ? wanted : mistake.blow?.branch ? reelOf(mistake.blow.line.fen, mistake.blow.line.moves, own.before) : answer;
        const blow = mistake.blow && reel ? { blow: placed(reel, mistake.blow) } : {};
        const [struck] = mistake.blow?.targets ?? [];
        const pressed = mistake.fault === 'before' && !!struck && own.before.attackers(theirs, origin(own, struck.square)).length > 0;
        return { ...base, ...mistake, ...blow, ...(pressed ? { pressed } : {}), ...(remedy ? { remedy } : {}) };
    };

    // —— The game itself. ——
    const drawn = drawnBy(own, evidence, by);
    if (drawn) return made({ cause: 'wasted', drawn });
    const threat = pending(previous);
    const mated = answer && mateFor(evidence.reply!, theirs) !== null && mateFor(evidence.best, theirs) === null ? mateOf(answer, theirs, mateFor(evidence.reply!, theirs)!) : null;
    if (mated) {
        const fault = threat === ply.evidence?.reply?.moves[0] ? 'before' : letIn(own, answer!);
        return made({ cause: 'mate', blow: mated, ...(fault ? { fault } : {}) });
    }
    const missed = wanted && mateFor(evidence.best, by) !== null && (evidence.reply ? mateFor(evidence.reply, by) === null : true) ? mateOf(wanted, by, mateFor(evidence.best, by)!) : null;
    if (missed) return made({ cause: 'chance', blow: missed });

    // —— What changes hands. ——
    const gone = answer ? settled(exchanges(answer.nodes, own), answer.nodes.length) : [];
    const due = wanted ? settled(exchanges(wanted.nodes), wanted.nodes.length) : [];
    const cost = total(due, by) - total(gone, by);
    const [lost, won] = apart(gone, due, by);
    const loss = answer && cost >= WEIGHT && total(lost, by) <= -WEIGHT ? lossOf(own, answer, principal(hauls(lost, theirs, 1)), threat, evidence) : null;
    // What the move itself took, against what was there to take.
    const taken = own.move.captured ? see(own.before, own.move.from, own.move.to, true) : 0;
    // There to take at once: worth saying even when it falls a move later all the same. Not what the move has just taken.
    const atOnce = hauls(due, by, 0).filter((h) => h.when === 0 && h.worth > taken && !(own.move.captured && h.exchange.square === own.move.to));
    const gains = hauls(won, by, 0).filter((h) => h.when > 0);
    const chance = !wanted ? null : (cost >= WEIGHT && total(won, by) >= WEIGHT ? chanceOf(wanted, principal([...atOnce, ...gains])) : null) ?? chanceOf(wanted, atOnce[0] ?? null);

    // —— What the first moves do, taken or not. ——
    const gesture = answer ? gestureOf(answer, theirs) : null;
    const better = wanted ? gestureOf(wanted, by) : null;
    const struck = gesture && answer && !comesAnyway(gesture, answer, wanted) ? struckBy(own, answer, gesture, threat) : null;
    const quiet = better && (better.motif !== 'attack' || ply.class === 'miss') && taken < 2 ? { cause: 'chance' as const, blow: better } : null;

    // Not taking back what has just been taken comes before anything it leads to.
    const retake = wanted && own.move.to !== wanted.nodes[0]!.move.to ? retakeOf(wanted, previous ?? null) : null;
    if (retake && (!loss || loss.blow!.at > 0 || spoils(loss.blow!) <= spoils(retake.blow!))) return made(retake);
    // A pawn that could become a queen at once: nothing was plainer to see, short of a queen lost.
    if (chance?.blow?.motif === 'promotion' && chance.blow.at === 0 && (!loss || spoils(loss.blow!) < WORTH.q)) return made(chance);
    // The piece just put there to be taken comes before a smaller loss elsewhere.
    const hung = hungBy(own, evidence);
    if (hung && (!loss || spoils(hung) >= spoils(loss.blow!))) return made({ cause: 'enPrise', fault: 'put', blow: hung });
    if (chance && ply.class === 'miss' && (chance.blow!.at <= 2 || !loss)) return made(chance);
    if (loss) {
        const later = loss.blow!.at >= 2;
        // Nearest first: a piece there to take before one lost later, two targets at once before what comes of it.
        if (later && chance?.blow?.takes === 0) return made(chance);
        if (later && struck && (named(gesture!) || struck.cause === 'guard') && spoils(gesture!) >= spoils(loss.blow!)) return made(struck);
        // A piece that one move wins counts for more than the pawn that goes instead.
        if (chance?.blow?.at === 0 && spoils(chance.blow) >= spoils(loss.blow!) + 2) return made(chance);
        return made(loss);
    }
    if (chance) return made(chance);
    if (ply.class === 'miss' && quiet) return made(quiet);
    if (struck) return made(struck);
    const then = answer ? afterTrade(answer, theirs) : null;
    if (then) return made(threat === answer!.nodes[0]!.move.lan ? { cause: 'threat', fault: 'before', blow: then } : { cause: causeOf(then.motif), blow: then });
    const checks = answer ? checksOf(answer, theirs) ?? shelterOf(answer, theirs) : null;
    if (checks) return made({ cause: 'king', blow: checks });
    if (quiet) return made(quiet);
    const hunt = wanted && ply.class !== 'inaccuracy' ? checksOf(wanted, by) : null;
    if (hunt) return made({ cause: 'chance', blow: hunt });
    if (wanted && pawnEnding(own.before) && wanted.nodes[0]!.move.piece === 'k' && own.move.piece === 'p') return made({ cause: 'endgame' });
    return made({ cause: 'subtle' });
}

/** A blow, and where its targets stand as its line starts; the piece that falls too, when it is another. */
function placed(reel: Reel, blow: Blow): Blow {
    // A piece taken stands where it is before the capture; the others are struck once the move is played.
    const k = blow.motif === 'take' || blow.motif === 'retake' ? blow.at : blow.at + 1;
    const marks = blow.targets.map((t) => trail(reel.nodes, Math.min(k, reel.nodes.length), t.square)[0]!);
    const taken = reel.nodes.map((node, i) => (node.mover === blow.by && node.move.captured ? trail(reel.nodes, i, takenSquare(node))[0]! : null));
    const home = blow.takes === undefined || blow.motif === 'mate' || marks.some((square) => taken.includes(square)) ? null : taken[blow.takes];
    const falls = home && actor(reel.boards[0]!, home);
    return { ...blow, marks, ...(falls ? { falls } : {}) };
}

/** What the two lines do not have in common: the piece that falls in both is no reason. */
function apart(gone: readonly Exchange[], due: readonly Exchange[], by: Side): [Exchange[], Exchange[]] {
    const lost = [...gone];
    const won = [...due];
    for (const e of gone) {
        const worth = balance(e, by);
        const twin = won.findIndex((d) => d.square === e.square && d.by === e.by && d.lost[other(e.by)][0] === e.lost[other(e.by)][0]
            && Math.abs(balance(d, by) - worth) < 1
            // A piece lost much earlier than it would have been is lost; one won later is won all the same.
            && (worth >= 0 || Math.abs(d.at[0]! - (e.at[0]! + 1)) <= 2));
        if (twin < 0) continue;
        won.splice(twin, 1);
        lost.splice(lost.indexOf(e), 1);
    }
    return [lost, won];
}

const NAMED: readonly Motif[] = ['fork', 'discovery', 'skewer', 'pin', 'mate'];
const named = (blow: Blow) => NAMED.includes(blow.motif);
/** What a blow is after: the piece it wins, or the lesser of its two targets. */
function spoils(blow: Blow): number {
    if (blow.toll) return Math.max(0, blow.toll.lost.reduce((n, r) => n + WORTH[r], 0) - blow.toll.won.reduce((n, r) => n + WORTH[r], 0));
    return blow.motif === 'mate' ? 100 : Math.min(...blow.targets.map((t) => price(t.role)));
}

/** The first move of the answer, and what the move commented had to do with it. */
function struckBy(own: LineNode, answer: Reel, gesture: Blow, threat: Uci | null): Omit<Mistake, 'by' | 'moved' | 'from'> {
    const already = !gesture.next && gesture.targets.some((t) => t.role !== 'k' && t.square !== own.move.to && exposure(own.before, t.square, true) > 0);
    if (already || (threat === answer.nodes[0]!.move.lan && named(gesture))) return { cause: 'threat', blow: gesture, fault: 'before' };
    const fault = openedFor(own, answer, gesture);
    const cause = fault === 'opened' || fault === 'left' ? 'guard' : gesture.motif === 'attack' ? 'time' : causeOf(gesture.motif);
    return { cause, blow: gesture, ...(fault ? { fault } : {}) };
}

/** Whether the opponent has the same blow after the better move: it is not what the mistake is about. */
function comesAnyway(gesture: Blow, answer: Reel, wanted: Reel | null): boolean {
    const [first, ...rest] = wanted?.nodes ?? [];
    if (!first || rest[0]?.move.lan !== answer.nodes[0]!.move.lan) return false;
    const there = gestureOf(reelOf(first.move.after, rest.map((n) => n.move.lan), first.after), gesture.by);
    return there?.motif === gesture.motif && gesture.targets.every((t) => there.targets.some((o) => o.square === t.square && o.role === t.role));
}

/**
 * The piece moved can simply be taken, though the engine has better still for the opponent: what the player has to see all
 * the same. The answer must be worth as much, or else the piece is not to be had.
 */
function hungBy(own: LineNode, { best, reply }: PlyEvidence): Blow | null {
    const { after, mover, move } = own;
    const theirs = other(mover);
    const price = exposure(after, move.to, true) - (move.captured ? Math.round(WORTH[move.captured]) : 0);
    if (price < 2 || !best || !reply?.moves.length || reply.moves.some((uci) => uci.slice(2, 4) === move.to)) return null;
    const sign = mover === 'w' ? 1 : -1;
    const swing = mateFor(reply, theirs) !== null ? Infinity : best.cp !== null && reply.cp !== null ? (sign * (best.cp - reply.cp)) / 100 : 0;
    const taking = swing >= price ? retaking(own.move.after, move.to) : null;
    if (!taking) return null;
    const moved = actor(after, move.to)!;
    const striker = actor(after, taking.move.from)!;
    const back = exposure(after, move.to, true) < Math.round(WORTH[moved.role]) ? [striker.role] : [];
    return {
        by: theirs, motif: 'take', at: 0, takes: 0, ends: 0, line: ideaLine(own.move.after, [taking.move.lan], 1), striker, targets: [moved],
        toll: evenOut([moved.role], [...(move.captured ? [move.captured as Role] : []), ...back], moved.role),
    };
}

/** What the answer takes, and what the move had to do with it. */
function lossOf(own: LineNode, answer: Reel, haul: Haul | null, threat: Uci | null, evidence: PlyEvidence): Omit<Mistake, 'by' | 'moved' | 'from'> | null {
    if (!haul) return null;
    const theirs = other(own.mover);
    const win = winOf(answer, haul.exchange, theirs);
    if (!win) return null;
    // A guarded piece taken all the same: what happens if it is taken back tells why.
    if (win.blow.takes === 0 && win.since > 0) {
        const branch = evidence.recaptures?.find((r) => r.of === 'reply')?.line;
        const trap = branch ? trapOf(answer, branch, theirs) : null;
        if (trap) {
            const fault = threat === answer.nodes[0]!.move.lan ? 'before' : openedFor(own, answer, win.blow);
            return { cause: fault === 'before' ? 'threat' : causeOf(trap.motif), blow: trap, ...(fault ? { fault } : {}) };
        }
    }
    if (!isClear(win, answer)) return null;
    const { blow } = win;
    if (win.since === 0) {
        const fault = faultOf(own, win.home);
        // An even exchange is no loss.
        if (fault === 'took' && !blow.toll) return null;
        if (fault) return { cause: CAUSE_OF_FAULT[fault], fault, blow: fault === 'before' ? { ...blow, odds: oddsOn(own.before, win.home) } : blow };
    }
    if (threat !== null && threat === answer.nodes[0]!.move.lan) return { cause: 'threat', fault: 'before', blow };
    const fault = openedFor(own, answer, blow);
    return { cause: fault === 'opened' || fault === 'left' ? 'guard' : causeOf(blow.motif), blow, ...(fault ? { fault } : {}) };
}

/** The trap behind a capture: taken back the obvious way, the line of the engine wins more. */
function trapOf(answer: Reel, line: ProbeLine, by: Side): Blow | null {
    const reel = reelOf(answer.fen, line.moves, answer.base);
    if (reel.nodes.length < 3) return null;
    const mate = mateFor(line, by);
    const mated = mate !== null ? mateOf(reel, by, mate) : null;
    if (mated) return { ...mated, branch: true };
    const first = reel.nodes[0]!.move.to;
    const haul = principal(hauls(exchanges(reel.nodes).filter((e) => e.square !== first), by, 0));
    const win = haul ? winOf(reel, haul.exchange, by) : null;
    if (win && win.blow.takes! <= 4) return { ...win.blow, branch: true };
    const checks = checksOf(reel, by);
    return checks ? { ...checks, branch: true } : null;
}

/** What the move that should have been takes. */
function chanceOf(wanted: Reel, haul: Haul | null): Omit<Mistake, 'by' | 'moved' | 'from'> | null {
    const win = haul ? winOf(wanted, haul.exchange, wanted.nodes[0]!.mover) : null;
    return win && isClear(win, wanted) ? { cause: 'chance', blow: win.blow } : null;
}

/** The opponent has just taken: the move that should have been takes back. */
function retakeOf(wanted: Reel, previous: PlyInput | null): Omit<Mistake, 'by' | 'moved' | 'from'> | null {
    const node = wanted.nodes[0]!;
    if (!previous || !takesBack(node, previous) || see(node.before, node.move.from, node.move.to, true) <= 0) return null;
    const taken = actor(node.before, node.move.to)!;
    return { cause: 'chance', blow: { by: node.mover, motif: 'retake', at: 0, takes: 0, ends: 0, line: ideaLine(wanted.fen, [node.move.lan], 1), striker: actor(node.before, node.move.from)!, targets: [taken] } };
}

/** Whether a move takes back on the square the opponent has just taken on. */
export function takesBack(node: LineNode, previous: PlyInput | null): boolean {
    return !!previous && !!node.move.captured && previous.uci.slice(2, 4) === node.move.to && !!playNodes(previous.fen, [previous.uci])[0]?.move.captured;
}

/** Whether a move takes the queen that a pawn has just become: it is only that pawn that is won. */
export const uncrowns = (uci: Uci, previous: PlyInput | null | undefined): boolean => previous?.uci.length === 5 && previous.uci.slice(2, 4) === uci.slice(2, 4);

// —— The end of the game ——

function drawnBy(own: LineNode, evidence: PlyEvidence, by: Side): 'stalemate' | 'material' | null {
    const chess = new Chess(own.move.after);
    const winning = evidence.best ? winFor(evidence.best, by) >= 65 : true;
    if (!winning) return null;
    return chess.isStalemate() ? 'stalemate' : chess.isInsufficientMaterial() ? 'material' : null;
}

/** The moves to mate in a line, when it mates for a side. */
function mateFor(line: ProbeLine | undefined, side: Side): number | null {
    if (!line || line.mate === null || line.mate === 0) return null;
    return (line.mate > 0) === (side === 'w') ? Math.abs(line.mate) : null;
}

function mateOf(reel: Reel, by: Side, moves: number): Blow | null {
    const at = reel.nodes.findIndex((n) => n.mate && n.mover === by);
    if (at < 0 || moves > MATE_IN) return null;
    const node = reel.nodes[at]!;
    const theme = mateTheme(new TacticalLine(by, reel.nodes.slice(0, at + 1)));
    return { by, motif: 'mate', ...(theme ? { theme } : {}), at, takes: at, line: ideaLine(reel.fen, reel.nodes.map((n) => n.move.lan), at + 1), striker: actor(node.after, node.move.to)!, targets: [{ square: node.after.king(other(by))!, role: 'k', side: other(by) }] };
}

/** Whether the piece that moved was guarding the mating square, or the line to it. */
function letIn(own: LineNode, answer: Reel): Fault | null {
    const first = answer.nodes[0]!;
    const { from, to } = own.move;
    if (own.before.attacks(from).includes(first.move.to) && !own.after.attacks(to).includes(first.move.to)) return 'left';
    if (between(first.move.from, first.move.to).includes(from)) return 'opened';
    return null;
}

const pawnEnding = (position: Position) => position.all().every(([, p]) => p.role === 'k' || p.role === 'p');

/** A king move that gives up castling. */
function losesCastling(fen: string, own: LineNode): boolean {
    if (own.move.piece !== 'k' || isCastling(own)) return false;
    const rights = fen.split(' ')[2] ?? '-';
    return (own.mover === 'w' ? /[KQ]/ : /[kq]/).test(rights);
}

// —— What the better move does ——

function remedyOf(wanted: Reel, mistake: Pick<Mistake, 'blow'>, own: LineNode, previous: PlyInput | null): Remedy | null {
    if (wanted.nodes[0]!.move.lan === own.move.lan) return null;
    const before = wanted.boards[0]!;
    // The pieces the mistake costs, where they stood before the move; safe there, the better move is about something else.
    const homes = (mistake.blow?.targets ?? []).filter((t) => t.role !== 'k' && t.side === own.mover).map((t) => origin(own, t.square));
    const remedy = purposeOf(wanted, homes.filter((home) => before.at(home)?.side === own.mover && (home !== own.move.from || exposure(before, home, true) > 0)), previous);
    // Taken back all right, but with the wrong piece.
    const { to } = wanted.nodes[0]!.move;
    return remedy.does === 'retakes' && own.move.captured && own.move.to === to ? { ...remedy, does: 'retakesWith', piece: actor(wanted.boards[1]!, to)! } : remedy;
}

// —— The same reading, for a move that is no mistake ——

/**
 * What a good move strikes, read the way a chance missed is: the mate it leads to, the piece it takes, what comes of taking
 * back, two targets at once, a piece chased.
 */
export function readFeat({ ply, previous }: Context): Blow | null {
    const own = playNodes(ply.fen, [ply.uci])[0];
    if (!own) return null;
    const by = own.mover;
    const { reply, recaptures } = ply.evidence ?? {};
    const reel = reelOf(ply.fen, [ply.uci, ...(reply?.moves ?? [])], previous && takesBack(own, previous) ? Position.fromFen(previous.fen) : own.before);
    const mate = own.mate ? 0 : mateFor(reply, by);
    if (mate !== null) return mateOf(reel, by, mate + 1);
    const haul = principal(hauls(settled(exchanges(reel.nodes), reel.nodes.length), by, 0));
    const win = haul ? winOf(reel, haul.exchange, by) : null;
    if (win?.blow.takes === 0 && win.since === 0) return win.blow;
    const branch = recaptures?.find((r) => r.of === 'played')?.line;
    const trap = branch ? trapOf(reel, branch, by) : null;
    if (trap && trap.at <= 2) return trap;
    return win && win.blow.at === 0 ? win.blow : gestureOf(reel, by);
}

/** What there is to find in a position nobody has played yet (a puzzle), read as a chance missed would be: the best line is known. */
export function readChance({ ply: { fen, evidence }, previous }: Context): Blow | null {
    const best = evidence?.best;
    const [first] = best ? playNodes(fen, best.moves.slice(0, 1)) : [];
    if (!best || !first) return null;
    const by = first.mover;
    const wanted = reelOf(fen, best.moves, previous && takesBack(first, previous) ? Position.fromFen(previous.fen) : first.before);
    const mate = mateFor(best, by);
    const due = settled(exchanges(wanted.nodes), wanted.nodes.length);
    const blow = mate !== null ? mateOf(wanted, by, mate) : retakeOf(wanted, previous ?? null)?.blow ?? chanceOf(wanted, principal(hauls(due, by, 0)))?.blow ?? gestureOf(wanted, by) ?? checksOf(wanted, by);
    return blow && placed(wanted, blow);
}

/** What a move of a line strikes once the moves before it are played, and the capture that follows when what it strikes falls. */
export function strikeIn(fen: string, moves: readonly Uci[], at: number): Blow | null {
    const reel = reelOf(fen, moves, Position.fromFen(fen));
    const node = reel.nodes[at];
    const strike = node ? strikeAt(reel, at) : null;
    if (!node || !strike) return null;
    const next = reel.nodes[at + 2];
    const fallen = next?.move.captured ? trail(reel.nodes, at + 2, takenSquare(next))[at + 1] : null;
    const takes = strike.targets.some((target) => target.square === fallen) ? { takes: at + 2, ends: at + 2 } : {};
    return { by: node.mover, ...strike, at, ...takes, ...prelude(reel, at), line: ideaLine(fen, moves, at + 3) };
}

/** The capture a move of the game makes. @param line it, and what follows */
export const captureBy = ({ ply, previous }: Context, line: readonly Uci[]): Blow | null => captureIn(ply.fen, line, 0, uncrowns(line[0]!, previous) ? previous!.fen : ply.fen);

/** A capture of a line as a blow, whatever it comes to; up to the last capture that answers it on its square. @param since the board its pieces are counted from */
export function captureIn(fen: string, moves: readonly Uci[], at = 0, since = fen): Blow | null {
    const reel = reelOf(fen, moves, Position.fromFen(since));
    const node = reel.nodes[at];
    if (!node?.move.captured) return null;
    const square = takenSquare(node);
    const board = reel.boards[at]!;
    let ends = at;
    while (reel.nodes[ends + 1]?.move.captured && reel.nodes[ends + 1]!.move.to === node.move.to) ends++;
    // What was given on the way counts.
    const toll = tollBetween(reel.base, reel.boards[ends + 1]!, other(node.mover), node.move.captured);
    return { by: node.mover, motif: 'take', at, takes: at, ends, ...(toll?.lost.length ? { toll } : {}), striker: actor(board, node.move.from)!, targets: [actor(board, square)!], odds: oddsOn(board, square, node.move.from), ...prelude(reel, at), line: ideaLine(fen, moves, ends + 1) };
}

/** The themes that are blows, and the pieces they are told with (Cast.ts). */
const STRUCK: Partial<Record<Theme, (cast: readonly Actor[], after: Position, moved: Actor) => Pick<Blow, 'motif' | 'striker' | 'targets' | 'through'>>> = {
    fork: ([striker, ...targets]) => ({ motif: 'fork', striker: striker!, targets }),
    skewer: ([striker, ...targets]) => ({ motif: 'skewer', striker: striker!, targets }),
    discoveredAttack: ([striker, target, through, also]) => ({ motif: 'discovery', striker: striker!, targets: [target!, ...(also ? [also] : [])], through: through! }),
    // Attacked by the piece that moves, or already by another.
    trappedPiece: ([target], after, moved) => {
        const from = after.attackers(moved.side, target!.square);
        return { motif: 'trap', striker: from.length && !from.includes(moved.square) ? actor(after, from[0]!)! : moved, targets: [target!] };
    },
};

/** The blow a tactic or a threat of the bubble is about (Reasoning.ts), read on its own line, with the pieces it has named. */
export function blowIn({ line, at = 1, theme, actors, branch }: Idea): Blow | null {
    if (!line) return null;
    const { fen, moves } = line;
    const strikes = branch && !theme ? 2 : at - 1 - ((at - 1) % 2);
    const reel = reelOf(fen, moves, Position.fromFen(fen));
    const node = reel.nodes[strikes];
    if (!node) return null;
    const by = node.mover;
    if (node.mate) return mateOf(reel, by, strikes / 2 + 1);
    if (node.move.promotion && theme === 'promotion') return { by, motif: 'promotion', at: strikes, line: ideaLine(fen, moves, strikes + 1), striker: actor(node.before, node.move.from)!, targets: [] };
    const read = theme && theme !== 'hangingPiece' || branch ? strikeIn(fen, moves, strikes) : null;
    const cast = theme && actors[0] ? STRUCK[theme]?.(actors, node.after, actor(node.after, node.move.to)!) : undefined;
    const taken = reel.nodes[strikes + 2];
    const falls = taken?.move.captured && cast?.targets.some(({ square }) => square === takenSquare(taken)) ? { takes: strikes + 2, ends: strikes + 2 } : {};
    const found = cast && (cast.motif !== read?.motif || theme === 'skewer') ? { ...cast, ...falls, by, at: strikes, line: ideaLine(fen, moves, strikes + 3), ...prelude(reel, strikes) } : read;
    const blow = found ?? (branch ? null : captureIn(fen, moves)) ?? captureIn(fen, moves, 2);
    return blow && { ...blow, ...(branch ? { branch: true } : {}) };
}

/** What the answer to a move does for the one who plays it, seen from what he has in danger once the move is played. */
export function readAnswer(ply: PlyInput): Remedy | null {
    const own = playNodes(ply.fen, [ply.uci])[0];
    const moves = ply.evidence?.reply?.moves ?? [];
    if (!own || !moves.length) return null;
    const answer = reelOf(own.move.after, moves, own.after);
    const by = answer.nodes[0]?.mover;
    if (!by) return null;
    const endangered = own.after.all().filter(([square, piece]) => piece.side === by && piece.role !== 'k' && exposure(own.after, square, true) > 0);
    return purposeOf(answer, endangered.sort(([, a], [, b]) => WORTH[b.role] - WORTH[a.role]).map(([square]) => square), ply);
}

/** What the first move of a line does. `homes`: where the pieces it may be about stand before it. */
function purposeOf(reel: Reel, homes: readonly Square[], previous: PlyInput | null): Remedy {
    const node = reel.nodes[0]!;
    const by = node.mover;
    const before = reel.boards[0]!;
    const after = reel.boards[1]!;
    const line = ideaLine(reel.fen, [node.move.lan], 1);
    const { from, to } = node.move;
    if (node.mate) return { by, line, does: 'mate' };
    if (tradesQueens(reel)) return { by, line, does: 'queens' };
    const taken = node.move.captured ? actor(before, takenSquare(node)) : null;
    if (taken && takesBack(node, previous)) return { by, line, does: 'retakes', piece: taken };
    if (taken && see(before, from, to, true) > 0) return { by, line, does: 'takes', piece: taken };
    for (const home of homes) {
        const danger = exposure(before, home, true) > 0;
        const at = home === from ? to : home;
        // Castling has taken it along, or it is still in danger there.
        if (after.at(at)?.side !== by || exposure(after, at, true) > 0) continue;
        if (taken && danger && home !== from && before.attackers(taken.side, home).includes(taken.square)) return { by, line, does: 'removes', piece: taken, against: actor(before, home)! };
        if (home === from) return { by, line, does: 'saves', piece: actor(after, to)! };
        if (after.attacks(to).includes(home) && !before.attacks(from).includes(home)) return { by, line, does: 'guards', piece: actor(after, home)! };
        const shut = danger ? before.attackers(other(by), home).find((square) => between(square, home).includes(to)) : undefined;
        if (shut) return { by, line, does: 'covers', piece: actor(after, home)!, against: actor(after, shut)! };
    }
    if (isCastling(node)) return { by, line, does: 'castles' };
    const strike = gestureOf(reel, by);
    if (strike && strike.motif !== 'attack') return { by, line, does: 'strikes', blow: strike };
    if (node.move.san.includes('+')) return { by, line, does: 'check' };
    return { by, line, does: 'plain' };
}
