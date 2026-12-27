import type { Square } from '../types.ts';

/**
 * A position as a coach reads it: who stands where, what attacks what, which piece is pinned, which
 * one hangs. No legality here (chess.js plays the moves): only the geometry of the board, the way
 * python-chess offers it (`attacks`, `attackers`, `pin`), so that the code ported from Lichess
 * (domain/coach/Tagger.ts) reads like the original.
 */
export type Role = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type Side = 'w' | 'b';

export interface Piece {
    role: Role;
    side: Side;
}

/** The usual values; the king's only counts when a king is compared to the others. */
export const VALUE: Record<Role, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const KING_VALUE: Record<Role, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 };
export const RAY_ROLES: ReadonlySet<Role> = new Set<Role>(['b', 'r', 'q']);

export const other = (side: Side): Side => (side === 'w' ? 'b' : 'w');

export interface Pin {
    pinner: Square;
    pinned: Square;
    /** The piece behind the pinned one: the king (absolute) or a piece worth more. */
    behind: Square;
    absolute: boolean;
}

// —— Squares ——

export const fileOf = (square: Square): number => square.charCodeAt(0) - 97;
export const rankOf = (square: Square): number => Number(square[1]) - 1;
export const squareAt = (file: number, rank: number): Square | null =>
    file < 0 || file > 7 || rank < 0 || rank > 7 ? null : String.fromCharCode(97 + file) + String(rank + 1);
export const distance = (a: Square, b: Square): number => Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));

export const ALL_SQUARES: readonly Square[] = Array.from({ length: 64 }, (_, i) => squareAt(i % 8, Math.floor(i / 8))!);

const ROOK_DIRS: ReadonlyArray<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_DIRS: ReadonlyArray<[number, number]> = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const KING_STEPS: ReadonlyArray<[number, number]> = [...ROOK_DIRS, ...BISHOP_DIRS];
const KNIGHT_JUMPS: ReadonlyArray<[number, number]> = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];

function directionsOf(role: Role): ReadonlyArray<[number, number]> {
    return role === 'b' ? BISHOP_DIRS : role === 'r' ? ROOK_DIRS : role === 'q' ? KING_STEPS : [];
}

/** The step from a to b when they share a line (rank, file or diagonal), null otherwise. */
export function stepBetween(a: Square, b: Square): [number, number] | null {
    const df = fileOf(b) - fileOf(a);
    const dr = rankOf(b) - rankOf(a);
    if (df === 0 && dr === 0) return null;
    if (df !== 0 && dr !== 0 && Math.abs(df) !== Math.abs(dr)) return null;
    return [Math.sign(df), Math.sign(dr)];
}

/** The squares strictly between two squares on a line (empty when they share none): SquareSet.between. */
export function between(a: Square, b: Square): Square[] {
    const step = stepBetween(a, b);
    if (!step) return [];
    const out: Square[] = [];
    for (let s = squareAt(fileOf(a) + step[0], rankOf(a) + step[1]); s && s !== b; s = squareAt(fileOf(s) + step[0], rankOf(s) + step[1])) out.push(s);
    return out;
}

/** The whole line through two squares, edge to edge (empty when they share none): python-chess's ray. */
export function line(a: Square, b: Square): Square[] {
    const step = stepBetween(a, b);
    if (!step) return [];
    const out: Square[] = [a];
    for (const sign of [1, -1]) {
        for (let s = squareAt(fileOf(a) + step[0] * sign, rankOf(a) + step[1] * sign); s; s = squareAt(fileOf(s) + step[0] * sign, rankOf(s) + step[1] * sign)) out.push(s);
    }
    return out;
}

export function collinear(a: Square, b: Square, c: Square): boolean {
    const [ra, fa, rb, fb, rc, fc] = [rankOf(a), fileOf(a), rankOf(b), fileOf(b), rankOf(c), fileOf(c)];
    return (ra === rb && rb === rc) || (fa === fb && fb === fc) || (ra - fa === rb - fb && rb - fb === rc - fc) || (ra + fa === rb + fb && rb + fb === rc + fc);
}

// —— The position ——

export class Position {
    private constructor(
        readonly pieces: ReadonlyMap<Square, Piece>,
        /** The side to move. */
        readonly turn: Side,
    ) {}

