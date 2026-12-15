import type { Color, Uci } from '../domain/types.ts';

/** A game played online (on Lichess, through the Board API), as the game page sees it. */
export interface OnlinePlayer {
    name: string;
    rating: number | null;
    title: string | null;
    aiLevel: number | null;
}

export interface OnlineGameFull {
    id: string;
    white: OnlinePlayer;
    black: OnlinePlayer;
    initialFen: string;
    clock: { initial: number; increment: number } | null;
    daysPerTurn: number | null;
    rated: boolean;
    speed: string;
    state: OnlineGameState;
}

export interface OnlineGameState {
    moves: Uci[];
    wtime: number;
    btime: number;
    status: string; // "started", "mate", "resign", "outoftime", "draw", "aborted"…
    winner: Color | null;
    drawOffer: Color | null;
    takebackOffer: Color | null;
}

export interface OnlineGameListener {
    full(game: OnlineGameFull): void;
    state(state: OnlineGameState): void;
    chat?(username: string, text: string): void;
    opponentGone?(gone: boolean, claimWinInSeconds: number | null): void;
    disconnected(): void;
}

export interface OnlineGameGateway {
    follow(gameId: string, listener: OnlineGameListener): void;
    unfollow(): void;
    /** The game's stream opened again at once (back in the app: the one held before may be dead). */
    renew(): void;
    move(gameId: string, uci: Uci, offeringDraw?: boolean): Promise<void>;
    resign(gameId: string): Promise<void>;
    abort(gameId: string): Promise<void>;
    draw(gameId: string, accept: boolean): Promise<void>;
    takeback(gameId: string, accept: boolean): Promise<void>;
    /** The opponent left for long enough: the victory, or a draw if the player would rather. */
    claimVictory(gameId: string): Promise<void>;
    claimDraw(gameId: string): Promise<void>;
    say(gameId: string, text: string): Promise<void>;
    chat(gameId: string): Promise<{ user: string; text: string }[] | null>;
}

/** Looking for an opponent: resolves with the game id once paired. */
export interface Seeker {
    seek(minutes: number, increment: number, rated: boolean, signal: AbortSignal, known: Set<string>): Promise<string>;
}
