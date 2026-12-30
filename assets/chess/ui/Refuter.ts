import { StockfishEngine } from '../infrastructure/StockfishEngine.ts';
import { explainWrong, type Explanation } from '../domain/coach/Refutation.ts';
import { Chess } from 'chess.js';
import { parseUci, type Uci } from '../domain/types.ts';
import { playerSettings } from './page.ts';

/** Deep enough for a tactic, short enough for the player who waits: the first of the two reached. */
const SEARCH = { depth: 14, movetime: 900 };

/**
 * Finds what punishes a wrong move, and lets the coach say it. The engine is only started at the first mistake: most
 * puzzles never need it.
 */
export class Refuter {
    private engine: StockfishEngine | null = null;

    async explain(fen: string, wrong: Uci): Promise<Explanation | null> {
        const { coach } = playerSettings();
        try {
            const chess = new Chess(fen);
            chess.move(parseUci(wrong));
            if (chess.isGameOver()) return explainWrong(fen, wrong, { pv: [], cp: 0, mate: null }, coach);
            this.engine ??= new StockfishEngine();
            const line = (await this.engine.search(chess.fen(), SEARCH)).lines[0];
            return line?.pv.length ? explainWrong(fen, wrong, line, coach) : null;
        } catch {
            return null;
        }
    }

    destroy(): void {
        this.engine?.terminate();
        this.engine = null;
    }
}
