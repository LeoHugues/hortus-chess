import { captureGain } from '../board/Exchange.ts';
import { other, type Role, type Side } from '../board/Position.ts';
import type { Square } from '../types.ts';
import type { LineNode } from './Line.ts';

/**
 * What changes hands along a line, exchange by exchange, so that it can be told in pieces (« ta dame contre un cavalier »)
 * and not in points. The values only compare: they are those of Larry Kaufman (« The Evaluation of Material Imbalances »,
 * 1999), where two minor pieces are worth more than a rook and a pawn, as every beginner's book says.
 */
export const WORTH: Readonly<Record<Role, number>> = { p: 1, n: 3.25, b: 3.25, r: 5, q: 9.75, k: 0 };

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

export const tollOf = (exchange: Exchange, side: Side): Toll => evenOut(exchange.lost[side], exchange.lost[other(side)]);

export function evenOut(given: readonly Role[], taken: readonly Role[]): Toll {
    const lost = [...given];
    const won: Role[] = [];
    for (const role of taken) {
        // A knight for a bishop is an even trade too.
        const at = lost.findIndex((r) => r === role || WORTH[r] === WORTH[role]);
        if (at >= 0) lost.splice(at, 1);
        else won.push(role);
    }
    return { lost, won };
}
