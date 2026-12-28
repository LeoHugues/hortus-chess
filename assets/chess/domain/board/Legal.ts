import { Chess, type Move } from 'chess.js';
import type { Uci } from '../types.ts';

/** How many results are remembered: more than the bubble of a move and its two answers ask for. */
const KEPT = 1000;

/**
 * What chess.js works out from a position is the slow part of what the coach does, and he comes back to the same few boards
 * again and again: the last results are kept.
 */
function remembered<T>(work: (fen: string, uci: Uci) => T): (fen: string, uci?: Uci) => T {
    const known = new Map<string, T>();
    return (fen, uci = '') => {
        const asked = `${fen} ${uci}`;
        if (!known.has(asked)) {
            if (known.size >= KEPT) known.delete(known.keys().next().value!);
            known.set(asked, work(fen, uci));
        }
        return known.get(asked)!;
    };
}

/** The legal moves of a position, each with its SAN and the board it leads to. */
export const legalMoves: (fen: string) => readonly Move[] = remembered((fen) => new Chess(fen).moves({ verbose: true }));

/** A move played; null when it does not fit the position. */
export const play: (fen: string, uci: Uci) => Move | null = remembered((fen, uci) => {
    try {
        return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
        return null;
    }
});

/** The move that mates, when there is one. */
export const mateIn = (fen: string): Move | undefined => legalMoves(fen).find(({ san }) => san.includes('#'));
