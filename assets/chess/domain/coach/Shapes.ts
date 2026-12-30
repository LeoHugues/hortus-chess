import type { Square } from '../types.ts';

/**
 * What is drawn on a board (ui/BoardArrows.ts), by Michel or by the page: a small language, the same on every board of the
 * app, one meaning for each sign.
 *
 * The form says what it is:
 *   - an arrow, a move; numbered in the order they are played as soon as there are two of them;
 *   - a line, what a piece bears on from where it stands: the piece it attacks, a pin, an open file;
 *   - a ring, the piece (or the square) the sentence is about.
 *
 * The colour says what it is worth to the one who reads:
 *   - best (green), the move to play: one at most;
 *   - threat (red), what the opponent takes or threatens;
 *   - idea (blue), what a move is good for;
 *   - reply (grey), the answer in the middle of a combination;
 *   - hint (orange), a move given with no word about it: the hint asked for, the engine's.
 *
 * The squares of the move just played keep the board's own tint: no drawing paints a square.
 */
export type InsightTone = 'best' | 'idea' | 'threat' | 'reply' | 'hint';

/** A move, from a piece that stands there (or gets there with the arrow before it). */
export interface InsightArrow {
    kind: 'arrow';
    from: Square;
    to: Square;
    tone: InsightTone;
    /** Its place in the combination, from 1; none for a move on its own. */
    order?: number;
    /** The move as Michel writes it (« Fxf6 »): the word in the bubble takes the colour of its arrow. */
    san?: string;
}

/** What a piece bears on, from its square to the last one it reaches. */
export interface InsightLine {
    kind: 'line';
    from: Square;
    to: Square;
    tone: InsightTone;
}

export interface InsightRing {
    kind: 'ring';
    square: Square;
    tone: InsightTone;
}

export type InsightShape = InsightArrow | InsightLine | InsightRing;

/** How many arrows a board carries at most: beyond, nobody reads them. */
export const MAX_ARROWS = 3;
/** The same for the pieces ringed, and the lines. */
export const MAX_RINGS = 3;
export const MAX_LINES = 2;
