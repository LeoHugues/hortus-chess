import type { Color } from './types.ts';

/**
 * The pieces taken so far, read from a position: what each side has captured (the opponent's pieces
 * missing from the board) and the material balance, in pawns, from White's point of view.
 * Promotions can bring a piece back: a count never goes below zero.
 */
export const PIECE_VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const START: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const ORDER = ['p', 'n', 'b', 'r', 'q'];

export interface Material {
    /** The pieces each side has taken, as letters of the taken colour (white took "p", "n"…; black took "P"…), weakest first. */
    captured: Record<Color, string[]>;
    /** White's material minus Black's, in pawns. */
    balance: number;
}

export function material(fen: string): Material {
    const board = fen.split(' ')[0] ?? '';
    const count: Record<string, number> = {};
    for (const char of board) {
        if (/[pnbrqPNBRQ]/.test(char)) count[char] = (count[char] ?? 0) + 1;
    }
    const captured: Record<Color, string[]> = { white: [], black: [] };
    let balance = 0;
    for (const piece of ORDER) {
        const whiteLeft = count[piece.toUpperCase()] ?? 0;
        const blackLeft = count[piece] ?? 0;
        balance += (whiteLeft - blackLeft) * PIECE_VALUES[piece]!;
        for (let i = 0; i < Math.max(0, START[piece]! - blackLeft); i++) captured.white.push(piece);
        for (let i = 0; i < Math.max(0, START[piece]! - whiteLeft); i++) captured.black.push(piece.toUpperCase());
    }
    return { captured, balance };
}
