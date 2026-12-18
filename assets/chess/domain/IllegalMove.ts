import { Chess, type Square as ChessSquare } from 'chess.js';
import type { Square } from './types.ts';

/**
 * Why a move tried by the hand is not allowed, so that the board can say it rather than only refuse it: the piece
 * cannot go there at all, it is pinned to its king, the king is in check and the move does not parry it, the king
 * would walk into check, or castling is not possible (and why). The squares to show come with it: the king in
 * danger, the pieces that attack it, the pieces in the way. For castling, the square the king would cross or land
 * on comes first, then its attackers.
 */
export type IllegalReason =
    | { kind: 'unreachable' }
    | { kind: 'pinned'; king: Square; attackers: Square[] }
    | { kind: 'check'; king: Square; attackers: Square[] }
    | { kind: 'into-check'; king: Square; square: Square; attackers: Square[] }
    | { kind: 'castle'; why: 'lost' | 'rook-moved' | 'blocked' | 'in-check' | 'through' | 'into'; king: Square; squares: Square[] };

type Side = 'w' | 'b';

/** Null when the move is legal (with any promotion). */
export function whyIllegal(fen: string, from: Square, to: Square): IllegalReason | null {
    const chess = new Chess(fen);
    const piece = chess.get(from as ChessSquare);
    if (!piece) return { kind: 'unreachable' };
    if (chess.moves({ square: from as ChessSquare, verbose: true }).some((move) => move.to === to)) return null;
    const us = piece.color;
    const them: Side = us === 'w' ? 'b' : 'w';
    const king = kingOf(chess, us);
    if (!king) return { kind: 'unreachable' };

    if (piece.type === 'k') {
        const castle = castling(chess, fen, from, to, us, them);
        if (castle) return castle;
        const near = Math.max(Math.abs(file(from) - file(to)), Math.abs(rank(from) - rank(to))) === 1;
        if (!near || chess.get(to as ChessSquare)?.color === us) return { kind: 'unreachable' };
        const attackers = attackersAfter(chess, from, to, to, them);
        return attackers.length > 0 ? { kind: 'into-check', king: from, square: to, attackers } : { kind: 'unreachable' };
    }

    // Without its own king, would the piece go there? Then only the king's safety forbids it.
    const free = new Chess(fen);
    free.remove(king as ChessSquare);
    if (!free.moves({ square: from as ChessSquare, verbose: true }).some((move) => move.to === to)) return { kind: 'unreachable' };
    const checkers = chess.inCheck() ? chess.attackers(king as ChessSquare, them) as Square[] : [];
    const after = attackersAfter(chess, from, to, king, them);
    const still = checkers.filter((square) => after.includes(square));
    if (still.length > 0) return { kind: 'check', king, attackers: still };
    return { kind: 'pinned', king, attackers: after.filter((square) => !checkers.includes(square)) };
}

/** The king tries to castle (two squares along its first rank, or onto its own rook): why it cannot. */
function castling(chess: Chess, fen: string, from: Square, to: Square, us: Side, them: Side): IllegalReason | null {
    const home = us === 'w' ? '1' : '8';
    if (from !== `e${home}` || to[1] !== home) return null;
    const own = chess.get(to as ChessSquare);
    const short = to === `g${home}` || (to === `h${home}` && own?.type === 'r' && own.color === us);
    const long = to === `c${home}` || (to === `a${home}` && own?.type === 'r' && own.color === us);
    if (!short && !long) return null;

    const rights = fen.split(' ')[2] ?? '-';
    const right = short ? (us === 'w' ? 'K' : 'k') : (us === 'w' ? 'Q' : 'q');
    const other = short ? (us === 'w' ? 'Q' : 'q') : (us === 'w' ? 'K' : 'k');
    const rook = `${short ? 'h' : 'a'}${home}` as Square;
    if (!rights.includes(right)) {
        return { kind: 'castle', why: rights.includes(other) ? 'rook-moved' : 'lost', king: from, squares: [rook] };
    }
    const between = (short ? ['f', 'g'] : ['d', 'c', 'b']).map((f) => `${f}${home}` as Square);
    const blockers = between.filter((square) => chess.get(square as ChessSquare));
    if (blockers.length > 0) return { kind: 'castle', why: 'blocked', king: from, squares: blockers };
    if (chess.inCheck()) return { kind: 'castle', why: 'in-check', king: from, squares: chess.attackers(from as ChessSquare, them) as Square[] };
    const crossed = `${short ? 'f' : 'd'}${home}` as Square;
    const across = chess.attackers(crossed as ChessSquare, them) as Square[];
    if (across.length > 0) return { kind: 'castle', why: 'through', king: from, squares: [crossed, ...across] };
    const landing = `${short ? 'g' : 'c'}${home}` as Square;
    return { kind: 'castle', why: 'into', king: from, squares: [landing, ...(chess.attackers(landing as ChessSquare, them) as Square[])] };
}

/** Who would attack [target] once the piece on [from] stands on [to] (whatever it takes there, en passant too). */
function attackersAfter(chess: Chess, from: Square, to: Square, target: Square, them: Side): Square[] {
    const board = new Chess(chess.fen(), { skipValidation: true });
    const piece = board.remove(from as ChessSquare)!;
    if (piece.type === 'p' && file(from) !== file(to) && !board.get(to as ChessSquare)) {
        board.remove(`${to[0]}${from[1]}` as ChessSquare); // en passant
    }
    board.remove(to as ChessSquare);
    board.put(piece, to as ChessSquare);
    return board.attackers(target as ChessSquare, them) as Square[];
}

function kingOf(chess: Chess, color: Side): Square | null {
    for (const row of chess.board()) {
        for (const square of row) if (square?.type === 'k' && square.color === color) return square.square as Square;
    }
    return null;
}

const file = (square: string): number => square.charCodeAt(0) - 97;
const rank = (square: string): number => Number(square[1]);

/** What the board says, in a few words. */
export function illegalMessage(reason: IllegalReason): string | null {
    switch (reason.kind) {
        case 'unreachable':
            return null;
        case 'pinned':
            return 'Pièce clouée : elle protège ton roi';
        case 'check':
            return 'Ton roi est en échec : pare d’abord';
        case 'into-check':
            return `Ton roi serait en échec en ${reason.square}`;
        case 'castle':
            return {
                'lost': 'Roque perdu : le roi ou ses tours ont bougé',
                'rook-moved': 'Roque perdu de ce côté : la tour a bougé',
                'blocked': 'Roque impossible : le chemin n’est pas libre',
                'in-check': 'Pas de roque quand ton roi est en échec',
                'through': `Roque impossible : ${reason.squares[0]} est attaquée`,
                'into': `Roque impossible : ${reason.squares[0]} est attaquée`,
            }[reason.why];
    }
}
