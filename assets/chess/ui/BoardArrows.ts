import type { Api } from 'chessground/api';
import type { InsightArrow, InsightLine, InsightRing, InsightShape, InsightTone } from '../domain/coach/Shapes.ts';
import type { Color } from '../domain/types.ts';
import { arrowOutline, type ArrowSize, centre, type Point } from './arrowGeometry.ts';

/**
 * The drawings on a board, the coach's and the page's (domain/coach/Shapes.ts says what each sign means). The moves are arrows over the pieces,
 * from the edge of the one that moves to just before the one it reaches; the rings and the lines go under the pieces, in
 * Chessground's own board, so that nothing is hidden. A pale edge keeps every sign readable on every board. They come once
 * the move is on the board: what it is about first, then the moves, one after the other in the order they are played.
 */
const SVG = 'http://www.w3.org/2000/svg';

export const TONE_COLORS: Record<InsightTone, string> = {
    best: '#2E9E50',
    idea: '#2F7FD6',
    threat: '#DD3B31',
    reply: '#6E655C',
    hint: '#F08A2A',
};

/** The move to see first is the thickest; the opponent's answer in a combination, the thinnest. */
const MAIN: ArrowSize = { shaft: 15, headLength: 34, headWidth: 40 };
const NEXT: ArrowSize = { shaft: 12, headLength: 30, headWidth: 35 };
const REPLY: ArrowSize = { shaft: 8, headLength: 24, headWidth: 27 };
const RING = 43;
const NUMBER = 15;

/** On a board of a thumb's size (the key moments), the same signs drawn bolder, without numbers. */
const BOLD = 1.7;

/** Between two signs; between two moves of a combination, the time to follow them (ms). */
const STEP = 110;
const MOVE_STEP = 380;

export class BoardArrows {
    private readonly over: SVGSVGElement;
    private readonly under: SVGSVGElement;

    /**
     * @param host a layer of the page over the board; null: in the board itself
     * @param ground the board itself, looked up at each drawing (it can be made again meanwhile)
     * @param small a board of a thumb's size
     */
    constructor(private readonly host: HTMLElement | null, private readonly ground: () => Api | undefined, private readonly small = false) {
        this.over = layer('insight-layer');
        this.under = layer('insight-layer insight-under');
        host?.append(this.over);
    }

    clear(): void {
        this.over.replaceChildren();
        this.under.replaceChildren();
    }

    /**
     * @param delay ms before the first drawing (the piece lands first)
     */
    draw(shapes: readonly InsightShape[], orientation: Color, options: { animate?: boolean; delay?: number } = {}): void {
        this.clear();
        const state = this.ground()?.state;
        // Under the pieces, in Chessground's board, made again when it is turned; over them too, without a layer of the page.
        const { board, container } = state?.dom.elements ?? {};
        if (board && this.under.parentNode !== board) board.append(this.under);
        if (container && !this.host && this.over.parentNode !== container) container.append(this.over);
        const animate = !this.small && (options.animate ?? true);
        const weight = this.small ? BOLD : 1;
        let at = options.delay ?? 0;
        const show = (node: SVGElement, into: SVGSVGElement, step: number): void => {
            if (animate) node.style.setProperty('--d', `${at}ms`);
            else node.classList.add('is-still');
            at += step;
            into.append(node);
        };
        const arrows = shapes.filter((s): s is InsightArrow => s.kind === 'arrow');
        for (const shape of shapes) if (shape.kind === 'line') show(line(shape, orientation, weight), this.under, STEP);
        for (const shape of shapes) if (shape.kind === 'ring') show(ring(shape, orientation, weight), this.under, 0);
        if (at > (options.delay ?? 0) || shapes.some((s) => s.kind === 'ring')) at += STEP;
        for (const shape of arrows) {
            const busy = !!state?.pieces.has(shape.to as never) || arrows.some((other) => other !== shape && (other.to === shape.to || other.from === shape.to));
            show(arrow(shape, orientation, busy, weight), this.over, arrows.length > 1 ? MOVE_STEP : STEP);
        }
    }
}

function layer(name: string): SVGSVGElement {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', name);
    svg.setAttribute('viewBox', '0 0 800 800');
    svg.setAttribute('aria-hidden', 'true');
    return svg;
}

function el(name: string, attrs: Record<string, string | number>): SVGElement {
    const node = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    return node;
}

function sign(kind: string, tone: InsightTone): SVGGElement {
    const group = document.createElementNS(SVG, 'g') as SVGGElement;
    group.setAttribute('class', `insight-${kind} tone-${tone}`);
    group.style.setProperty('--c', TONE_COLORS[tone]);
    return group;
}

const at = (point: Point): string => `${point[0].toFixed(1)} ${point[1].toFixed(1)}`;

function arrow(shape: InsightArrow, orientation: Color, busy: boolean, weight: number): SVGGElement {
    const base = shape.tone === 'reply' ? REPLY : (shape.order ?? 1) === 1 ? MAIN : NEXT;
    const size: ArrowSize = { shaft: base.shaft * weight, headLength: base.headLength * weight, headWidth: base.headWidth * weight };
    const { shaft, head, length } = arrowOutline(shape.from, shape.to, orientation, busy, size);
    const path = `M${shaft.map(at).join('L')}`;
    const tip = `M${head.map(at).join('L')}Z`;
    const group = sign('arrow', shape.tone);
    group.style.setProperty('--len', String(Math.ceil(length)));
    group.append(
        el('path', { d: path, class: 'insight-shaft is-edge', 'stroke-width': size.shaft + 7 }),
        el('path', { d: tip, class: 'insight-head is-edge' }),
        el('path', { d: path, class: 'insight-shaft', 'stroke-width': size.shaft }),
        el('path', { d: tip, class: 'insight-head' }),
    );
    if (shape.order && weight === 1) {
        const [x, y] = shaft[0]!;
        const number = el('g', { class: 'insight-number' });
        const digit = el('text', { x, y, dy: '.35em' });
        digit.textContent = String(shape.order);
        number.append(el('circle', { cx: x, cy: y, r: NUMBER }), digit);
        group.append(number);
    }
    return group;
}

function line(shape: InsightLine, orientation: Color, weight: number): SVGGElement {
    const [a, b] = [centre(shape.from, orientation), centre(shape.to, orientation)];
    const group = sign('line', shape.tone);
    const length = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
    group.style.setProperty('--len', String(length));
    const d = `M${at(a)}L${at(b)}`;
    group.append(el('path', { d, class: 'insight-shaft is-edge', 'stroke-width': 10 * weight + 7 }), el('path', { d, class: 'insight-shaft', 'stroke-width': 10 * weight }));
    return group;
}

function ring(shape: InsightRing, orientation: Color, weight: number): SVGGElement {
    const [cx, cy] = centre(shape.square, orientation);
    const group = sign('ring', shape.tone);
    group.style.setProperty('--w', String(weight));
    group.append(el('circle', { cx, cy, r: RING, class: 'is-edge' }), el('circle', { cx, cy, r: RING }));
    return group;
}
