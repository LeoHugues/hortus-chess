import type { Evaluation, Uci } from '../domain/types.ts';

/** A chess engine speaking UCI (Stockfish in a Web Worker, see infrastructure/StockfishEngine.ts). */
export interface SearchOptions {
    depth?: number | null;
    movetime?: number | null;
    multipv?: number;
    /** Stockfish's "Skill Level", 0 to 20. */
    skill?: number;
    /** Stockfish's own strength limit; null for full strength. */
    elo?: number | null;
}

export interface SearchResult {
    best: Uci | null;
    /** The lines found, best first, from the side to move's point of view. */
    lines: Evaluation[];
}

export interface Engine {
    /**
     * Searches a position. `onUpdate` is called as the search deepens (the analysis board shows it live).
     * A new search stops the one running.
     */
    search(fen: string, options: SearchOptions, onUpdate?: (lines: Evaluation[]) => void): Promise<SearchResult>;
    stop(): void;
    terminate(): void;
}
