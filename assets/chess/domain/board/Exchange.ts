import type { Square } from '../types.ts';
import { other, type Piece, type Position, type Side } from './Position.ts';

/**
 * The static exchange evaluation (SEE) of the Chess Programming Wiki
 * (https://www.chessprogramming.org/Static_Exchange_Evaluation): what a capture wins once every piece
 * that can take back on the square has done so, the cheapest first, each side free to stop when going
 * on would lose. The pieces behind (a rook behind a rook, a queen behind a bishop) join in as the
 * squares free up. It is what tells « attacks an undefended pawn » from « offers a trade ».
 */
const SEE_VALUE: Record<Piece['role'], number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** Whether the piece on a square may go to another without uncovering its king. */
export function isFreeToTake(position: Position, from: Square, to: Square): boolean {
    const ray = position.pin(from);
    return ray === null || ray.includes(to);
}

function cheapestAttacker(position: Position, side: Side, square: Square, pins: boolean): Square | null {
    let best: Square | null = null;
    for (const from of position.attackers(side, square)) {
        if (pins && !isFreeToTake(position, from, square)) continue;
        if (best === null || SEE_VALUE[position.at(from)!.role] < SEE_VALUE[position.at(best)!.role]) best = from;
    }
    return best;
}

/**
 * What the side moving from `from` to `to` wins, in pawns, the exchanges on `to` played out: positive
 * when it wins material, 0 when even (or a safe square), negative when the piece is lost on the way.
 * @param pins count out the pieces pinned to their king, as Stockfish does: they defend nothing
 */
export function see(position: Position, from: Square, to: Square, pins = false): number {
    const attacker = position.at(from);
    if (!attacker) return 0;
    const target = position.at(to);
    const gain: number[] = [target ? SEE_VALUE[target.role] : 0];
    let board = position.with({ [from]: null, [to]: attacker });
    let onSquare = attacker;
    let side = other(attacker.side);
    for (;;) {
        const next = cheapestAttacker(board, side, to, pins);
        if (next === null) break;
        const piece = board.at(next)!;
        const after = board.with({ [next]: null, [to]: piece });
        // A king never takes into an attack.
        if (piece.role === 'k' && after.attackers(other(side), to).length) break;
        gain.push(SEE_VALUE[onSquare.role] - gain[gain.length - 1]!);
        board = after;
        onSquare = piece;
        side = other(side);
    }
    for (let d = gain.length - 1; d > 0; d--) gain[d - 1] = -Math.max(-gain[d - 1]!, gain[d]!);
    return gain[0]!;
}

/** The most a side wins by taking on a square (0 when it cannot take, or would lose by taking). */
export function captureGain(position: Position, side: Side, square: Square, pins = false): number {
    let best = 0;
    for (const from of position.attackers(side, square)) {
        if (position.at(from)!.role === 'k' && position.attackers(other(side), square).length) continue;
        if (pins && !isFreeToTake(position, from, square)) continue;
        best = Math.max(best, see(position, from, square, pins));
    }
    return best;
}

/** What the opponent wins by taking the piece on a square: the piece is « en prise » when it is above 0. */
export function exposure(position: Position, square: Square, pins = false): number {
    const piece = position.at(square);
    return piece ? captureGain(position, other(piece.side), square, pins) : 0;
}

/** The pieces of a side the opponent can win (by the exchange), the most costly first. */
export function enPrise(position: Position, side: Side): Array<{ square: Square; piece: Piece; loss: number }> {
    return position
        .all(side)
        .filter(([, p]) => p.role !== 'k')
        .map(([square, piece]) => ({ square, piece, loss: exposure(position, square) }))
        .filter((e) => e.loss > 0)
        .sort((a, b) => b.loss - a.loss);
}
