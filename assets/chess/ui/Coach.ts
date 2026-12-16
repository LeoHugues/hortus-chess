import type { Line, Mood, Tone } from '../domain/Michel.ts';

/**
 * Michel on the page (templates/_ui/coach.html.twig): his face takes the mood of the line, the bubble
 * takes its tone, and the words come one after the other while his moustache moves.
 * The lines are the app's own (domain/Michel.ts), with <strong> for the moves: they are shown as HTML.
 *
 * Nothing around him moves when he talks:
 * - the bubble of a dock (.coach-dock, .coach-lg, .coach-home) has a fixed height, whatever the line;
 * - the whole line is laid out at once, the words not yet said are only painted transparent
 *   (a CSS highlight, which never touches the layout);
 * - a line too long for the bubble first grows the bubble down into the free room below it (never onto
 *   the board, its shadow included), then takes a smaller size (two steps), then shows a « … »: a tap
 *   opens the bubble over what lies below it, without pushing anything;
 * - over a page that makes room for him (an element marked data-coach-room, the game's report), the bubble
 *   grows a few lines more and the page sets its content lower by as much (--coach-grow on the screen).
 */
export interface SayOptions {
    /** Types the line (default), or shows it at once. */
    animate?: boolean;
    /** Waits before speaking (ms): a result is seen on the board first, then Michel reacts. */
    delay?: number;
    /** A short line above the text (a lesson's step, « Indice »…), for the bubbles that keep one. */
    title?: string;
    /** The same, as HTML (the app's own: a badge, a move, an evaluation). */
    titleHtml?: string;
}

/** Michel speaks just after the square and the sound (docs/refonte-ui.md, « Retours »). */
export const REACTION_DELAY = 120;

const UNSAID = 'coach-unsaid';
const FIT_STEPS = 3;
/** How far the bubble's shadow reaches below it (michel.css): the room kept between it and the board. */
const SHADOW_REACH = 6;
/** How much a page that makes room for the bubble lets it grow. */
const PAGE_ROOM = 80;

export class Coach {
    private readonly face: SVGElement | null;
    private readonly bubble: HTMLElement | null;
    private readonly text: HTMLElement | null;
    private readonly title: HTMLElement | null;
    private readonly fixed: boolean;
    private readonly unsaid = typeof Range === 'undefined' ? null : new Range();
    private frame = 0;
    private ending = 0;
    private pending = 0;

