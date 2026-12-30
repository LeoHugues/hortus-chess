import type { Uci } from '../domain/types.ts';

/**
 * The position the player last saw in each game, on this phone: a move already played before their eyes is not played
 * again when they come back to the game.
 */
export interface Seen {
    fen: string;
    lastMove: Uci | null;
}

const KEY = 'hortus-seen';
/** More games than one plays at a time: the oldest are forgotten. */
const KEPT = 60;

export function lastSeen(game: string): Seen | null {
    return read()[game] ?? null;
}

export function keepSeen(game: string, seen: Seen): void {
    const { [game]: _, ...others } = read();
    try {
        localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([[game, seen], ...Object.entries(others)].slice(0, KEPT))));
    } catch {
        // Private browsing, storage full: at worst, a move is played twice.
    }
}

function read(): Record<string, Seen> {
    try {
        return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Seen> | null) ?? {};
    } catch {
        return {};
    }
}
