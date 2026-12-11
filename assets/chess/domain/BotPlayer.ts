import { Chess } from 'chess.js';
import type { Engine } from '../ports/Engine.ts';
import { toUci, type Uci } from './types.ts';

/** How a bot plays, as the server describes it (App\Play\Bot::engineSettings). */
export interface BotSettings {
    skill: number;
    depth: number | null;
    movetime: number;
    uciElo: number | null;
    randomness: number;
}

/**
 * Chooses a bot's moves. A weak bot sometimes plays a random legal move (preferring captures, as
 * beginners do); otherwise Stockfish plays at the bot's level.
 */
export class BotPlayer {
    constructor(
        private readonly engine: Engine,
        private readonly settings: BotSettings,
        private readonly random: () => number = Math.random,
    ) {}

    async choose(fen: string): Promise<Uci> {
        const chess = new Chess(fen);
        const legal = chess.moves({ verbose: true });
        if (legal.length === 0) {
            throw new Error('No legal move.');
        }
        if (legal.length === 1) {
            return toUci(legal[0]!);
        }
        if (this.random() < this.settings.randomness) {
            const captures = legal.filter((m) => m.captured);
            const pool = captures.length > 0 && this.random() < 0.5 ? captures : legal;
            return toUci(pool[Math.floor(this.random() * pool.length)]!);
        }
        const result = await this.engine.search(fen, {
            skill: this.settings.skill,
            depth: this.settings.depth,
            movetime: this.settings.movetime,
            elo: this.settings.uciElo,
        });
        return result.best ?? toUci(legal[0]!);
    }

    /** A human-looking pause before the move, longer when the position is complex. */
    thinkingTime(fen: string): number {
        const legal = new Chess(fen).moves().length;
        return Math.min(1800, 250 + legal * 15 + this.random() * 400);
    }
}
