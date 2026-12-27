import type { Color, Square } from '../domain/types.ts';
import { centreOf } from './squares.ts';

/**
 * The outline of an arrow on a board of 800 units (a square is 100): it starts at the edge of the piece that moves and
 * stops before the one it reaches, so that both stay readable; a knight's jump bends at a right angle, the long leg first.
 */
export type Point = readonly [number, number];

export const SQUARE = 100;
/** From the centre of a square to the edge of the piece that stands on it. */
const PIECE = 37;
/** On an empty square, the tip goes nearly to the centre. */
const FREE = 8;
/** What is left to see at the least: between two pieces side by side, the arrow bites a little into both. */
const SHORTEST = 50;
/** The head takes this much of a short arrow at most. */
const HEAD_SHARE = 0.62;

export interface ArrowSize {
    shaft: number;
    headLength: number;
    headWidth: number;
}

export interface ArrowOutline {
    /** The shaft, from the edge of the piece to the base of the head. */
    shaft: Point[];
    head: [Point, Point, Point];
    /** The length of the shaft, for the stroke that draws itself. */
    length: number;
}

const along = (from: Point, to: Point, by: number): Point => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    return [from[0] + ((to[0] - from[0]) / length) * by, from[1] + ((to[1] - from[1]) / length) * by];
};
const distance = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function centre(square: Square, orientation: Color): Point {
    const { x, y } = centreOf(square, orientation, SQUARE);
    return [x, y];
}

/** Where a knight's jump turns, the long leg first; nothing for the other moves. */
function bend(from: Square, to: Square, orientation: Color): Point[] {
    const a = centre(from, orientation);
    const b = centre(to, orientation);
    const files = Math.abs(from.charCodeAt(0) - to.charCodeAt(0));
    const ranks = Math.abs(Number(from[1]) - Number(to[1]));
    return files * ranks === 2 ? [ranks === 2 ? [a[0], b[1]] : [b[0], a[1]]] : [];
}

/** @param busy whether a piece stands on the arrival square, or another arrow ends there */
export function arrowOutline(from: Square, to: Square, orientation: Color, busy: boolean, size: ArrowSize): ArrowOutline {
    const a = centre(from, orientation);
    const b = centre(to, orientation);
    const corner = bend(from, to, orientation);
    const jump = corner.length > 0;
    const before = corner[0] ?? a;
    const after = corner[0] ?? b;

    // How much of it hides at each end: less when the two pieces touch.
    let leave = PIECE;
    let stop = busy ? PIECE : FREE;
    const straight = distance(a, b);
    if (!jump && straight - leave - stop < SHORTEST) {
        const share = Math.max(0, straight - SHORTEST) / (leave + stop);
        leave *= share;
        stop *= share;
    }
    const start = along(a, after, leave);
    const tip = along(b, before, stop);
    const last = distance(corner[0] ?? start, tip);
    const headLength = Math.min(size.headLength, last * HEAD_SHARE);
    const half = (size.headWidth / 2) * Math.max(0.8, headLength / size.headLength);
    const base = along(tip, before, headLength);
    const [ux, uy] = [(tip[0] - base[0]) / headLength, (tip[1] - base[1]) / headLength];
    // The shaft goes a little into the head: no seam between them.
    const shaft: Point[] = [start, ...corner, along(tip, before, headLength - 4)];
    return {
        shaft,
        head: [tip, [base[0] - uy * half, base[1] + ux * half], [base[0] + uy * half, base[1] - ux * half]],
        length: shaft.slice(1).reduce((sum, p, i) => sum + distance(shaft[i]!, p), 0),
    };
}

export interface Corner {
    left: boolean;
    low: boolean;
}

/** Where a badge goes on its square, by preference; the distance from the middle of the square to its own. */
const CORNERS: readonly Corner[] = [{ left: false, low: false }, { left: true, low: false }, { left: false, low: true }, { left: true, low: true }];
const TO_CORNER = 39;
/** Nearer than this, a badge hides a stroke. */
const CLEAR = 36;

/** The corner of a square where a badge hides none of the strokes: the top right one, else the next that is free. */
export function freeCorner(square: Square, strokes: readonly { from: Square; to: Square }[], orientation: Color): Corner {
    const [x, y] = centre(square, orientation);
    const paths = strokes.map(({ from, to }) => [centre(from, orientation), ...bend(from, to, orientation), centre(to, orientation)]);
    const free = ({ left, low }: Corner): boolean => {
        const middle: Point = [x + (left ? -TO_CORNER : TO_CORNER), y + (low ? TO_CORNER : -TO_CORNER)];
        return paths.every((path) => path.slice(1).every((end, i) => apart(middle, path[i]!, end) >= CLEAR));
    };
    return CORNERS.find(free) ?? CORNERS[0]!;
}

/** From a point to a segment. */
function apart(point: Point, a: Point, b: Point): number {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const share = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return distance(point, [a[0] + share * dx, a[1] + share * dy]);
}
