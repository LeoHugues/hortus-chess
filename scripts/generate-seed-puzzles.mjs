#!/usr/bin/env node
/**
 * Generates a small set of puzzles to start with, before the Lichess database is imported
 * (`php bin/console app:puzzles:import lichess_db_puzzle.csv.zst`).
 *
 * Stockfish plays games against itself at uneven strengths; whenever a move is a mistake that
 * leaves a unique winning answer (a mate, or a clear material win), the position becomes a puzzle,
 * in the format of the Lichess database: the FEN before the mistake, then the moves in UCI.
 *
 *   node scripts/generate-seed-puzzles.mjs [count] > data/puzzles/seed.csv
 */
import { createRequire } from 'node:module';
import { Chess } from 'chess.js';

const require = createRequire(import.meta.url);
const stockfish = require('stockfish');

const WANTED = Number(process.argv[2] ?? 300);
const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** A small UCI driver around the engine. */
class Engine {
    constructor() {
        this.listeners = [];
        this.sf = stockfish('lite-single', (line) => this.listeners.forEach((l) => l(line)));
    }
    send(cmd) { this.sf.processCommand(cmd); }
    async ready() {
        await new Promise((resolve) => {
            const l = (line) => { if (line === 'readyok') { this.off(l); resolve(); } };
            this.listeners.push(l);
            this.send('isready');
        });
    }
    off(l) { this.listeners = this.listeners.filter((x) => x !== l); }
    /** @returns {Promise<{best: string, lines: Array<{move: string, cp: number|null, mate: number|null}>}>} */
    analyse(fen, { depth = 12, multipv = 1, skill = 20 } = {}) {
        return new Promise((resolve) => {
            const lines = [];
            const l = (line) => {
                const m = line.match(/^info .*?depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+).*? pv (\S+)/);
                if (m && Number(m[1]) >= Math.min(depth, 6)) {
                    lines[Number(m[2]) - 1] = { move: m[5], cp: m[3] === 'cp' ? Number(m[4]) : null, mate: m[3] === 'mate' ? Number(m[4]) : null };
                }
                const b = line.match(/^bestmove (\S+)/);
                if (b) { this.off(l); resolve({ best: b[1], lines }); }
            };
            this.listeners.push(l);
            this.send(`setoption name Skill Level value ${skill}`);
            this.send(`setoption name MultiPV value ${multipv}`);
            this.send(`position fen ${fen}`);
            this.send(`go depth ${depth}`);
        });
    }
}

/** Score from the side to move, in centipawns (mates as ±100 000). */
const score = (line) => (line.mate !== null ? Math.sign(line.mate) * (100000 - Math.abs(line.mate)) : line.cp);
const material = (chess, color) => chess.board().flat().filter((p) => p && p.color === color).reduce((s, p) => s + VALUES[p.type], 0);
const pieceCount = (chess) => chess.board().flat().filter(Boolean).length;
const uci = (m) => m.from + m.to + (m.promotion ?? '');
const play = (chess, move) => chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });

function themesFor(start, solution, mateIn) {
    const themes = new Set();
    const chess = new Chess(start);
    const us = chess.turn() === 'w' ? 'b' : 'w'; // the solver: the side not to move in the puzzle's FEN
    const moves = [];
    for (const m of solution) moves.push(play(chess, m));
    const ours = moves.filter((m, i) => i % 2 === 1);
    const first = ours[0];
    if (mateIn) {
        themes.add('mate');
        themes.add(`mateIn${Math.min(mateIn, 5)}`);
        const king = chess.board().flat().find((p) => p && p.type === 'k' && p.color !== us);
        const lastMove = ours[ours.length - 1];
        if (king && lastMove) {
            const kingRank = king.square[1];
            const backRank = king.color === 'w' ? '1' : '8';
            if (kingRank === backRank && ['r', 'q'].includes(lastMove.piece) && lastMove.to[1] === backRank) themes.add('backRankMate');
            if (lastMove.piece === 'n') {
                const around = neighbours(king.square).every((sq) => { const p = chess.get(sq); return p && p.color === king.color; });
                if (around) themes.add('smotheredMate');
            }
        }
    } else {
        themes.add(Math.abs(materialSwing(start, solution, us)) >= 5 ? 'crushing' : 'advantage');
    }
    if (first?.captured) {
        const check = new Chess(start);
        play(check, solution[0]);
        const defended = check.attackers(first.to, first.color === 'w' ? 'b' : 'w').length > 0;
        if (!defended && solution.length === 2) themes.add('hangingPiece');
    }
    if (first && !mateIn) {
        const after = new Chess(start);
        play(after, solution[0]);
        play(after, solution[1]);
        const targets = after.moves({ verbose: true, square: first.to, legal: false })
            .filter((m) => m.captured && (VALUES[m.captured] >= 3 || m.captured === 'k'));
        if (after.inCheck() && targets.length >= 1 && first.piece === 'n') themes.add('fork');
        else if (targets.length >= 2) themes.add('fork');
    }
    if (moves.some((m) => m.promotion)) themes.add('promotion');
    const n = ours.length;
    themes.add(n === 1 ? 'oneMove' : n === 2 ? 'short' : n === 3 ? 'long' : 'veryLong');
    const pieces = pieceCount(new Chess(start));
    themes.add(pieces <= 12 ? 'endgame' : new Chess(start).moveNumber() <= 12 ? 'opening' : 'middlegame');
    return [...themes];
}

function materialSwing(start, solution, us) {
    const chess = new Chess(start);
    const them = us === 'w' ? 'b' : 'w';
    const before = material(chess, us) - material(chess, them);
    for (const m of solution) play(chess, m);
    return material(chess, us) - material(chess, them) - before;
}

