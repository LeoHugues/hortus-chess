import { Chess, type Move, type Square } from 'chess.js';
import { type InsightArrow, type InsightShape, MAX_ARROWS } from '../../assets/chess/domain/coach/Shapes.ts';
import { frenchMove, THEME_NAMES } from '../../assets/chess/domain/coach/Voice.ts';
import { legal } from './facts.ts';

/**
 * Michel's drawings judged on their board, apart from the code that makes them (domain/coach/Staging.ts): an arrow starts
 * from a piece that is there and can be played, in its order; the words name what it shows, in its colour; a tactic named
 * is a tactic shown. For the review, the lines he plays out, the puzzles and one's own mistakes.
 */
const NAMED = new RegExp(`(?:${Object.values(THEME_NAMES).join('|')})</[a-z]+> (?::|en vue)`);

/** A move of the board, the turn passed when it is the other side's (what it would play if it could go on). */
function playable(fen: string, { from, to, san }: InsightArrow): Move | null {
    const [placement, turn, castling] = fen.split(' ');
    for (const position of [fen, `${placement} ${turn === 'w' ? 'b' : 'w'} ${castling} - 0 1`]) {
        try {
            const move = legal(position).find((m) => m.from === from && m.to === to && frenchMove(m.san) === san);
            if (move) return move;
        } catch {
            // A king left in check: the turn cannot be passed.
        }
    }
    return null;
}

/**
 * What is wrong with a scene on its board; nothing when it is right.
 *
 * @param told an arrow may be told without the name of its move: « son pion e5 attaque ton fou f4 »
 */
export function faults({ text, shapes }: { text: string; shapes: readonly InsightShape[] }, fen: string, told: (arrow: InsightArrow) => boolean = () => false): string[] {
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
        if (arrow.tone !== 'reply' && !text.includes(`<strong class="tone-${arrow.tone}">${arrow.san}</strong>`) && !told(arrow)) found.push(`${name} n’est pas dans la phrase`);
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
