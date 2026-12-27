import { Chess } from 'chess.js';
import type { Line } from '../Michel.ts';
import type { Uci } from '../types.ts';
import type { Side } from '../board/Position.ts';
import { castOf } from './Cast.ts';
import { type LineNode, playNodes, TacticalLine } from './Line.ts';
import { MEANING, gameIdea, mainIdea } from './PuzzleCoach.ts';
import type { InsightShape, InsightTone } from './Shapes.ts';
import { Sketch } from './Sketch.ts';
import { tacticToPlay, tinted } from './Staging.ts';
import type { Theme } from './Tagger.ts';
import { type Toll, tollBetween } from './Toll.ts';
import { lossText, move, THEME_NAMES, toneTag, winText } from './Voice.ts';

/**
 * Why a move is not the one: the answer it allows, told with what it costs. The engine gives the answer (its line from
 * the position after the move), the rest is read from the moves. The right move is never said here.
 */
export interface Explanation extends Line {
    shapes: InsightShape[];
    /** The idea named in it, if any. */
    theme: Theme | null;
}

/** The engine's line and its evaluation, from the point of view of the side that plays first in it. */
export interface Answer {
    pv: readonly Uci[];
    cp: number | null;
    mate: number | null;
}

/** So many moves of the line are read: past them, it is no longer what the player can see. */
const READ = 6;
/** From so many centipawns, a position is clearly better. */
const BETTER = 150;

const LOST: Record<string, string> = { q: 'ta dame', r: 'ta tour', b: 'ton fou', n: 'ton cavalier', p: 'ton pion' };
const small = (name: string) => name.charAt(0).toLowerCase() + name.slice(1);
/** The moves drawn, in the colour of their arrow. */
const inTheirColour = (text: string, shapes: InsightShape[]) => tinted({ on: 'before', phrases: [text], shapes }).phrases[0]!;

/** A move on its board, with the piece it takes or the king it reaches. */
function drawn({ move: { before, lan, to, captured }, after }: LineNode, tone: InsightTone, mark: InsightTone): InsightShape[] {
    const sketch = new Sketch(before);
    sketch.arrow(lan, tone);
    if (captured) sketch.ring(to, mark);
    const king = after.king(after.turn);
    if (king) for (const from of after.checkers()) sketch.line(from, king, mark);
    if (king && after.isCheck()) sketch.ring(king, mark);
    return sketch.done();
}

/** @param fen the position before the move */
export function explainWrong(fen: string, wrong: Uci, answer: Answer): Explanation {
    const [played, ...line] = playNodes(fen, [wrong, ...answer.pv.slice(0, READ)]);
    if (!played) return { text: 'Hmm, ce n’est pas le bon coup.', mood: 'oops', tone: 'bad', shapes: [], theme: null };
    const mine = move(played.move.san);
    const said = (text: string, shapes: InsightShape[] = [], theme: Theme | null = null): Explanation => ({ text: inTheirColour(text, shapes), mood: 'oops', tone: 'bad', shapes, theme });

    const after = new Chess(played.move.after);
    if (after.isStalemate()) return said(`${mine}, et ton adversaire n’a plus aucun coup : c’est pat, partie nulle !`);
    if (after.isDraw()) return said(`${mine}, et la partie est nulle. Tu peux espérer bien mieux.`);
    const reply = line[0];
    if (!reply) return said(`${mine} n’est pas le coup le plus fort.`);

    const shapes = drawn(reply, 'threat', 'threat');
    const his = move(reply.move.san);
    if (reply.mate) return said(`Aïe ! Sur ${mine}, il répond ${his} et te mate.`, shapes);
    if (answer.mate !== null && answer.mate > 0) return said(`Sur ${mine}, il répond ${his}, et le mat ne peut plus être évité.`, shapes);

    const read = [wrong, ...line.map((node) => node.move.lan)];
    const told = TacticalLine.play(fen, read)?.endingOnPov() ?? null;
    const gain = told?.gain() ?? 0;
    if (gain >= 1) {
        // His very answer takes something: that is what the player did not see.
        if (reply.move.captured) {
            const piece = LOST[reply.move.captured] ?? 'une pièce';
            const free = after.attackers(reply.move.to, reply.move.color === 'w' ? 'b' : 'w').length === 0;
            const why = free && reply.move.captured !== 'p' ? ` : ${piece} n’était pas protégé${/^ta /.test(piece) ? 'e' : ''}` : ` et te prend ${piece}`;
            return said(`Sur ${mine}, il répond ${his}${why}.`, shapes);
        }
        const theme = mainIdea(fen, read);
        const named = theme ? ` C’est l’idée de ${article(theme)}.` : '';
        const side = played.mover;
        const cost = lossText(tollBetween(...told!.span(), side), gain, side, { viewer: side === 'w' ? 'white' : 'black', level: 'debutant' });
        return said(`Sur ${mine}, il répond ${his}, et tu perds ${cost}.${named}`, shapes, theme);
    }

    // The player's own evaluation after the move.
    const mate = answer.mate === null ? null : -answer.mate;
    const cp = answer.cp === null ? 0 : -answer.cp;
    if (mate !== null && mate > 0) return { ...said(`${mine} gagne aussi, mais plus lentement. Il y a bien plus direct !`), mood: 'think', tone: 'sun' };
    if (cp >= BETTER) return { ...said(`${mine} te laisse un bel avantage, mais il y a mieux. Ne lâche pas ton adversaire !`), mood: 'think', tone: 'sun' };
    if (cp <= -BETTER) return said(`Sur ${mine}, il répond ${his}, et c’est lui qui prend l’avantage.`, shapes);
    return said(`Sur ${mine}, il répond ${his}, et ton occasion est passée.`, shapes);
}

