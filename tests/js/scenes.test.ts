import { Chess, type Move } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { comment } from '../../assets/chess/domain/coach/Commentary.ts';
import { type Context, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { frenchMove } from '../../assets/chess/domain/coach/Voice.ts';
import { commentMove } from '../../assets/chess/domain/Michel.ts';
import { moveScenes } from '../../assets/chess/domain/Speech.ts';
import { faults } from './drawings.ts';
import goodMoves from './fixtures/good-moves.json';
import moments from './fixtures/moments.json';

/**
 * What Michel draws of a move as one comes to it (drawings.ts judges it), on the moments of the reference and for both
 * players. A serious mistake always has its drawing; what to play instead is not given away (« Que jouer ? » does).
 */
const reference = { ...moments, ...goodMoves } as unknown as Record<string, Context>;
const SERIOUS = ['mistake', 'miss', 'blunder'];

const play = (fen: string, uci: string): Move => new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

describe('what Michel draws', () => {
    it.each(Object.keys(reference))('%s', (id) => {
        const context = reference[id]!;
        const { ply } = context;
        const ideas = reason(context);
        const move = play(ply.fen, ply.uci);
        const best = ply.evidence?.best?.moves[0];
        const subtle = ideas.find((idea) => idea.kind === 'mistake')?.mistake?.cause === 'subtle';
        for (const viewer of ['white', 'black'] as const) {
            const { scenes } = comment(context, { viewer, level: 'debutant' }, ideas);
            const shown = moveScenes(commentMove(ply.class!, frenchMove(move.san), viewer[0] === move.color, () => 0), scenes);
            for (const scene of shown) expect(faults(scene, move.after), `${viewer} : ${scene.text}`).toEqual([]);
            if (!SERIOUS.includes(ply.class!)) continue;
            // One he cannot explain, he says so: there is nothing to draw.
            if (!subtle) expect(shown.some((scene) => scene.shapes.length), `${viewer} : rien de dessiné`).toBe(true);
            if (!best || best === ply.uci) continue;
            const better = frenchMove(play(ply.fen, best).san);
            expect(shown.flatMap(({ text }) => [...text.matchAll(/<strong[^>]*>([^<]*)<\/strong>/g)].map(([, san]) => san)), `${viewer} : la réponse est donnée`).not.toContain(better);
        }
    });
});
