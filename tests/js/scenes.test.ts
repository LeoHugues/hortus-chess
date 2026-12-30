import { Chess, type Move } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { comment } from '../../assets/chess/domain/coach/Commentary.ts';
import { type Context, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { frenchMove } from '../../assets/chess/domain/coach/Voice.ts';
import { moveScenes } from '../../assets/chess/domain/Michel.ts';
import { faults } from './drawings.ts';
import goodMoves from './fixtures/good-moves.json';
import moments from './fixtures/moments.json';

/**
 * What Michel draws of a move (drawings.ts judges it), on the moments of the reference and for both players; a serious
 * mistake always has its drawing.
 */
const reference = { ...moments, ...goodMoves } as unknown as Record<string, Context>;
const SERIOUS = ['mistake', 'miss', 'blunder'];

const play = (fen: string, uci: string): Move => new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

describe('what Michel draws', () => {
    it.each(Object.keys(reference))('%s', (id) => {
        const context = reference[id]!;
        const { ply } = context;
        const ideas = reason(context);
        const best = ply.evidence?.best?.moves[0];
        const boards = { before: ply.fen, after: play(ply.fen, ply.uci).after };
        for (const viewer of ['white', 'black'] as const) {
            const mine = (viewer === 'white') === (ply.fen.split(' ')[1] === 'w');
            const { scenes } = comment(context, { viewer, level: 'debutant' }, ideas);
            const better = best ? { uci: best, san: frenchMove(play(ply.fen, best).san) } : null;
            const shown = moveScenes(ply.class!, frenchMove(play(ply.fen, ply.uci).san), better, mine, ply.fen, scenes, () => 0);
            for (const scene of shown) expect(faults(scene, boards[scene.on]), `${viewer}, ${scene.on} : ${scene.text}`).toEqual([]);
            if (!SERIOUS.includes(ply.class!)) continue;
            expect(shown.some((scene) => scene.shapes.length), `${viewer} : rien de dessiné`).toBe(true);
            // One's own mistake: the move to play, in green.
            if (mine && best !== ply.uci) expect(shown.some((scene) => scene.shapes.some((shape) => shape.kind === 'arrow' && shape.tone === 'best')), 'pas de coup à jouer').toBe(true);
        }
    });
});