/**
 * Why the right move is the right one: its idea, and what it wins. `before` is the opponent's last move, when it is
 * known: some ideas are only seen with it.
 */
export function explainBest(fen: string, line: readonly Uci[], before: { fen: string; uci: Uci } | null = null): Explanation {
    const nodes = playNodes(fen, line.slice(0, READ + 1));
    const best = nodes[0];
    if (!best) return { text: '', mood: 'think', shapes: [], theme: null };
    const moves = nodes.map((node) => node.move.lan);
    const whole = before ? TacticalLine.play(before.fen, [before.uci, ...moves]) : null;
    const theme = before && !best.mate ? gameIdea(before.fen, [before.uci, ...moves]) : null;
    const cast = theme && whole ? castOf(whole, theme) : null;
    const shapes = cast ? tacticToPlay(fen, moves, best.mover, theme!, cast) : drawn(best, 'best', 'idea');
    const it = move(best.move.san);
    const next = (count: number) => (count > 0 && nodes.length > count ? ` La suite : ${nodes.slice(1, count + 1).map((node) => move(node.move.san)).join(', ')}.` : '');
    // An idea that comes later in the line: the moves up to it are drawn, and named.
    const steps = next(shapes.filter((shape) => shape.kind === 'arrow').length - 1);
    const meaning = theme ? MEANING[theme] : undefined;
    const idea = theme ? ` L’idée : ${toneTag('idea', small(THEME_NAMES[theme]))}${meaning ? `, ${meaning}` : ''}.` : '';
    const said = (text: string): Explanation => ({ text: inTheirColour(text, shapes), mood: 'happy', tone: 'good', shapes, theme });

    if (best.mate) return said(`${it}, et c’est mat !`);
    if (nodes.some((node) => node.mate)) return said(`${it} mène au mat.${steps}${idea}`);
    const { gain, toll } = won(nodes, whole?.endingOnPov() ?? null, best.mover);
    if (gain >= 1) return said(`${it} gagne ${winText(toll, gain)}.${steps}${idea}`);
    return said(`${it} était le plus solide : il garde ta position sans rien laisser.${idea ? `${steps}${idea}` : next(2)}`);
}

/** What a line wins for a side, the last exchange settled: from the opponent's last move when it is known. */
function won(nodes: readonly LineNode[], whole: TacticalLine | null, side: Side): { gain: number; toll: Toll | null } {
    const last = nodes.at(-1)!.after;
    const before = nodes.at(-2)?.after ?? last;
    const [from, to] = whole?.span() ?? [nodes[0]!.before, before.materialDiff(side) < last.materialDiff(side) ? before : last];
    return { gain: to.materialDiff(side) - from.materialDiff(side), toll: tollBetween(from, to, side) };
}

/** « la fourchette », « le clouage », « l’enfilade »: a theme with its article. */
function article(theme: Theme): string {
    const name = small(THEME_NAMES[theme]);
    if (/^[aeiouéèêh]/.test(name)) return `l’${name}`;
    return `${FEMININE.has(theme) ? 'la' : 'le'} ${name}`;
}

const FEMININE = new Set<Theme>(['fork', 'discoveredAttack', 'deflection', 'attraction', 'trappedPiece', 'promotion', 'underPromotion', 'clearance', 'hangingPiece', 'defensiveMove', 'interference']);
