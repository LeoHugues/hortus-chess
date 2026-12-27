import { Chess, type Move, type Square } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { comment } from '../../assets/chess/domain/coach/Commentary.ts';
import { type Context, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { type InsightArrow, MAX_ARROWS } from '../../assets/chess/domain/coach/Shapes.ts';
import { frenchMove, THEME_NAMES } from '../../assets/chess/domain/coach/Voice.ts';
import { moveScenes, type MoveScene } from '../../assets/chess/domain/Michel.ts';
import goodMoves from './fixtures/good-moves.json';
import moments from './fixtures/moments.json';

/**
 * Michel's drawings, judged on the board apart from the code that makes them (domain/coach/Staging.ts), on the moments of
 * the reference and for both players: an arrow starts from a piece that is there and can be played, in its order; the words
 * name what it shows; a tactic named is a tactic shown; a serious mistake always has its drawing.
 */
const reference = { ...moments, ...goodMoves } as unknown as Record<string, Context>;
const NAMED = new RegExp(`(?:${Object.values(THEME_NAMES).join('|')})</[a-z]+> (?::|en vue)`);
const SERIOUS = ['mistake', 'miss', 'blunder'];

const play = (fen: string, uci: string): Move => new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** A move of the board, the turn passed when it is the other side's (what it would play if it could go on). */
function playable(fen: string, { from, to, san }: InsightArrow): Move | null {
    const [placement, turn, castling] = fen.split(' ');
    for (const position of [fen, `${placement} ${turn === 'w' ? 'b' : 'w'} ${castling} - 0 1`]) {
        try {
            const move = new Chess(position).moves({ verbose: true }).find((m) => m.from === from && m.to === to && frenchMove(m.san) === san);
            if (move) return move;
        } catch {
            // A king left in check: the turn cannot be passed.
        }
    }
    return null;
}

/** What is wrong with a scene on its board; nothing when it is right. */
function faults({ text, shapes }: MoveScene, fen: string): string[] {
    const found: string[] = [];
    const board = new Chess(fen);
    const arrows = shapes.filter((shape) => shape.kind === 'arrow');
    const reached = new Set<string>();
    const there = (square: string) => !!board.get(square as Square) || reached.has(square);
    let now = fen;
    arrows.forEach((arrow, i) => {
        const name = `${arrow.san} (${arrow.from}-${arrow.to})`;
        if (!there(arrow.from)) found.push(`${name} part d’une case vide`);
        const move = playable(now, arrow);
        if (move) now = move.after;
        else found.push(`${name} ne se joue pas`);
        reached.add(arrow.to);
        // Castling, the rook has its square too.
        if (move && /[kq]/.test(move.flags)) reached.add(`${move.flags.includes('q') ? 'd' : 'f'}${arrow.to[1]}`);
        if (arrow.order !== (arrows.length > 1 ? i + 1 : undefined)) found.push(`${name} n’a pas son numéro`);
        if (arrow.tone !== 'reply' && !text.includes(`<strong class="tone-${arrow.tone}">${arrow.san}</strong>`)) found.push(`${name} n’est pas dans la phrase`);
    });
    if (arrows.length > MAX_ARROWS) found.push(`${arrows.length} flèches`);
    const tones = shapes.map((shape) => shape.tone);
    if (arrows.filter((arrow) => arrow.tone === 'best').length > 1) found.push('deux coups à jouer');
    if (tones.includes('best') && tones.includes('threat')) found.push('la menace et le coup à jouer ensemble');
    for (const shape of shapes) {
        if (shape.kind === 'line' && !there(shape.from)) found.push(`un trait part de ${shape.from}, vide`);
        // A square of its own (a knight bears on e5), when the sentence names it.
        if (shape.kind === 'ring' && !there(shape.square) && !text.includes(shape.square)) found.push(`un cercle autour de ${shape.square}, vide`);
        // Round the piece aimed at, not round the one that goes for it.
        if (shape.kind === 'ring' && arrows.some((arrow, i) => arrow.from === shape.square && arrow.tone !== 'reply' && !arrows.slice(i).some((later) => later.to === shape.square))) found.push(`un cercle autour de ${shape.square}, que la pièce quitte`);
    }
    // The word in colour and the drawing say the same: a danger, or an idea.
    const words = [...text.matchAll(/<b class="tone-(idea|threat)">/g)].map(([, tone]) => tone);
    const drawn = shapes.filter((shape) => shape.kind !== 'arrow').map((shape) => shape.tone);
    if (words.length && drawn.length && !drawn.some((tone) => words.includes(tone))) found.push(`les mots en ${words.join(' et ')}, le dessin en ${drawn[0]}`);
    const [, target] = text.replace(/<[^>]+>/g, '').match(/de prendre (?:ta|ton|sa|son) [a-z]+(?: ([a-h][1-8]))?/) ?? [];
    if (target && !shapes.some((shape) => shape.kind === 'ring' && shape.square === target)) found.push(`la pièce à prendre en ${target} n’est pas cerclée`);
    if (NAMED.test(text) && !shapes.length) found.push('une tactique nommée, et rien de dessiné');
    return found;
}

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
