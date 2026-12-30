import { between, KING_VALUE, other, Position, VALUE } from '../board/Position.ts';
import type { Square } from '../types.ts';
import type { LineNode, TacticalLine } from './Line.ts';
import { type Actor, actor } from './Scene.ts';
import { deflected, forked, held, isTrapped, skewered, type Theme } from './Tagger.ts';

/**
 * The pieces that tell a tactic (Tagger.ts names it), and when they are in place: a fork that comes after the next
 * exchange is not told, nor drawn, as if it were on the board.
 */
export interface Cast {
    actors: Actor[];
    /** How many moves of the line are played by then, the move that starts the tactic counted (1: with it). */
    at: number;
}

/** Further than this, no one follows. */
const SIGHT = 3;

/**
 * For the capture of a defender, the defender and the piece it guarded, as for one drawn away; for a fork, the piece
 * that forks and its two targets; for a pin or a skewer, the piece on the line, the one in front, the one behind; for an
 * attack uncovered, the piece that attacks, its target, the one that steps aside, and what this one attacks too; for a
 * double check, the two pieces that give it and the king; for a trapped piece, a piece taken, a pawn on its way, a king
 * without its pawns, that piece alone. The other themes are about moves more than pieces: null.
 */
export function castOf(line: TacticalLine, theme: Theme): Cast | null {
    const cast = find(line, theme);
    return cast && cast.at <= SIGHT && cast.actors.every(Boolean) ? cast : null;
}

/** The themes told by moves more than by pieces: there is nothing else to show of them than the moves. */
const PLAYED: ReadonlySet<Theme> = new Set<Theme>(['attraction', 'intermezzo', 'interference', 'clearance', 'sacrifice', 'underPromotion', 'xRayAttack', 'attackingF2F7', 'advancedPawn', 'enPassant', 'collinearMove']);

export const isPlayed = (theme: Theme): boolean => PLAYED.has(theme) || /mate/i.test(theme);

/** With no theme to name, the piece under attack that the line takes with its second move, whatever the answer to the first. */
export function falling({ nodes, pov }: TacticalLine): Actor | null {
    const [answer, take] = [nodes[2], nodes[3]];
    if (!answer || !take?.move.captured || take.move.captured === 'p') return null;
    const piece = actor(answer.before, answer.move.to === take.move.to ? answer.move.from : take.move.to);
    return piece && answer.before.attackers(pov, piece.square).length ? piece : null;
}

function find(line: TacticalLine, theme: Theme): Cast | null {
    const { nodes, pov } = line;
    const theirs = other(pov);
    /** The moves of the side the line is told for: 1, 3, 5… */
    const own = nodes.flatMap((node, i) => (i % 2 ? [{ node, i }] : []));
    /** Later than the first move, a piece is told to act when it has just moved. */
    const moves = (i: number, piece: Square) => i === 1 || nodes[i]!.move.to === piece;
    switch (theme) {
        case 'capturingDefender':
            for (const { node: take, i } of own.slice(1)) {
                const first = nodes[i - 2]!;
                if (!first.move.captured || !take.move.captured || take.move.captured === 'p') continue;
                // The piece taken did guard the other one, which has not moved since.
                if (nodes[i - 1]!.move.to === take.move.to || !first.before.attackers(theirs, take.move.to).includes(first.move.to)) continue;
                return { actors: [actor(first.before, first.move.to)!, actor(take.before, take.move.to)!], at: i - 2 };
            }
            return null;
        case 'fork':
            for (const { node, i } of own) {
                const targets = forked(node).map((square) => actor(node.after, square)!).sort((a, b) => KING_VALUE[b.role] - KING_VALUE[a.role]);
                if (targets.length >= 2) return { actors: [actor(node.after, node.move.to)!, ...targets.slice(0, 2)], at: i };
            }
            return null;
        case 'pin':
            for (const { node: { after }, i } of own) {
                const [pinned] = held(after, pov).map((square) => actor(after, square)!).filter(({ role }) => role !== 'p').sort((a, b) => VALUE[b.role] - VALUE[a.role]);
                const pin = pinned && after.pinsOn(theirs).find((p) => p.absolute && p.pinned === pinned.square && after.holds(p));
                if (!pin) continue;
                // Since when: the pin may have been there before it matters.
                const same = (board: Position) => board.pinsOn(theirs).some((p) => p.pinner === pin.pinner && p.pinned === pin.pinned && p.absolute);
                const at = own.find(({ node }) => same(node.after))!.i;
                return moves(at, pin.pinner) ? { actors: [pin.pinner, pin.pinned, pin.behind].map((square) => actor(after, square)!), at } : null;
            }
            return null;
        case 'skewer': {
            const take = skewered(line);
            if (take === null || nodes[take]!.move.captured === 'p' || !moves(take - 2, nodes[take]!.move.from)) return null;
            return { actors: [nodes[take]!.move.from, nodes[take - 1]!.move.from, nodes[take]!.move.to].map((square) => actor(nodes[take - 2]!.after, square)!), at: take - 2 };
        }
        case 'deflection': {
            const take = deflected(line);
            if (take === null || !nodes[take]!.move.captured || nodes[take]!.move.captured === 'p') return null;
            return { actors: [nodes[take - 1]!.move.from, nodes[take]!.move.to].map((square) => actor(nodes[take - 2]!.after, square)!), at: take - 2 };
        }
        case 'doubleCheck':
            for (const { node: { after }, i } of own) {
                const checkers = after.checkers();
                if (checkers.length > 1) return { actors: [...checkers, after.king(theirs)!].map((square) => actor(after, square)!), at: i };
            }
            return null;
        case 'exposedKing': {
            // The check that comes at once, or that a quiet move prepares.
            const check = own.find(({ node }) => node.after.isCheck());
            const { after } = check?.node ?? {};
            return check && after && (check.i === 1 || !nodes[1]!.move.captured) ? { actors: [actor(after, after.king(theirs)!)!], at: check.i } : null;
        }
        case 'discoveredAttack':
            return uncovered(nodes, own.map(({ i }) => i));
        case 'trappedPiece':
            for (const { node, i } of own.slice(1)) {
                let square = node.move.to;
                let at = i;
                if (!node.move.captured) continue;
                // Since when: it may have been trapped before it is taken.
                for (let j = i - 1; j > 1; j -= 2) {
                    const answer = nodes[j]!.move;
                    const from = answer.to === square ? answer.from : square;
                    if (!isTrapped(answer.before, from)) break;
                    square = from;
                    at = j - 1;
                }
                if (at < i) return { actors: [actor(nodes[at]!.after, square)!], at };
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
        const next = nodes[i + 2]?.move;
        if (!next?.captured || next.captured === 'p' || next.from === move.to || nodes[i + 1]!.move.to === next.to) continue;
        // The way is open at once, with nothing else on it.
        if (between(next.from, next.to).includes(move.from) && after.attackers(other(after.turn), next.to).includes(next.from)) {
            return set(after, move.to, next.from, next.to, i);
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