    static fromFen(fen: string): Position {
        const [placement = '', turn = 'w'] = fen.split(' ');
        const pieces = new Map<Square, Piece>();
        placement.split('/').forEach((row, i) => {
            let file = 0;
            for (const char of row) {
                if (/\d/.test(char)) {
                    file += Number(char);
                    continue;
                }
                const lower = char.toLowerCase() as Role;
                pieces.set(squareAt(file, 7 - i)!, { role: lower, side: char === lower ? 'b' : 'w' });
                file++;
            }
        });
        return new Position(pieces, turn === 'b' ? 'b' : 'w');
    }

    /** The same pieces with some taken off or put on (null takes off), for the questions « and without it? ». */
    with(changes: Record<Square, Piece | null>, turn: Side = this.turn): Position {
        const pieces = new Map(this.pieces);
        for (const [square, piece] of Object.entries(changes)) {
            if (piece) pieces.set(square, piece);
            else pieces.delete(square);
        }
        return new Position(pieces, turn);
    }

    at(square: Square): Piece | undefined {
        return this.pieces.get(square);
    }

    /** Every piece of a side (or of both), with its square. */
    all(side?: Side): Array<[Square, Piece]> {
        return [...this.pieces].filter(([, p]) => side === undefined || p.side === side);
    }

    king(side: Side): Square | null {
        for (const [square, piece] of this.pieces) if (piece.role === 'k' && piece.side === side) return square;
        return null;
    }

    /** The squares the piece on a square attacks (protects, when one of its own stands there). */
    attacks(square: Square): Square[] {
        const piece = this.pieces.get(square);
        if (!piece) return [];
        const f = fileOf(square);
        const r = rankOf(square);
        const out: Square[] = [];
        if (piece.role === 'p') {
            const dr = piece.side === 'w' ? 1 : -1;
            for (const df of [-1, 1]) {
                const s = squareAt(f + df, r + dr);
                if (s) out.push(s);
            }
        } else if (piece.role === 'n' || piece.role === 'k') {
            for (const [df, dr] of piece.role === 'n' ? KNIGHT_JUMPS : KING_STEPS) {
                const s = squareAt(f + df, r + dr);
                if (s) out.push(s);
            }
        } else {
            for (const [df, dr] of directionsOf(piece.role)) {
                for (let i = 1; i < 8; i++) {
                    const s = squareAt(f + df * i, r + dr * i);
                    if (!s) break;
                    out.push(s);
                    if (this.pieces.has(s)) break;
                }
            }
        }
        return out;
    }

    /** The squares of a side's pieces that attack a square (pinned pieces included, as in python-chess). */
    attackers(side: Side, square: Square): Square[] {
        const out: Square[] = [];
        for (const [from, piece] of this.pieces) {
            if (piece.side === side && this.attacks(from).includes(square)) out.push(from);
        }
        return out;
    }

    /** The checkers of the side to move's king. */
    checkers(): Square[] {
        const king = this.king(this.turn);
        return king ? this.attackers(other(this.turn), king) : [];
    }

    isCheck(): boolean {
        return this.checkers().length > 0;
    }

    /**
     * The line along which a piece is pinned to its own king (python-chess's `pin`): the whole ray through
     * the king and the pinning piece, or null when the piece is free to move.
     */
    pin(square: Square): Square[] | null {
        const piece = this.pieces.get(square);
        if (!piece || piece.role === 'k') return null;
        const king = this.king(piece.side);
        if (!king) return null;
        const step = stepBetween(king, square);
        if (!step) return null;
        if (between(king, square).some((s) => this.pieces.has(s))) return null;
        for (let s = squareAt(fileOf(square) + step[0], rankOf(square) + step[1]); s; s = squareAt(fileOf(s) + step[0], rankOf(s) + step[1])) {
            const beyond = this.pieces.get(s);
            if (!beyond) continue;
            const diagonal = step[0] !== 0 && step[1] !== 0;
            const slides = beyond.role === 'q' || beyond.role === (diagonal ? 'b' : 'r');
            return beyond.side !== piece.side && slides ? line(king, square) : null;
        }
        return null;
    }

    isPinned(square: Square): boolean {
        return this.pin(square) !== null;
    }

    /** The material of a side, in pawns. */
    material(side: Side): number {
        let total = 0;
        for (const piece of this.pieces.values()) if (piece.side === side) total += VALUE[piece.role];
        return total;
    }

    materialDiff(side: Side): number {
        return this.material(side) - this.material(other(side));
    }

