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
    /** Null while asleep: started again by the next search. */
    private worker: Worker | null = null;
    private ready: Promise<void> = Promise.resolve();
    private markReady: (() => void) | null = null;
    private pending: Pending | null = null;
    private queue: Promise<unknown> = Promise.resolve();
    private lastOptions = '';
    /** Put to sleep as soon as the search under way is over (the page went to the background meanwhile). */
    private sleepWhenIdle = false;
    private terminated = false;
    private readonly onVisibility = () => this.visibilityChanged();

    constructor() {
        this.wake();
        document.addEventListener('visibilitychange', this.onVisibility);
    }

    search(fen: string, options: SearchOptions, onUpdate?: (lines: Evaluation[]) => void): Promise<SearchResult> {
        // One search at a time: a new one stops the previous (which then resolves with what it had).
        this.stop();
        const run = this.queue.then(async () => {
            // Put to sleep while it was starting (the page left at that moment): started again.
            do {
                if (!this.terminated) this.wake();
                await this.ready;
            } while (!this.worker && !this.terminated);
            if (this.terminated) return { best: null, lines: [] };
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
        this.terminated = true;
        document.removeEventListener('visibilitychange', this.onVisibility);
        this.sleep();
    }

    /**
     * The page goes to the background: the engine's memory (WASM and its hash) is given back. Android
     * otherwise ends up closing the whole page, and the app came back to a dead screen.
     */
    private visibilityChanged(): void {
        if (document.visibilityState === 'visible') {
            this.sleepWhenIdle = false;
        } else if (this.pending) {
            this.sleepWhenIdle = true;
        } else {
            this.sleep();
        }
    }

    private wake(): void {
        if (this.worker) return;
        const worker = new Worker(WORKER_URL);
        this.worker = worker;
        this.lastOptions = '';
        worker.onmessage = (event: MessageEvent<string>) => this.onLine(String(event.data));
        this.ready = new Promise((resolve) => {
            this.markReady = resolve;
            const onReady = (event: MessageEvent<string>) => {
                if (event.data === 'readyok') {
                    worker.removeEventListener('message', onReady);
                    resolve();
                }
            };
            worker.addEventListener('message', onReady);
        });
        this.send('uci');
        this.send('setoption name Hash value 32');
        this.send('isready');
    }

    private sleep(): void {
        this.sleepWhenIdle = false;
        this.worker?.terminate();
        this.worker = null;
        // Never ready now: whoever waits for it must not wait forever.
        this.markReady?.();
        this.markReady = null;
        // A search cut short resolves with what it had found.
        const pending = this.pending;
        this.pending = null;
        pending?.resolve({ best: pending.lines[0]?.pv[0] ?? null, lines: pending.lines.filter(Boolean) });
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
            if (this.sleepWhenIdle && document.visibilityState === 'hidden') this.sleep();
        }
    }

    private send(command: string): void {
        this.worker?.postMessage(command);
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
