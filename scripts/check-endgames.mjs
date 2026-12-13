#!/usr/bin/env node
/**
 * Checks every endgame (content/endgames.yaml) against Lichess's tablebase: a win to find is won with
 * best play, a draw to hold is drawn, and the first move is a real choice: some move spoils the goal (a mate
 * is the exception, its difficulty comes later).
 *
 *   node scripts/check-endgames.mjs
 */
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const chapters = parse(readFileSync(new URL('../content/endgames.yaml', import.meta.url), 'utf8'));
const WIN = ['win', 'syzygy-win', 'maybe-win'];
const LOSS = ['loss', 'syzygy-loss', 'maybe-loss'];
const DRAW = ['draw', 'cursed-win', 'blessed-loss'];
let failures = 0;

for (const chapter of chapters) {
    for (const endgame of chapter.endgames) {
        const url = `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(endgame.fen)}`;
        const answer = await fetch(url, { headers: { 'User-Agent': 'hortus-chess check-endgames' } }).then((r) => r.json());
        const wanted = endgame.goal === 'draw' ? DRAW : WIN;
        const keeps = (m) => (endgame.goal === 'draw' ? !WIN.includes(m.category) : LOSS.includes(m.category));
        const good = answer.moves.filter(keeps).map((m) => m.san);
        const ok = wanted.includes(answer.category) && good.length > 0 && (endgame.goal === 'mate' || good.length < answer.moves.length);
        if (!ok) failures++;
        console.log(`${ok ? '✓' : '✗'} ${endgame.slug} : ${answer.category}${answer.dtm ? ` (dtm ${answer.dtm})` : ''}, ${good.length}/${answer.moves.length} coups gardent l’objectif : ${good.join(' ')}`);
        await new Promise((resolve) => setTimeout(resolve, 400));
    }
}
process.exit(failures ? 1 : 0);
