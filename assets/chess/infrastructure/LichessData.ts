import type { Uci } from '../domain/types.ts';
import { readNdjson } from './Ndjson.ts';

/**
 * Lichess's public data, read from the browser: the opening explorer, the endgame tablebase,
 * the cloud evaluations and the TV. Answers are cached for the page's lifetime.
 */
export interface ExplorerMove {
    uci: Uci;
    san: string;
    white: number;
    draws: number;
    black: number;
    averageRating?: number;
}

export interface ExplorerResult {
    opening: { eco: string; name: string } | null;
    white: number;
    draws: number;
    black: number;
    moves: ExplorerMove[];
}

export interface TablebaseResult {
    category: string; // "win", "loss", "draw", "cursed-win", "blessed-loss", "unknown"…
    dtm: number | null;
    moves: Array<{ uci: Uci; san: string; category: string; dtm: number | null }>;
}

export interface CloudEval {
    depth: number;
    pvs: Array<{ cp?: number; mate?: number; moves: string }>;
}

const cache = new Map<string, Promise<unknown>>();

async function getJson<T>(url: string, token?: string): Promise<T | null> {
    const key = url;
    if (!cache.has(key)) {
        cache.set(key, fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null));
    }
    return (await cache.get(key)) as T | null;
}

export class LichessData {
    constructor(private readonly token: string | null = null) {}

    /** "masters" (games of titled players) or "lichess" (all rated games, 1600 and up by default). */
    explorer(fen: string, database: 'masters' | 'lichess' = 'lichess'): Promise<ExplorerResult | null> {
        const params = new URLSearchParams({ fen, moves: '12', topGames: '0', recentGames: '0' });
        if (database === 'lichess') {
            params.set('ratings', '1600,1800,2000,2200,2500');
            params.set('speeds', 'blitz,rapid,classical');
        }
        return getJson<ExplorerResult>(`https://explorer.lichess.ovh/${database}?${params}`, this.token ?? undefined);
    }

    /** For positions of seven pieces or fewer: the exact result with best play. */
    tablebase(fen: string): Promise<TablebaseResult | null> {
        return getJson<TablebaseResult>(`https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`);
    }

    /** A deep evaluation already computed by Lichess, when the position is known (null otherwise). */
    cloudEval(fen: string, multiPv = 3): Promise<CloudEval | null> {
        return getJson<CloudEval>(`https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multiPv}`);
    }

    /** The featured game of a TV channel, move by move, until the signal aborts. */
    async tv(channel: string, onEvent: (event: Record<string, any>) => void, signal: AbortSignal): Promise<void> {
        const path = channel === 'best' ? '/api/tv/feed' : `/api/tv/${encodeURIComponent(channel)}/feed`;
        const response = await fetch(`https://lichess.org${path}`, { signal });
        await readNdjson(response, onEvent, signal);
    }

    /**
     * One game, live (/api/stream/game/{id}): the game first (players, position), then each move with the clocks
     * (fen, lm, wc, bc). The stream ends with the game.
     */
    async game(id: string, onEvent: (event: Record<string, any>) => void, signal: AbortSignal): Promise<void> {
        const response = await fetch(`https://lichess.org/api/stream/game/${encodeURIComponent(id)}`, { signal });
        if (!response.ok) throw new Error(`Lichess: ${response.status}`);
        await readNdjson(response, onEvent, signal);
    }

    /** The current game of every TV channel. */
    tvChannels(): Promise<Record<string, { user: { name: string; title?: string }; rating: number; gameId: string; color: string }> | null> {
        return fetch('https://lichess.org/api/tv/channels').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    }
}

/** Counts the pieces of a FEN: the tablebase knows positions of seven or fewer. */
export const pieceCount = (fen: string): number => (fen.split(' ')[0]!.match(/[pnbrqk]/gi) ?? []).length;
