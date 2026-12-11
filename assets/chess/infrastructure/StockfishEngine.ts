import type { Engine, SearchOptions, SearchResult } from '../ports/Engine.ts';
import type { Evaluation } from '../domain/types.ts';

/**
 * Stockfish 19 (lite, single-threaded WASM) in a Web Worker, spoken to in UCI.
 * Served from public/engine/: no cross-origin isolation needed.
 */
const WORKER_URL = '/engine/stockfish-19-lite-single.js';

interface Pending {
    resolve: (result: SearchResult) => void;
    lines: Evaluation[];
    onUpdate: ((lines: Evaluation[]) => void) | undefined;
    turnSign: 1 | -1;
}

export class StockfishEngine implements Engine {
    private worker: Worker;
    private ready: Promise<void>;
    private pending: Pending | null = null;
    private queue: Promise<unknown> = Promise.resolve();
    private lastOptions = '';

    constructor() {
        this.worker = new Worker(WORKER_URL);
        this.worker.onmessage = (event: MessageEvent<string>) => this.onLine(String(event.data));
        this.ready = new Promise((resolve) => {
            const onReady = (event: MessageEvent<string>) => {
                if (event.data === 'readyok') {
                    this.worker.removeEventListener('message', onReady);
                    resolve();
                }
            };
            this.worker.addEventListener('message', onReady);
        });
        this.send('uci');
        this.send('setoption name Hash value 32');
        this.send('isready');
    }

    search(fen: string, options: SearchOptions, onUpdate?: (lines: Evaluation[]) => void): Promise<SearchResult> {
        // One search at a time: a new one stops the previous (which then resolves with what it had).
        this.stop();
        const run = this.queue.then(async () => {
            await this.ready;
            this.configure(options);
            return new Promise<SearchResult>((resolve) => {
                this.pending = { resolve, lines: [], onUpdate, turnSign: fen.split(' ')[1] === 'b' ? -1 : 1 };
                this.send(`position fen ${fen}`);
                const limits = [options.depth ? `depth ${options.depth}` : '', options.movetime ? `movetime ${options.movetime}` : ''].filter(Boolean);
                this.send(`go ${limits.join(' ') || 'infinite'}`);
            });
        });
        this.queue = run.catch(() => undefined);
        return run;
    }

    stop(): void {
        if (this.pending) {
            this.send('stop');
        }
    }

    terminate(): void {
        this.worker.terminate();
    }

    private configure(options: SearchOptions): void {
        const key = JSON.stringify([options.multipv ?? 1, options.skill ?? 20, options.elo ?? null]);
        if (key === this.lastOptions) return;
        this.lastOptions = key;
        this.send(`setoption name MultiPV value ${options.multipv ?? 1}`);
        this.send(`setoption name Skill Level value ${options.skill ?? 20}`);
        if (options.elo) {
            this.send('setoption name UCI_LimitStrength value true');
            this.send(`setoption name UCI_Elo value ${Math.max(1320, Math.min(3190, options.elo))}`);
        } else {
            this.send('setoption name UCI_LimitStrength value false');
        }
    }

    private onLine(line: string): void {
        const pending = this.pending;
        if (!pending) return;
        if (line.startsWith('info') && line.includes(' pv ')) {
            const parsed = parseInfo(line);
            if (parsed) {
                pending.lines[parsed.multipv - 1] = parsed.evaluation;
                pending.onUpdate?.(pending.lines.filter(Boolean));
            }
        } else if (line.startsWith('bestmove')) {
            const best = line.split(' ')[1];
            this.pending = null;
            pending.resolve({ best: best && best !== '(none)' ? best : null, lines: pending.lines.filter(Boolean) });
        }
    }

    private send(command: string): void {
        this.worker.postMessage(command);
    }
}

/** "info depth 18 seldepth 24 multipv 1 score cp 34 … pv e2e4 e7e5" → its evaluation. */
export function parseInfo(line: string): { multipv: number; evaluation: Evaluation } | null {
    const depth = /\bdepth (\d+)/.exec(line);
    const score = /\bscore (cp|mate) (-?\d+)/.exec(line);
    const pv = / pv (.+)$/.exec(line);
    if (!depth || !score || !pv || / (lowerbound|upperbound) /.test(line)) return null;
    const multipv = Number(/\bmultipv (\d+)/.exec(line)?.[1] ?? 1);
    return {
        multipv,
        evaluation: {
            depth: Number(depth[1]),
            cp: score[1] === 'cp' ? Number(score[2]) : null,
            mate: score[1] === 'mate' ? Number(score[2]) : null,
            pv: pv[1]!.trim().split(' '),
        },
    };
}
