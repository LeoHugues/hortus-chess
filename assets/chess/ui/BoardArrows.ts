import type { InsightShape, InsightTone } from '../domain/Insight.ts';
import type { Color, Square } from '../domain/types.ts';

/**
 * The coach's drawings over a board (domain/Insight.ts): thick translucent arrows with a soft shadow,
 * readable on every board theme, bent at a right angle for a knight's jump, dashed for a move not played;
 * and squares painted in the colour of what happens to them: the square itself takes the colour, under the
 * piece (Chessground's custom highlights, given to `paint`), never a frame over it. They draw themselves in,
 * one after the other, once the piece lands.
 *
 * Green: the best move. Blue: what the move does. Red: what is attacked. Orange: the punishing answer.
 */
const SVG = 'http://www.w3.org/2000/svg';
const SIZE = 100; // a square, in the layer's units (the board is 800)
const SHAFT = 14;
const HEAD_LENGTH = 32;
const HEAD_WIDTH = 38;
/** Where the tip stops, before the target square's centre. */
const TIP_INSET = 12;

export const TONE_COLORS: Record<InsightTone, string> = {
    best: '#36A257',
    idea: '#3F8FE0',
    threat: '#E0433A',
    reply: '#F08A2A',
};

/** The squares to paint and their classes (`insight-square tone-…`), for the board under the pieces. */
export type SquarePainter = (marks: Map<Square, string>) => void;

type Point = [number, number];

export class BoardArrows {
    private readonly svg: SVGSVGElement;

    constructor(host: HTMLElement, private readonly paint: SquarePainter = () => {}) {
        this.svg = document.createElementNS(SVG, 'svg');
        this.svg.setAttribute('class', 'insight-layer');
        this.svg.setAttribute('viewBox', '0 0 800 800');
        this.svg.setAttribute('aria-hidden', 'true');
        host.append(this.svg);
    }

    clear(): void {
        this.svg.replaceChildren();
        this.paint(new Map());
    }

    /**
     * @param delay ms before the first drawing (the piece lands first)
     */
    draw(shapes: InsightShape[], orientation: Color, options: { animate?: boolean; delay?: number } = {}): void {
        this.svg.replaceChildren();
        const animate = options.animate ?? true;
        let index = 0;
        const marks = new Map<Square, string>();
        for (const shape of shapes) {
            if (shape.kind === 'square') marks.set(shape.square, `insight-square tone-${shape.tone}${animate ? '' : ' is-still'}`);
        }
        this.paint(marks);
        if (marks.size) index++;
        const arrows = shapes.filter((s) => s.kind === 'arrow');
        for (const shape of arrows) {
            if (shape.kind !== 'arrow') continue;
            const group = arrow(shape.from, shape.to, orientation, TONE_COLORS[shape.tone], shape.dashed ?? false);
            group.classList.add(`tone-${shape.tone}`);
            this.stagger(group, animate, options.delay ?? 0, index++);
            this.svg.append(group);
        }
    }

    private stagger(node: SVGElement, animate: boolean, delay: number, index: number): void {
        if (!animate) {
            node.classList.add('is-still');
            return;
        }
        node.style.setProperty('--d', `${delay + index * 110}ms`);
    }
}

function el(name: string, attrs: Record<string, string | number>): SVGElement {
    const node = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    return node;
}

function centre(square: Square, orientation: Color): Point {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]) - 1;
    return orientation === 'white' ? [file * SIZE + SIZE / 2, (7 - rank) * SIZE + SIZE / 2] : [(7 - file) * SIZE + SIZE / 2, rank * SIZE + SIZE / 2];
}

/** An arrow: a knight's jump bends at a right angle (the long leg first), the others go straight. */
function arrow(from: Square, to: Square, orientation: Color, color: string, dashed: boolean): SVGGElement {
    const a = centre(from, orientation);
    const b = centre(to, orientation);
    const df = Math.abs(from.charCodeAt(0) - to.charCodeAt(0));
    const dr = Math.abs(Number(from[1]) - Number(to[1]));
    const knight = (df === 1 && dr === 2) || (df === 2 && dr === 1);
    const points: Point[] = [a];
    if (knight) points.push(dr === 2 ? [a[0], b[1]] : [b[0], a[1]]);
    points.push(b);
    // The last leg gives the head its direction; the tip stops short of the centre.
    const last = points[points.length - 2]!;
    const length = Math.hypot(b[0] - last[0], b[1] - last[1]) || 1;
    const ux = (b[0] - last[0]) / length;
    const uy = (b[1] - last[1]) / length;
    const tip: Point = [b[0] - ux * TIP_INSET, b[1] - uy * TIP_INSET];
    const base: Point = [tip[0] - ux * HEAD_LENGTH, tip[1] - uy * HEAD_LENGTH];
    const shaftEnd: Point = [tip[0] - ux * (HEAD_LENGTH - 4), tip[1] - uy * (HEAD_LENGTH - 4)];
    const path = [...points.slice(0, -1), shaftEnd].map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    const nx = -uy;
    const ny = ux;
    const head = [tip, [base[0] + nx * HEAD_WIDTH / 2, base[1] + ny * HEAD_WIDTH / 2], [base[0] - nx * HEAD_WIDTH / 2, base[1] - ny * HEAD_WIDTH / 2]]
        .map((p) => `${p[0]!.toFixed(1)},${p[1]!.toFixed(1)}`).join(' ');
    const total = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]), 0);

    const group = document.createElementNS(SVG, 'g') as SVGGElement;
    group.setAttribute('class', `insight-arrow${dashed ? ' is-dashed' : ''}${knight ? ' is-knight' : ''}`);
    group.style.setProperty('--c', color);
    group.style.setProperty('--len', String(Math.round(total)));
    group.append(
        el('path', { d: path, class: 'insight-shaft', 'stroke-width': SHAFT }),
        el('polygon', { points: head, class: 'insight-head' }),
    );
    return group;
}
