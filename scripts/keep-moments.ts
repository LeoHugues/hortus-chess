/**
 * Keeps moments of reviewed games as test positions for Michel's reasons (tests/js/reasons.test.ts): the move, the two
 * moves before it (the scene, the threat it ignored) and the engine's lines. Only moves: no names, no players.
 *
 *   npx vite-node scripts/record-review.ts -- partie.pgn white > partie.json
 *   npx vite-node scripts/keep-moments.ts -- partie.json ma-partie 24 41
 *
 * The numbers are those of the half-moves, from 0. The coach's own reason then goes in tests/js/reasons.ts.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { moveLabel } from '../assets/chess/domain/coach/Story.ts';
import { phaseAt, phaseStarts } from '../assets/chess/domain/GameReport.ts';

const FIXTURE = 'tests/js/fixtures/moments.json';

const [path, game, ...numbers] = process.argv.slice(2).filter((a) => a !== '--');
if (!path || !game || !numbers.length) throw new Error('Usage: keep-moments.ts <review.json> <name> <half-move…>');

interface Ply { san: string; uci: string; fen: string; class: string; loss: number; evidence?: Record<string, unknown> }
const { plies } = JSON.parse(readFileSync(path, 'utf8')) as { plies: Ply[] };
const phases = phaseStarts([plies[0]!.fen, ...plies.map((p) => new Chess(p.fen).move(p.san).after)]);
const kept = existsSync(FIXTURE) ? (JSON.parse(readFileSync(FIXTURE, 'utf8')) as Record<string, unknown>) : {};
// A position set up on its own starts at move 1, whoever plays first.
const first = plies[0]!.fen.split(' ')[1] === 'b' ? 'black' : 'white';

for (const n of numbers.map(Number)) {
    const input = (i: number) => {
        const p = plies[i];
        return p ? { fen: p.fen, uci: p.uci, class: p.class, phase: phaseAt(i, phases), evidence: p.evidence } : null;
    };
    const earlier = input(n - 2);
    kept[`${game}/${moveLabel(n, plies[n]!.san, first)}`] = { ply: input(n), previous: input(n - 1), earlier: earlier ? { ...earlier, evidence: undefined } : null };
}
writeFileSync(FIXTURE, `{\n${Object.entries(kept).map(([id, moment]) => `${JSON.stringify(id)}: ${JSON.stringify(moment)}`).join(',\n')}\n}\n`);
