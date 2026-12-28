import type { Move } from 'chess.js';
import { captureGain } from '../board/Exchange.ts';
import { other, Position, type Role, type Side } from '../board/Position.ts';
import type { Square } from '../types.ts';
import type { LineNode } from './Line.ts';

/**
 * What changes hands along a line, exchange by exchange, so that it can be told in pieces (« ta dame contre un cavalier »)
 * and not in points. The values only compare: they are those of Larry Kaufman (« The Evaluation of Material Imbalances »,
 * 1999), where two minor pieces are worth more than a rook and a pawn, as every beginner's book says.
 */
export const WORTH: Readonly<Record<Role, number>> = { p: 1, n: 3.25, b: 3.25, r: 5, q: 9.75, k: 0 };
export const worth = (roles: readonly Role[]): number => roles.reduce((sum, role) => sum + WORTH[role], 0);
/** Below half a pawn, both sides have given as much. */
export const EVEN = 0.5;

/** The captures on a square that answer one another, as long as the piece that took last stays there. */
export interface Exchange {
    square: Square;
    /** Their places in the line; -1 for the move commented, played just before it. */
    at: number[];
    /** The side that takes first. */
    by: Side;
    /** The pieces each side loses in it. */
    lost: Record<Side, Role[]>;
    /** What a pawn that queens there brings to its side. */
    made: Record<Side, number>;
    /** What a side can still take back when the line stops. */
    pending: Record<Side, number>;
}

/** The exchanges of a line, in order. `own`: the move commented, when the line answers it. */
export function exchanges(nodes: readonly LineNode[], own: LineNode | null = null): Exchange[] {
    const out: Exchange[] = [];
    const open = new Map<Square, Exchange>();
    const count = (node: LineNode, index: number): void => {
        const { from, to, captured, promotion } = node.move;
        const running = open.get(to);
        open.delete(from);
        open.delete(to);
        if (!captured && !promotion) return;
        const exchange = captured && running ? running : { square: to, at: [], by: node.mover, lost: { w: [], b: [] }, made: { w: 0, b: 0 }, pending: { w: 0, b: 0 } };
        if (exchange !== running) out.push(exchange);
        open.set(to, exchange);
        exchange.at.push(index);
        if (captured) exchange.lost[other(node.mover)].push(captured);
        if (promotion) exchange.made[node.mover] += WORTH[promotion] - WORTH.p;
    };
    if (own) count(own, -1);
    nodes.forEach(count);
    const last = nodes.at(-1);
    if (last) {
        const turn = last.after.turn;
        for (const [square, exchange] of open) {
            if (last.after.at(square)?.side === other(turn)) exchange.pending[turn] += captureGain(last.after, turn, square, true);
        }
    }
    return out;
}

/** What an exchange brings to a side, in pawns. */
export function balance(exchange: Exchange, side: Side): number {
    const value = (s: Side) => exchange.lost[other(s)].reduce((sum, role) => sum + WORTH[role], 0) + exchange.made[s] + exchange.pending[s];
    return value(side) - value(other(side));
}

/** What a side gives and what it gets, the same pieces cancelled out. */
export interface Toll {
    lost: Role[];
    won: Role[];
}

/** What it costs in all, in pawns. */
export const net = ({ lost, won }: Toll): number => worth(lost) - worth(won);

export const tollOf = (exchange: Exchange, side: Side): Toll => evenOut(exchange.lost[side], exchange.lost[other(side)]);

/** @param told the piece the words are about: a knight for a bishop being an even trade too, it is not the one cancelled */
export function evenOut(given: readonly Role[], taken: readonly Role[], told: Role | null = null): Toll {
    const lost = [...given];
    const won: Role[] = [];
    for (const role of taken) {
        const even = lost.filter((r) => WORTH[r] === WORTH[role]);
        const cancelled = even.find((r) => r !== told) ?? even[0];
        if (cancelled) lost.splice(lost.indexOf(cancelled), 1);
        else won.push(role);
    }
    return { lost, won };
}

const ROLES: readonly Role[] = ['q', 'r', 'b', 'n', 'p'];

/**
 * What a side gives and gets between two positions. `told`: see evenOut. A pawn that has become a queen is told by itself:
 * null, unless its side has won something besides.
 */
export function tollBetween(before: Position, after: Position, side: Side, told: Role | null = null): Toll | null {
    const count = (position: Position, s: Side, role: Role) => position.all(s).filter(([, p]) => p.role === role).length;
    const gone = (s: Side) => ROLES.map((role) => ({ role, n: count(before, s, role) - count(after, s, role) }));
    const [given, taken] = [gone(side), gone(other(side))];
    const crowned = taken.reduce((sum, { n }) => sum + Math.max(0, -n), 0);
    if (given.some(({ n }) => n < 0) || (crowned && given.every(({ n }) => !n))) return null;
    const roles = (list: typeof given) => list.flatMap(({ role, n }) => Array.from({ length: Math.max(0, role === 'p' ? n - (list === taken ? crowned : 0) : n) }, () => role));
    const [lost, won] = [roles(given), roles(taken)];
    return crowned && won.length ? null : evenOut(lost, won, told);
}

/**
 * The capture that evens a line out with the very next move, on another square: what has just been taken is not won for
 * good. Nothing when it is, or when the line goes on to win it again.
 *
 * @param since the position the pieces are counted from
 * @param at the place of the move that has just taken
 */
export function givenBack(since: string, moves: readonly Move[], at: number): Move | null {
    const [last, next] = [moves[at], moves[at + 1]];
    if (!last || !next?.captured || next.to === last.to) return null;
    const start = Position.fromFen(since);
    const behind = ({ after }: Move): number => {
        const toll = tollBetween(start, Position.fromFen(after), next.color as Side);
        return toll ? net(toll) : 0;
    };
    return behind(last) >= EVEN && [next, ...moves.slice(-2)].every((move) => behind(move) < EVEN) ? next : null;
}