    constructor(readonly element: HTMLElement) {
        this.face = element.querySelector<SVGElement>('.michel');
        this.bubble = element.querySelector<HTMLElement>('.coach-bubble');
        this.text = element.querySelector<HTMLElement>('.coach-text');
        this.title = element.querySelector<HTMLElement>('.coach-title');
        this.fixed = element.matches('.coach-dock, .coach-lg, .coach-home');
        if (!this.fixed || !this.bubble || !this.text) return;
        // Fits again once the bubble is shown (a dialog, the rush) or when the screen turns.
        let width = -1;
        new ResizeObserver(([entry]) => {
            const next = Math.round(entry?.contentRect.width ?? 0);
            if (next === width) return;
            width = next;
            this.fit();
        }).observe(this.bubble);
        // Michel inside a button (the home page) answers that button's tap instead.
        if (element.matches('button, button *')) return;
        this.bubble.addEventListener('click', () => this.toggle());
        this.bubble.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            this.toggle();
        });
        this.fit();
    }

    say(line: Line | string, options: SayOptions = {}): void {
        window.clearTimeout(this.pending);
        if (options.delay && options.delay > 0) {
            this.pending = window.setTimeout(() => this.say(line, { ...options, delay: 0 }), options.delay);
            return;
        }
        const { text, mood, tone } = typeof line === 'string' ? { text: line, mood: 'neutral' as Mood, tone: null } : line;
        this.stopTyping();
        this.close();
        this.mood(mood);
        this.tone(tone ?? null);
        if (!this.bubble || !this.text) return;
        if (this.title && options.titleHtml !== undefined) this.title.innerHTML = options.titleHtml;
        else if (this.title && options.title !== undefined) this.title.textContent = options.title;
        this.text.innerHTML = text;
        this.fit();
        if (options.animate === false || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        this.bubble.classList.remove('is-new');
        void this.bubble.offsetWidth; // restarts the nudge
        this.bubble.classList.add('is-new');
        this.typewrite();
    }

    mood(mood: Mood): void {
        if (!this.face || this.face.dataset.mood === mood) return;
        this.face.dataset.mood = mood;
        // Restart the mood's own animation: a hop for « cheer », a shake for « oops », a nod otherwise.
        const head = this.face.querySelector<SVGElement>('.head');
        if (head) {
            head.style.animation = 'none';
            void head.getBoundingClientRect();
            head.style.animation = '';
        }
    }

    tone(tone: Tone): void {
        if (!this.bubble) return;
        if (tone) this.bubble.dataset.tone = tone;
        else delete this.bubble.dataset.tone;
    }

    /** Stops talking: the line waiting for its delay is dropped, the one being typed is shown whole. */
    silence(): void {
        window.clearTimeout(this.pending);
        this.stopTyping();
    }

    /**
     * The text keeps the bubble's fixed box: at its size, else growing into the room below, else a step
     * smaller (one more line in the same room), else two; past that the bubble shows « … » and opens on a tap.
     */
    private fit(): void {
        const bubble = this.bubble;
        const text = this.text;
        if (!this.fixed || !bubble || !text) return;
        this.grow(0);
        if (text.clientHeight === 0) return;
        const room = this.room();
        let overflowing = true;
        for (let step = 0; step < FIT_STEPS && overflowing; step++) {
            bubble.dataset.fit = String(step);
            const over = text.scrollHeight - text.clientHeight;
            if (over <= 1) overflowing = false;
            else if (over <= room) {
                this.grow(over);
                overflowing = false;
            }
        }
        bubble.classList.toggle('is-overflowing', overflowing);
        if (overflowing && !this.element.matches('button, button *')) {
            bubble.tabIndex = 0;
            bubble.setAttribute('role', 'button');
            bubble.setAttribute('aria-expanded', 'false');
        } else {
            bubble.removeAttribute('tabindex');
            bubble.removeAttribute('role');
            bubble.removeAttribute('aria-expanded');
        }
    }

    /**
     * How far the bubble may grow below its box: on a screen, down to the board, its shadow kept off it;
     * over a page that makes room for it, a few lines. Nothing for the bubbles of a dialog or of a page.
     */
    private room(): number {
        if (!this.bubble || !this.element.matches('.coach-dock')) return 0;
        const screen = this.element.closest<HTMLElement>('.screen');
        if (screen?.querySelector('[data-coach-room]')) return PAGE_ROOM;
        const board = screen?.querySelector('.board-stage');
        if (!board) return 0;
        const bottom = this.element.getBoundingClientRect().top + this.bubble.offsetTop + this.bubble.offsetHeight;
        return Math.max(0, Math.floor(board.getBoundingClientRect().top - bottom - SHADOW_REACH));
    }

    /** The bubble grown by so much below its box (and the page making room, if it does). */
    private grow(px: number): void {
        const value = px > 0 ? `${Math.ceil(px)}px` : '';
        this.bubble?.style.setProperty('--coach-grow', value || '0px');
        const screen = this.element.closest<HTMLElement>('.screen');
        if (!screen) return;
        if (value && screen.querySelector('[data-coach-room]')) screen.style.setProperty('--coach-grow', value);
        else screen.style.removeProperty('--coach-grow');
    }

    /** The long line, opened over the board, and closed by a tap anywhere. */
    private toggle(): void {
        const bubble = this.bubble;
        if (!bubble) return;
        if (bubble.classList.contains('is-open')) {
            this.close();
            return;
        }
        if (!bubble.classList.contains('is-overflowing')) return;
        bubble.style.setProperty('--closed-height', `${bubble.offsetHeight}px`);
        bubble.classList.add('is-open');
        bubble.setAttribute('aria-expanded', 'true');
        // A tap on the bubble itself closes it through its own click.
        const away = (event: PointerEvent) => {
            if (!bubble.contains(event.target as Node)) this.close();
        };
        window.setTimeout(() => document.addEventListener('pointerdown', away, { once: true, capture: true }));
    }

    private close(): void {
        if (!this.bubble?.classList.contains('is-open')) return;
        this.bubble.classList.remove('is-open');
        this.bubble.setAttribute('aria-expanded', 'false');
    }

    /**
     * The words appear one after the other: the whole line is already in place, the part not yet said
     * is painted transparent. About 15 ms a letter, between a quarter of a second and a second.
     */
    private typewrite(): void {
        const highlights = typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : null;
        if (!highlights || !this.unsaid || !this.text) return;
        const nodes: Text[] = [];
        const walker = document.createTreeWalker(this.text, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) nodes.push(walker.currentNode as Text);
        const total = nodes.reduce((sum, node) => sum + node.length, 0);
        const last = nodes.at(-1);
        if (!total || !last) return;
        let highlight = highlights.get(UNSAID);
        if (!highlight) {
            highlight = new Highlight();
            highlights.set(UNSAID, highlight);
        }
        const range = this.unsaid;
        range.setStart(nodes[0]!, 0);
        range.setEnd(last, last.length);
        highlight.add(range);
        this.face?.classList.add('is-talking');
        const duration = Math.min(1000, Math.max(260, total * 15));
        const started = performance.now();
        const step = (now: number) => {
            // The frame's own time may be a little before the start: nothing said yet.
            const said = Math.round((Math.max(0, now - started) / duration) * total);
            if (said >= total) {
                this.stopTyping();
                return;
            }
            let left = said;
            for (const node of nodes) {
                if (left <= node.length) {
                    range.setStart(node, left);
                    break;
                }
                left -= node.length;
            }
            this.frame = requestAnimationFrame(step);
        };
        this.frame = requestAnimationFrame(step);
        // Frames pause in a hidden page: the line is shown whole at the latest when it should be.
        this.ending = window.setTimeout(() => this.stopTyping(), duration + 120);
    }

    private stopTyping(): void {
        cancelAnimationFrame(this.frame);
        window.clearTimeout(this.ending);
        if (this.unsaid && typeof CSS !== 'undefined' && 'highlights' in CSS) CSS.highlights.get(UNSAID)?.delete(this.unsaid);
        this.face?.classList.remove('is-talking');
    }
}

/** A drawing of Michel for the parts the script builds (celebrations): a copy of the layout's template. */
export function michelDrawing(mood: Mood = 'happy'): SVGElement | null {
    const template = document.getElementById('michel-template') as HTMLTemplateElement | null;
    const svg = template?.content.querySelector('svg')?.cloneNode(true) as SVGElement | undefined;
    if (!svg) return null;
    svg.dataset.mood = mood;
    return svg;
}
