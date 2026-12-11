#!/usr/bin/env node
/**
 * Checks that Stockfish agrees with every move to find in the lessons (content/lessons.yaml):
 * the expected move is its best one, and clearly better than the second (or a mate as good).
 *
 *   node scripts/check-lessons.mjs
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { Chess } from 'chess.js';

const require = createRequire(import.meta.url);
const listeners = [];
const sf = require('stockfish')('lite-single', (line) => listeners.forEach((l) => l(line)));

function search(fen) {
    return new Promise((resolve) => {
        const lines = [];
        const l = (line) => {
            const m = line.match(/multipv (\d+) score (cp|mate) (-?\d+).*? pv (\S+)/);
            if (m) lines[Number(m[1]) - 1] = { move: m[4], cp: m[2] === 'cp' ? Number(m[3]) : null, mate: m[2] === 'mate' ? Number(m[3]) : null };
            if (line.startsWith('bestmove')) { listeners.splice(listeners.indexOf(l), 1); resolve(lines); }
        };
        listeners.push(l);
        sf.processCommand('setoption name MultiPV value 2');
        sf.processCommand(`position fen ${fen}`);
        sf.processCommand('go depth 18');
    });
}
const score = (l) => (l.mate !== null ? Math.sign(l.mate) * (100000 - Math.abs(l.mate)) : l.cp);

const lessons = parse(readFileSync(new URL('../content/lessons.yaml', import.meta.url), 'utf8'));
let problems = 0;
for (const lesson of lessons) {
    for (const step of lesson.steps.filter((s) => s.type === 'move')) {
        const chess = new Chess(step.fen);
        for (const [i, uci] of step.solution.entries()) {
            if (i % 2 === 0) {
                const [best, second] = await search(chess.fen());
                const mates = best.mate !== null && best.mate > 0;
                const ok = best.move === uci || (mates && (() => { const c = new Chess(chess.fen()); c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); return c.isCheckmate(); })());
                const unique = !second || score(best) - score(second) >= 150 || (mates && second.mate !== null && second.mate > best.mate);
                const verdict = ok && unique ? 'ok' : !ok ? `Stockfish préfère ${best.move}` : `pas unique (${second.move} presque aussi bon)`;
                if (verdict !== 'ok') problems++;
                console.log(`${verdict === 'ok' ? '✓' : '✗'} ${lesson.slug} « ${step.title} » ${uci} : ${verdict} (${best.mate !== null ? '#' + best.mate : best.cp})`);
            }
            chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        }
    }
}
console.log(problems === 0 ? 'Toutes les solutions sont confirmées.' : `${problems} solution(s) à revoir.`);
process.exit(problems === 0 ? 0 : 1);
