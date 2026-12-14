import type { Square } from '../types.ts';

/**
 * What Michel draws on the board (ui/BoardArrows.ts). The colours are a code, the same on every board
 * of the app:
 *   - best (green): the move that should have been played;
 *   - idea (blue): what the move played does (aims, protects, opens);
 *   - threat (red): what is attacked or in danger, and the check;
 *   - reply (orange): the answer that punishes a mistake.
 */
export type InsightTone = 'best' | 'idea' | 'threat' | 'reply';

export interface InsightArrow {
    kind: 'arrow';
    from: Square;
    to: Square;
    tone: InsightTone;
    /** A move not played (an idea, a threat to come): drawn dashed. */
    dashed?: boolean;
}

export interface InsightSquare {
    kind: 'square';
    square: Square;
    tone: InsightTone;
}

export type InsightShape = InsightArrow | InsightSquare;

/** How many arrows a board carries at most: beyond, nobody reads them. */
export const MAX_ARROWS = 3;

/** The shapes of several ideas, three arrows at most, never the same twice. */
export function collectShapes(groups: InsightShape[][]): InsightShape[] {
    const shapes: InsightShape[] = [];
    let arrows = 0;
    const seen = new Set<string>();
    for (const group of groups) {
        const own = group.filter((s) => s.kind === 'arrow').length;
        if (own && arrows + own > MAX_ARROWS) continue;
        for (const shape of group) {
            const key = shape.kind === 'arrow' ? `${shape.from}${shape.to}` : `sq${shape.square}`;
            if (seen.has(key)) continue;
            seen.add(key);
            shapes.push(shape);
            if (shape.kind === 'arrow') arrows++;
        }
    }
    return shapes;
}