function neighbours(square) {
    const f = square.charCodeAt(0), r = Number(square[1]);
    const out = [];
    for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
        if (!df && !dr) continue;
        const nf = f + df, nr = r + dr;
        if (nf >= 97 && nf <= 104 && nr >= 1 && nr <= 8) out.push(String.fromCharCode(nf) + nr);
    }
    return out;
}

function estimateRating(mateIn, ourMoves, swing, depthFound) {
    let rating = mateIn ? [0, 650, 1250, 1750, 2100, 2300][Math.min(mateIn, 5)] : [0, 1000, 1550, 1950][Math.min(ourMoves, 3)];
    if (!mateIn && swing >= 8) rating -= 100;
    rating += depthFound * 15;
    return Math.round(rating + (Math.random() * 300 - 150));
}

/**
 * From a position where the solver is to move and wins: the solution, each of the solver's moves the
 * only good one, the opponent answering with its best.
 */
async function solve(engine, fen, mateIn) {
    const chess = new Chess(fen);
    const line = [];
    const maxOurs = mateIn ? mateIn : 2;
    for (let i = 0; i < maxOurs; i++) {
        const { lines } = await engine.analyse(chess.fen(), { depth: 16, multipv: 2 });
        const [best, second] = lines;
        if (!best) return null;
        const isLastMate = best.mate === 1;
        if (!isLastMate && second) {
            const gap = score(best) - score(second);
            // Unique: the second best is clearly worse (or no longer winning).
            if (mateIn ? second.mate !== null && second.mate > 0 && second.mate <= best.mate + 1 : !(gap >= 200 && score(second) < 250)) {
                return null;
            }
        }
        line.push(best.move);
        play(chess, best.move);
        if (chess.isCheckmate()) return line;
        if (!mateIn && i === maxOurs - 1) break;
        const reply = await engine.analyse(chess.fen(), { depth: 12 });
        if (!reply.best || reply.best === '(none)') return mateIn ? null : line;
        if (!mateIn) {
            // A second move only when it takes back material (the point of the combination).
            const after = new Chess(chess.fen());
            play(after, reply.best);
            const follow = await engine.analyse(after.fen(), { depth: 14, multipv: 2 });
            const [b2, s2] = follow.lines;
            const m2 = b2 && new Chess(after.fen()).move({ from: b2.move.slice(0, 2), to: b2.move.slice(2, 4), promotion: b2.move[4] });
            if (!b2 || !m2?.captured || (s2 && score(b2) - score(s2) < 200)) break;
        }
        line.push(reply.best);
        play(chess, reply.best);
    }
    if (mateIn) return chess.isCheckmate() ? line : null;
    return line.length % 2 === 1 ? line : line.slice(0, -1);
}

async function main() {
    const engine = new Engine();
    engine.send('uci');
    await engine.ready();
    const found = new Map();
    let games = 0;
    process.stderr.write(`Recherche de ${WANTED} problèmes…\n`);
    while (found.size < WANTED && games < WANTED * 20) {
        games++;
        const chess = new Chess();
        const skills = [Math.floor(Math.random() * 12), Math.floor(Math.random() * 12)];
        let previous = null; // eval for the side to move, before the last move
        for (let ply = 0; ply < 140 && !chess.isGameOver(); ply++) {
            const fenBefore = chess.fen();
            // The mover: sometimes a random move (the mistakes worth punishing), usually the engine at its skill.
            let move;
            if (ply < 4) {
                const legal = chess.moves({ verbose: true });
                move = uci(legal[Math.floor(Math.random() * legal.length)]);
            } else if (Math.random() < 0.12) {
                const legal = chess.moves({ verbose: true });
                move = uci(legal[Math.floor(Math.random() * legal.length)]);
            } else {
                move = (await engine.analyse(fenBefore, { depth: 5, skill: skills[ply % 2] })).best;
            }
            if (!move || move === '(none)') break;
            play(chess, move);
            if (ply < 12 || chess.isGameOver()) continue;
            const { lines } = await engine.analyse(chess.fen(), { depth: 12, multipv: 1 });
            const best = lines[0];
            if (!best) continue;
            const now = score(best);
            // The move just played threw the game away: the side to move now wins, and did not before.
            const wasFine = previous === null || -previous < 150;
            previous = now;
            if (!wasFine || !(best.mate !== null ? best.mate > 0 && best.mate <= 4 : now >= 300 && now < 1500)) continue;
            const mateIn = best.mate !== null && best.mate > 0 ? best.mate : 0;
            const solution = await solve(engine, chess.fen(), mateIn);
            if (!solution || !solution.length) continue;
            const moves = [move, ...solution];
            const ours = Math.ceil(solution.length / 2);
            const swing = materialSwing(fenBefore, moves, chess.turn());
            if (!mateIn && swing < 2) continue;
            const id = 'H' + Buffer.from(fenBefore + move).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(-6);
            if (found.has(id)) continue;
            const rating = Math.max(400, estimateRating(mateIn, ours, swing, ply / 20));
            const themes = themesFor(fenBefore, moves, mateIn);
            found.set(id, [id, fenBefore, moves.join(' '), rating, 90, 90, 500, themes.join(' '), '', '']);
            process.stderr.write(`\r${found.size} / ${WANTED} (${games} parties)   `);
            break; // one puzzle per game: more variety
        }
    }
    process.stdout.write('PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags\n');
    for (const row of found.values()) process.stdout.write(row.join(',') + '\n');
    process.stderr.write('\n');
    process.exit(0);
}

main();
