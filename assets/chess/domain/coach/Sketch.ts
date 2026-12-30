import { fileOf, type Piece, Position, rankOf, stepBetween } from '../board/Position.ts';
import type { Square, Uci } from '../types.ts';
import { nullMoveFen } from './Evidence.ts';
import { play } from './Scene.ts';
import { type InsightArrow, type InsightShape, type InsightTone, MAX_ARROWS, MAX_LINES, MAX_RINGS } from './Shapes.ts';
import { frenchMove } from './Voice.ts';

/** « bxa1=D » */
const PROMOTES: Readonly<Record<string, string>> = { D: 'q', T: 'r', F: 'b', C: 'n' };

/**
 * The drawings of one scene, checked on its board as they are added: what the board does not allow cannot be drawn.
 *
 *   - An arrow is a legal move, on the board shown or once the arrows before it are played; the turn may be passed (a
 *     threat is a move its side would play if it could go on).
 *   - A line starts from a piece, where it stands or where the last arrow puts it, and goes where that piece goes.
 *   - A ring is around a piece of the board shown; a key square is asked for by name.
 */
export class Sketch {
    private readonly board: Position;
    private readonly arrows: InsightArrow[] = [];
    private readonly others: InsightShape[] = [];
    /** The position once the arrows drawn so far are played. */
    private now: string;

    /** @param fen the board shown */
    constructor(readonly fen: string) {
        this.board = Position.fromFen(fen);
        this.now = fen;
    }

    /** A move, after those already drawn. Whether it is there. */
    arrow(uci: Uci | undefined, tone: InsightTone): boolean {
        if (!uci || this.arrows.length >= MAX_ARROWS) return false;
        const passed = nullMoveFen(this.now);
        const move = play(this.now, uci) ?? (passed ? play(passed, uci) : null);
        // From a piece on the board shown, or from where an arrow leaves one (not the rook a castling moves).
        if (!move || !(this.board.at(move.from) || this.arrows.some((arrow) => arrow.to === move.from))) return false;
        // Back over another arrow, neither could be read.
        if (this.arrows.some((arrow) => arrow.from === move.to && arrow.to === move.from)) return false;
        this.arrows.push({ kind: 'arrow', from: move.from, to: move.to, tone, san: frenchMove(move.san) });
        this.now = move.after;
        return true;
    }

    /** What a piece bears on, through the pieces in between. */
    line(from: Square, to: Square, tone: InsightTone): void {
        const piece = Position.fromFen(this.now).at(from);
        if (!piece || !reaches(piece, from, to) || this.count('line') >= MAX_LINES) return;
        this.add({ kind: 'line', from, to, tone });
    }

    /** The piece the sentence is about; not once an arrow has it leave, and another comes in its place. */
    ring(square: Square | undefined, tone: InsightTone): void {
        if (!square || !this.board.at(square)) return;
        const gone = this.arrows.findIndex((arrow) => arrow.from === square);
        if (gone < 0 || !this.arrows.slice(gone + 1).some((arrow) => arrow.to === square)) this.spot(square, tone);
    }

    /** A square that matters, empty or not. */
    spot(square: Square, tone: InsightTone): void {
        if (this.count('ring') < MAX_RINGS) this.add({ kind: 'ring', square, tone });
    }

    /** The drawing of another board, as far as it holds on this one. @param played the move that led here: it is on the board */
    again(shapes: readonly InsightShape[], played?: Uci): void {
        for (const shape of shapes) {
            if (shape.kind === 'ring') this.spot(shape.square, shape.tone);
            else if (shape.kind === 'line') this.line(shape.from, shape.to, shape.tone);
            else if (`${shape.from}${shape.to}` !== played?.slice(0, 4)) this.arrow(`${shape.from}${shape.to}${PROMOTES[shape.san?.split('=')[1]?.[0] ?? ''] ?? ''}`, shape.tone);
        }
    }

    /** The moves are numbered as soon as there are two of them. */
    done(): InsightShape[] {
        const numbered = this.arrows.length > 1 ? this.arrows.map((arrow, i) => ({ ...arrow, order: i + 1 })) : this.arrows;
        return [...numbered, ...this.others];
    }

    private count(kind: InsightShape['kind']): number {
        return this.others.filter((shape) => shape.kind === kind).length;
    }

    private add(shape: InsightShape): void {
        const same = (other: InsightShape) =>
            shape.kind === 'ring' ? other.kind === 'ring' && other.square === shape.square : other.kind === shape.kind && 'from' in other && other.from === shape.from && other.to === shape.to;
        if (!this.others.some(same)) this.others.push(shape);
    }
}

/** What a lesson shows on its board (content/lessons.yaml): what its pieces bear on, the ones to look at, else what those lines reach. */
export function lessonDrawing(fen: string, lines: readonly string[] = [], squares: readonly Square[] = []): InsightShape[] {
    const sketch = new Sketch(fen);
    for (const line of lines) sketch.line(line.slice(0, 2), line.slice(2, 4), 'idea');
    if (squares.length) for (const square of squares) sketch.spot(square, 'idea');
    else for (const line of lines) sketch.ring(line.slice(2, 4), 'idea');
    return sketch.done();
}

/** Whether a piece goes from a square to another on an empty board (a pawn: what it attacks, and its file up to the last rank). */
function reaches(piece: Piece, from: Square, to: Square): boolean {
    const files = Math.abs(fileOf(to) - fileOf(from));
    const ranks = rankOf(to) - rankOf(from);
    const step = stepBetween(from, to);
    const diagonal = !!step && step[0] !== 0 && step[1] !== 0;
    switch (piece.role) {
        case 'n': return files * Math.abs(ranks) === 2;
        case 'k': return !!step && Math.max(files, Math.abs(ranks)) === 1;
        case 'p': {
            const ahead = piece.side === 'w' ? ranks : -ranks;
            return files === 0 ? ahead > 0 : files === 1 && ahead === 1;
        }
        case 'b': return diagonal;
        case 'r': return !!step && !diagonal;
        default: return !!step;
    }
}
