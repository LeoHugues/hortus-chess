/**
 * The stops of a review already gone through, game by game (domain/coach/Journey.ts), by the move they are about. Kept in
 * this browser: a game opened again later shows what it had to teach, not its questions once more. Only the last games.
 */
const KEY = 'hortus.parcours';
const GAMES = 40;

/** The games, the last one gone through first. */
type Notes = Array<[game: string, moves: number[]]>;

function notes(): Notes {
    try {
        const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
        return Array.isArray(kept) ? kept.filter((note): note is Notes[number] => Array.isArray(note) && typeof note[0] === 'string' && Array.isArray(note[1])) : [];
    } catch {
        return [];
    }
}

/** @param game the address of its page */
export const seenStops = (game: string): readonly number[] => notes().find(([address]) => address === game)?.[1] ?? [];

export function keepSeenStops(game: string, moves: readonly number[]): void {
    const others = notes().filter(([address]) => address !== game);
    try {
        localStorage.setItem(KEY, JSON.stringify([...(moves.length ? [[game, moves]] : []), ...others].slice(0, GAMES)));
    } catch {
        // Private browsing, storage full: the way starts afresh next time.
    }
}
