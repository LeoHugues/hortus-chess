/**
 * Records the review of a game as the app makes it (domain/Review.ts, domain/coach/Evidence.ts), with
 * Stockfish run by Node at fixed depths: a test fixture for Michel's commentary (tests/js/coach.test.ts),
 * the same every time. The PGN's headers are dropped: only the moves are kept, no names.
 *
 *   npx vite-node scripts/record-review.ts -- partie.pgn white > tests/js/fixtures/ma-partie.json
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { investigate, type LineSearch, type ProbeLine } from '../assets/chess/domain/coach/Evidence.ts';
import { isRecapture } from '../assets/chess/domain/Insight.ts';
import { review, type PositionEval } from '../assets/chess/domain/Review.ts';

const [pgnPath, player = 'white'] = process.argv.slice(2).filter((a) => a !== '--');
if (!pgnPath) throw new Error('Usage: record-review.ts <pgn> <white|black>');

const require = createRequire(import.meta.url);
const listeners: Array<(line: string) => void> = [];
const engine = require('stockfish')('lite-single', (line: string) => listeners.forEach((l) => l(line)));

interface Found { cp: number | null; mate: number | null; pv: string[] }
function search(fen: string, depth: number, multipv = 1): Promise<Found[]> {
    return new Promise((resolve) => {
        const lines: Found[] = [];
        const listener = (line: string) => {
            const m = line.match(/ multipv (\d+) score (cp|mate) (-?\d+).*? pv (.+)$/);
            if (m) lines[Number(m[1]) - 1] = { cp: m[2] === 'cp' ? Number(m[3]) : null, mate: m[2] === 'mate' ? Number(m[3]) : null, pv: m[4]!.trim().split(' ') };
            if (line.startsWith('bestmove')) {
                listeners.splice(listeners.indexOf(listener), 1);
                resolve(lines);
            }
        };
        listeners.push(listener);
        engine.processCommand(`setoption name MultiPV value ${multipv}`);
        engine.processCommand(`position fen ${fen}`);
        engine.processCommand(`go depth ${depth}`);
    });
}

const game = new Chess();
game.loadPgn(readFileSync(pgnPath, 'utf8'));
const moves = game.history({ verbose: true });
const positions = [moves[0]!.before, ...moves.map((m) => m.after)];
const evals: PositionEval[] = [];
const lines: Array<ProbeLine | null> = [];
for (const fen of positions) {
    const chess = new Chess(fen);
    if (chess.isCheckmate()) {
        evals.push({ cp: null, mate: chess.turn() === 'w' ? -1 : 1, best: null });
        lines.push(null);
        continue;
    }
    if (chess.isGameOver()) {
        evals.push({ cp: 0, mate: null, best: null });
        lines.push(null);
        continue;
    }
    const [first, second] = await search(fen, 14, 2);
    const sign = chess.turn() === 'w' ? 1 : -1;
    const pov = (l: Found) => ({ cp: l.cp === null ? null : l.cp * sign, mate: l.mate === null ? null : l.mate * sign });
    const best = first!.pv[0]!;
    const bestSan = new Chess(fen).move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] }).san;
    evals.push({ ...pov(first!), best, bestSan, second: second ? pov(second) : null });
    lines.push({ moves: first!.pv, ...pov(first!) });
}
const plies = moves.map((move, i) => ({ san: move.san, uci: move.lan, fen: move.before, legalMoves: new Chess(move.before).moves().length, recapture: isRecapture(moves[i - 1] ?? null, move) }));
const reviewed = review(plies, evals);
const lineSearch: LineSearch = async (fen, options) => (await search(fen, options.depth))[0] ?? null;
const evidence = await investigate(reviewed.map((p) => ({ fen: p.fen, uci: p.uci, class: p.class })), lines, lineSearch);
const out = {
    player,
    moves: moves.map((m) => m.san).join(' '),
    plies: reviewed.map((p, i) => ({ san: p.san, uci: p.uci, fen: p.fen, cp: p.cp, mate: p.mate, best: p.best, bestSan: p.bestSan, class: p.class, loss: p.loss, evidence: evidence[i] })),
};
process.stdout.write(`${JSON.stringify(out, null, 1)}\n`);
process.exit(0);