    /**
     * Whether a piece is defended, a defender behind an attacking line piece included (util.is_defended
     * of lichess-puzzler: a rook behind the rook that takes still takes back).
     */
    isDefended(square: Square): boolean {
        const piece = this.pieces.get(square);
        if (!piece) return false;
        if (this.attackers(piece.side, square).length) return true;
        for (const attacker of this.attackers(other(piece.side), square)) {
            if (RAY_ROLES.has(this.pieces.get(attacker)!.role) && this.with({ [attacker]: null }).attackers(piece.side, square).length) return true;
        }
        return false;
    }

    isHanging(square: Square): boolean {
        return !this.isDefended(square);
    }

    canBeTakenByLowerPiece(square: Square): boolean {
        const piece = this.pieces.get(square);
        if (!piece) return false;
        return this.attackers(other(piece.side), square).some((s) => {
            const attacker = this.pieces.get(s)!;
            return attacker.role !== 'k' && VALUE[attacker.role] < VALUE[piece.role];
        });
    }

    /** Attacked, and either hanging or takeable by a cheaper piece (util.is_in_bad_spot). */
    isInBadSpot(square: Square): boolean {
        const piece = this.pieces.get(square);
        if (!piece) return false;
        return this.attackers(other(piece.side), square).length > 0 && (this.isHanging(square) || this.canBeTakenByLowerPiece(square));
    }

    /** The opponent's pieces a piece attacks, with their squares. */
    attackedEnemies(square: Square): Array<[Square, Piece]> {
        const piece = this.pieces.get(square);
        if (!piece) return [];
        return this.attacks(square).flatMap((s) => {
            const target = this.pieces.get(s);
            return target && target.side !== piece.side ? [[s, target] as [Square, Piece]] : [];
        });
    }

    /** The squares a piece could go to if it were not pinned (pseudo-legal), for « the pin stops it ». */
    pseudoTargets(square: Square): Square[] {
        const piece = this.pieces.get(square);
        if (!piece) return [];
        if (piece.role !== 'p') return this.attacks(square).filter((s) => this.pieces.get(s)?.side !== piece.side);
        const dr = piece.side === 'w' ? 1 : -1;
        const out = this.attacks(square).filter((s) => this.pieces.get(s)?.side === other(piece.side));
        const one = squareAt(fileOf(square), rankOf(square) + dr);
        if (one && !this.pieces.has(one)) {
            out.push(one);
            const home = piece.side === 'w' ? 1 : 6;
            const two = squareAt(fileOf(square), rankOf(square) + 2 * dr);
            if (rankOf(square) === home && two && !this.pieces.has(two)) out.push(two);
        }
        return out;
    }

    /**
     * The pins on a side's pieces, absolute (to the king) and relative (to a piece worth more, the queen
     * behind the knight): the line piece that pins, the piece that cannot move without loss, what stands
     * behind it.
     */
    pinsOn(side: Side): Pin[] {
        const pins: Pin[] = [];
        for (const [pinner, slider] of this.pieces) {
            if (slider.side === side || !RAY_ROLES.has(slider.role)) continue;
            for (const [df, dr] of directionsOf(slider.role)) {
                let first: Square | null = null;
                for (let s = squareAt(fileOf(pinner) + df, rankOf(pinner) + dr); s; s = squareAt(fileOf(s) + df, rankOf(s) + dr)) {
                    const piece = this.pieces.get(s);
                    if (!piece) continue;
                    if (piece.side !== side) break;
                    if (first === null) {
                        if (piece.role === 'k') break;
                        first = s;
                        continue;
                    }
                    const front = this.pieces.get(first)!;
                    if (KING_VALUE[piece.role] > KING_VALUE[front.role]) {
                        pins.push({ pinner, pinned: first, behind: s, absolute: piece.role === 'k' });
                    }
                    break;
                }
            }
        }
        return pins;
    }

    /** Whether a pin holds: the piece cannot take the one that pins it, and leaving would cost what stands behind. */
    holds({ pinner, pinned, behind }: Pin): boolean {
        const { side } = this.at(pinned)!;
        const [front, back] = [this.at(pinner)!, this.at(behind)!];
        if (this.attackers(side, pinner).includes(pinned)) return false;
        return back.role === 'k' || VALUE[back.role] > VALUE[front.role] || !this.attackers(side, behind).some((square) => square !== pinned);
    }

    /** The number of pieces on the board, kings and pawns included. */
    count(): number {
        return this.pieces.size;
    }
}
