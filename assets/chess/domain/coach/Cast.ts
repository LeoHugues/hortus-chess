import { between, other, Position, VALUE } from '../board/Position.ts';
import type { Square } from '../types.ts';
import type { LineNode, TacticalLine } from './Line.ts';
import { type Actor, actor } from './Scene.ts';
import { isTrapped, type Theme } from './Tagger.ts';

/**
 * The pieces that tell a tactic (Tagger.ts names it), and when they are in place: a fork that comes after the next
 * exchange is not told, nor drawn, as if it were on the board.
 */
export interface Cast {
    actors: Actor[];
    /** How many moves of the line are played by then, the move that starts the tactic counted (1: with it). */
    at: number;
}

/** Further than this, no one follows: the tactic is named without its pieces. */
const SIGHT = 3;

/**
 * For the capture of a defender, the defender and the piece it guarded; for a fork, the piece that forks and its two
 * targets; for a pin or a skewer, the piece on the line, the one in front, the one behind; for an attack uncovered, the
 * piece that attacks, its target, the one that steps aside, and what this one attacks too; for a trapped piece, a
 * piece taken, a pawn on its way, that piece alone.
 */
export function castOf(line: TacticalLine, theme: Theme): Cast | null {
    const cast = find(line, theme);
    return cast && cast.at <= SIGHT && cast.actors.every(Boolean) ? cast : null;
}

function find({ nodes, pov }: TacticalLine, theme: Theme): Cast | null {
    const theirs = other(pov);
    /** The moves of the side the line is told for: 1, 3, 5… */
    const own = nodes.flatMap((node, i) => (i % 2 ? [{ node, i }] : []));
    switch (theme) {
        case 'capturingDefender':
            for (const { node: take, i } of own.slice(1)) {
                const first = nodes[i - 2]!;
                const defender = first.move.captured && actor(first.before, first.move.to);
                const guarded = take.move.captured && actor(take.before, take.move.to);
                if (defender && guarded) return { actors: [defender, guarded], at: i - 2 };
            }
            return null;
        case 'fork':
            for (const { node, i } of own) {
                const targets = node.after.attackedEnemies(node.move.to).filter(([, p]) => p.role !== 'p').map(([square]) => actor(node.after, square)!);
                if (targets.length >= 2) return { actors: [actor(node.after, node.move.to)!, ...targets.slice(0, 2)], at: i };
            }
            return null;
        case 'pin':
        case 'skewer':
            for (const { node: { after }, i } of own) {
                const pin = after.pinsOn(theirs).find((p) => after.at(p.pinner)?.side === pov && after.at(p.pinned)?.role !== 'p');
                if (pin) return { actors: [pin.pinner, pin.pinned, pin.behind].map((square) => actor(after, square)!), at: i };
            }
            return null;
        case 'discoveredAttack':
            return uncovered(nodes, own.map(({ i }) => i));
        case 'trappedPiece':
            for (const { node, i } of own.slice(1)) {
                const answer = nodes[i - 1]!;
                const home = answer.move.to === node.move.to ? answer.move.from : node.move.to;
                if (node.move.captured && isTrapped(answer.move.before, home)) return { actors: [actor(answer.before, home)!], at: i - 2 };
            }
            return null;
        case 'promotion': {
            const last = own.find(({ node }) => node.move.promotion);
            // Played at once, it is on the board already; or the threat, seen from before it.
            const pawn = last && (last.i > 1 ? actor(nodes[1]!.after, whereFrom(nodes, last.i, last.node.move.from)) : actor(last.node.before, last.node.move.from));
            return pawn ? { actors: [pawn], at: 1 } : null;
        }
        case 'hangingPiece': {
            const taken = nodes[1]?.move.captured && actor(nodes[1].before, nodes[1].move.to);
            return taken ? { actors: [taken], at: 1 } : null;
        }
        default:
            return null;
    }
}

/** A piece steps aside, and the one behind it gives check or takes next. */
function uncovered(nodes: readonly LineNode[], own: readonly number[]): Cast | null {
    for (const i of own) {
        const { move, after } = nodes[i]!;
        const slider = after.checkers().find((square) => square !== move.to);
        if (slider) return set(after, move.to, slider, after.king(after.turn)!, i);
        const next = nodes[i + 2];
        if (next?.move.captured && between(next.move.from, next.move.to).includes(move.from) && next.move.from !== move.to && nodes[i + 1]!.move.to !== next.move.to) {
            return set(after, move.to, next.move.from, next.move.to, i);
        }
    }
    return null;
}

/** The scene of an attack uncovered; the piece that steps aside may have a target of its own. */
function set(board: Position, mover: Square, slider: Square, target: Square, at: number): Cast | null {
    const pieces = [slider, target, mover].map((square) => actor(board, square));
    const own = board.attackedEnemies(mover)
        .filter(([square, piece]) => square !== target && VALUE[piece.role] >= 3)
        .sort(([, a], [, b]) => VALUE[b.role] - VALUE[a.role])[0];
    return pieces.every((piece): piece is Actor => piece !== null) ? { actors: [...pieces, ...(own ? [actor(board, own[0])!] : [])], at } : null;
}

/** Where a piece standing on a square before a move of the line was once its first move was played. */
function whereFrom(nodes: readonly LineNode[], before: number, square: Square): Square {
    let at = square;
    for (let i = before - 1; i > 1; i--) if (nodes[i]!.move.to === at) at = nodes[i]!.move.from;
    return at;
}
