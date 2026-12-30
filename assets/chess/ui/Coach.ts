import { type Lines, linesOf } from '../domain/coaches.ts';
import type { Line, Mood, Tone } from '../domain/Speech.ts';
import type { InsightTone } from '../domain/coach/Shapes.ts';
import { markTerms, typeset } from '../domain/coach/Terms.ts';
import { playerSettings } from './page.ts';

/**
 * The player's coach on the page (templates/_ui/coach.html.twig), Michel or Véra: the face takes the mood of the line,
 * the bubble takes its tone, and the words come one after the other while the mouth moves (Michel: his moustache).
 * The lines are the app's own (lines(), domain/coach), with <strong> for the moves: they are shown as HTML.
 *
 * Nothing around the coach moves meanwhile:
 * - the bubble of a dock (.coach-dock, .coach-lg, .coach-home) has a fixed height, whatever the line;
 * - the whole line is laid out at once, the words not yet said are only transparent: they come one after the
 *   other (a fade, a breath after each sentence), the words of the game set apart (domain/coach/Terms.ts);
 * - a line too long for the bubble first grows the bubble down into the free room below it (never onto
 *   the board, its shadow included), then takes a smaller size (two steps), then shows a « … »: a tap
 *   opens the bubble over what lies below it, without pushing anything;
 * - a paged bubble (.coach-paged, the game's review) never grows nor shrinks its words: the line is cut, between
 *   two sentences, into pieces that each fill the bubble; a tap on the bubble shows the next one, then the first
 *   again (a dot for each piece in its corner says there are more);
 * - one that has room below it (.coach-grows, a puzzle's) grows all the same for a line that comes alone;
 * - what is said there may have several parts (the scenes of a move, the steps of an answer, sayParts()): each starts a page
 *   of its own, with its title and its face, and the screen is told which one is read, to show it on the board. A part with
 *   nothing drawn shares its page with the next one when there is room for both.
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

/** A part of what the coach says: a line on its own pages, the title above it, the colour of its dots. */
export interface CoachPart {
    line: Line;
    titleHtml?: string;
    /** What the board shows meanwhile (domain/coach/Shapes.ts). */
    colour?: InsightTone | undefined;
}

export interface PartsOptions {
    /** The reader is at another part than the first (by its index), or back to it. */
    onPart: (index: number) => void;
    /** A page has come up: whether there is more to read has changed (`more`). */
    onPage?: () => void;
    /** Types the first part, as one types an answer; by default its words are there at once. */
    animate?: boolean;
}

/** What the player's coach says outside a game reviewed (domain/Michel.ts, domain/Vera.ts). */
export const lines = (): Lines => linesOf(playerSettings().coach);

/** The coach speaks just after the square and the sound (docs/refonte-ui.md, « Retours »). */
export const REACTION_DELAY = 120;

/** The time between two words, and the breath after a comma and after a sentence (ms). */
const WORD_MS = 62;
const COMMA_MS = 120;
const STOP_MS = 260;
/** What is said as one word: a move, a term, a tone, a link, a chip. */
const WHOLE = 'strong, b, a, .coach-chip';
const FIT_STEPS = 3;
/** An exclamation, at most (characters). */
const SHORT = 12;
/** The smallest a headline gets to keep its end (px). */
const SMALLEST_TITLE = 12.5;
/** As small as it gets beside an evaluation. */
const SMALL_TITLE = 14;
/** How far the bubble's shadow reaches below it (michel.css): the room kept between it and the board. */
const SHADOW_REACH = 6;

export class Coach {
    private readonly face: SVGElement | null;
    private readonly bubble: HTMLElement | null;
    private readonly text: HTMLElement | null;
    private readonly title: HTMLElement | null;
    private readonly fixed: boolean;
    private readonly paged: boolean;
    private readonly grows: boolean;
    /** A paged bubble: what is said, part by part; its pieces, the one shown, and their dots. */
    private parts: (Omit<CoachPart, 'line'> & Pick<Line, 'mood' | 'tone'> & { html: string })[] = [];
    private pages: { html: string; fit: number; part: number }[] = [];
    private page = 0;
    private dots: HTMLElement | null = null;
    private onPart: ((index: number) => void) | undefined;
    private onPage: (() => void) | undefined;
    /** The part the page has been told of. */
    private shown = 0;
    private ending = 0;
    private pending = 0;

    constructor(readonly element: HTMLElement) {
        this.face = element.querySelector<SVGElement>('.michel');
        this.bubble = element.querySelector<HTMLElement>('.coach-bubble');
        this.text = element.querySelector<HTMLElement>('.coach-text');
        this.title = element.querySelector<HTMLElement>('.coach-title');
        this.fixed = element.matches('.coach-dock, .coach-lg, .coach-home');
        this.paged = this.fixed && element.matches('.coach-paged');
        this.grows = !this.paged || element.matches('.coach-grows');
        // The words of the game, set apart in what the page already says.
        const first = markTerms(this.text?.innerHTML ?? '');
        if (this.text) this.text.innerHTML = typeset(first);
        if (!this.fixed || !this.bubble || !this.text) return;
        if (this.paged) {
            this.parts = [{ html: first, mood: 'neutral' }];
            this.dots = this.pageDots(this.bubble);
        }
        // Fits again once the bubble is shown (a dialog, the rush) or when the screen turns.
        let width = -1;
        new ResizeObserver(([entry]) => {
            const next = Math.round(entry?.contentRect.width ?? 0);
            if (next === width) return;
            width = next;
            this.fitTitle();
            this.fit();
        }).observe(this.bubble);
        // Measured again with the app's own font, when it comes after the page.
        void document.fonts?.ready.then(() => {
            if (!element.isConnected) return;
            this.fitTitle();
            this.fit();
        });
        // The coach inside a button (the home page) answers that button's tap instead.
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
        if (this.title && options.title !== undefined && options.titleHtml === undefined) this.title.textContent = options.title;
        this.tell([{ line: typeof line === 'string' ? { text: line, mood: 'neutral', tone: null } : line, ...(options.titleHtml !== undefined ? { titleHtml: options.titleHtml } : {}) }], options.animate !== false);
    }

    /** Several parts, each from a page of its own, in a paged bubble; they are read at one's own pace. */
    sayParts(parts: readonly CoachPart[], options: PartsOptions): void {
        window.clearTimeout(this.pending);
        this.tell(parts, options.animate ?? false, options);
    }

    /** Whether there is a page after the one shown. */
    get more(): boolean {
        return this.page < this.pages.length - 1;
    }

    /** The next page, as a tap on the bubble would turn it. @returns false when it was the last one */
    next(): boolean {
        if (!this.more) return false;
        this.turnPage();
        return true;
    }

    private tell(parts: readonly CoachPart[], animate: boolean, options?: PartsOptions): void {
        this.stopTyping();
        this.close();
        this.onPart = options?.onPart;
        this.onPage = options?.onPage;
        this.parts = parts.map(({ line, ...part }) => ({ ...part, html: markTerms(line.text), mood: line.mood, tone: line.tone ?? null }));
        this.page = 0;
        this.pages = [];
        this.shown = 0;
        this.wear(0);
        if (!this.bubble || !this.text) return;
        this.text.innerHTML = typeset(this.paged ? this.parts[0]?.html ?? '' : this.parts.map((part) => part.html).join(' '));
        this.fit();
        if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        this.bubble.classList.remove('is-new');
        void this.bubble.offsetWidth; // restarts the nudge
        this.bubble.classList.add('is-new');
        this.typewrite();
    }

    /** The face, the tone and the title of a part. */
    private wear(index: number): void {
        const part = this.parts[index];
        if (!part) return;
        this.mood(part.mood);
        this.tone(part.tone ?? null);
        if (this.title && part.titleHtml !== undefined) this.title.innerHTML = part.titleHtml;
        this.fitTitle();
    }

    /**
     * A headline too long for its line (« O-O-O est le meilleur ») is not cut: it is written a little smaller. If that is not
     * enough, what stands beside it gives way: the evaluation, that the bar along the board has too, then the badge.
     */
    private fitTitle(): void {
        const words = this.title?.querySelector<HTMLElement>('.coach-head-text');
        if (!words) return;
        const beside = ['.coach-head-eval', '.class-badge'].flatMap((it) => [...this.title!.querySelectorAll<HTMLElement>(it)]);
        beside.forEach((it) => (it.hidden = false));
        while (!this.shrink(words, beside.length ? SMALL_TITLE : SMALLEST_TITLE) && beside.length) beside.shift()!.hidden = true;
    }

    /** @returns whether the words hold on their line, at the size of their title or smaller */
    private shrink(words: HTMLElement, smallest: number): boolean {
        const holds = () => words.scrollWidth <= words.clientWidth;
        words.style.fontSize = '';
        let size = parseFloat(getComputedStyle(words).fontSize);
        // Measured again at each size: the letters of the font are wider when they are small.
        while (words.clientWidth > 0 && !holds() && size > smallest) {
            size = Math.max(smallest, Math.min(size - .25, Math.floor((size * words.clientWidth * 4) / words.scrollWidth) / 4));
            words.style.fontSize = `${size}px`;
        }
        return holds();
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
        const room = this.grows ? this.room() : 0;
        if (this.paged && !(this.grows && this.parts.length === 1 && this.holds(text, room))) {
            this.paginate(bubble, text);
            return;
        }
        if (this.dots) this.dots.hidden = true;
        bubble.classList.remove('has-pages');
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
        this.overflowing(bubble, overflowing);
    }

    /** Whether the only line there is fits, the bubble grown as far as it goes. */
    private holds(text: HTMLElement, room: number): boolean {
        this.bubble!.dataset.fit = '0';
        this.bubble!.classList.remove('has-pages');
        text.innerHTML = typeset(this.parts[0]!.html);
        return text.scrollHeight - text.clientHeight <= Math.max(1, room);
    }

    /** A line too long even so: « … », and the bubble opens on a tap. */
    private overflowing(bubble: HTMLElement, overflowing: boolean): void {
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
     * What is said in pieces that each fill the bubble at its own size: as many whole sentences of a part as fit; a
     * sentence too long alone takes a smaller size (two steps), then « … ».
     */
    private paginate(bubble: HTMLElement, text: HTMLElement): void {
        const fits = (html: string, step: number): boolean => {
            bubble.dataset.fit = String(step);
            text.innerHTML = typeset(html);
            return text.scrollHeight - text.clientHeight <= 1;
        };
        // A sentence too long for a page even at the smallest size: cut after a colon, else after a comma.
        const breathe = (parts: readonly string[]): string[] => {
            const whole = parts.join(' ');
            if (parts.length < 2 || fits(whole, FIT_STEPS - 1)) return [whole];
            const ends = parts.flatMap((_, i) => (i && fits(parts.slice(0, i).join(' '), FIT_STEPS - 1) ? [i] : []));
            const end = [...ends].reverse().find((i) => parts[i - 1]!.endsWith(':')) ?? ends.at(-1) ?? 1;
            return [parts.slice(0, end).join(' '), ...breathe(parts.slice(end))];
        };
        const cut = (html: string): string[] => {
            const pages: string[] = [];
            let page = '';
            for (const sentence of sentences(html).flatMap((whole) => breathe(breaths(whole)))) {
                const longer = page ? `${page} ${sentence}` : sentence;
                if (!page || fits(longer, 0)) {
                    page = longer;
                    continue;
                }
                // « Bravo ! », « Fc5 ? » do not take a page of their own: the start of what follows goes with them.
                const parts = page.replace(/<[^>]+>/g, '').length <= SHORT ? breaths(sentence) : [];
                let share = parts.length - 1;
                while (share > 0 && !fits(`${page} ${parts.slice(0, share).join(' ')}`, 0)) share--;
                pages.push(share > 0 ? `${page} ${parts.slice(0, share).join(' ')}` : page);
                page = share > 0 ? parts.slice(share).join(' ') : sentence;
            }
            return page || !pages.length ? [...pages, page] : pages;
        };
        // One page, if all of it fits; else pieces, the corner kept for the dots.
        bubble.classList.remove('has-pages');
        let shares = this.sharing((html) => fits(html, 0));
        const alone = shares.length === 1 && fits(shares[0]!.html, 0);
        bubble.classList.toggle('has-pages', !alone);
        if (!alone) shares = this.sharing((html) => fits(html, 0));
        const before = this.pages[this.page];
        const rank = before ? this.page - this.pages.findIndex((page) => page.part === before.part) : 0;
        this.pages = shares.flatMap(({ html: whole, part }) => (alone || (shares.length > 1 && fits(whole, 0)) ? [whole] : cut(whole)).map((html) => {
            let step = 0;
            while (step < FIT_STEPS - 1 && !fits(html, step)) step++;
            return { html, fit: step, part };
        }));
        // Laid out again (the screen has turned): the same part, about where it was read.
        const own = this.pages.flatMap((page, i) => (page.part === (before?.part ?? 0) ? [i] : []));
        this.showPage(own[Math.min(rank, own.length - 1)] ?? 0);
    }

    /** The parts, each with what it shares its page with: before a drawing, words with none of their own. */
    private sharing(fits: (html: string) => boolean): { html: string; part: number }[] {
        const shares: { html: string; part: number }[] = [];
        this.parts.forEach(({ html, titleHtml }, part) => {
            const last = shares.at(-1);
            const before = last && this.parts[last.part]!;
            if (last && before && !before.colour && before.titleHtml === titleHtml && fits(`${last.html} ${html}`)) {
                last.html += ` ${html}`;
                last.part = part;
            } else shares.push({ html, part });
        });
        return shares;
    }

    private showPage(index: number): void {
        const bubble = this.bubble;
        const text = this.text;
        const page = this.pages[index];
        if (!bubble || !text || !page) return;
        this.page = index;
        if (page.part !== this.shown) {
            this.shown = page.part;
            this.wear(page.part);
            this.onPart?.(page.part);
        }
        bubble.dataset.fit = String(page.fit);
        text.innerHTML = typeset(page.html);
        this.overflowing(bubble, text.scrollHeight - text.clientHeight > 1);
        const several = this.pages.length > 1;
        bubble.classList.toggle('has-pages', several);
        if (several) {
            // The bubble itself turns the page.
            bubble.tabIndex = 0;
            bubble.setAttribute('role', 'button');
            bubble.setAttribute('aria-description', `Touche pour la suite (${index + 1} sur ${this.pages.length})`);
        } else bubble.removeAttribute('aria-description');
        if (this.dots) {
            this.dots.hidden = !several;
            this.dots.replaceChildren(...this.pages.map(({ part }, i) => {
                const dot = document.createElement('i');
                const { colour } = this.parts[part]!;
                if (colour) dot.dataset.tone = colour;
                if (i === index) dot.className = 'is-on';
                return dot;
            }));
        }
        this.onPage?.();
    }

    /** The next piece of what is said, the first after the last. */
    private turnPage(): void {
        if (this.pages.length < 2) return;
        this.stopTyping();
        this.close();
        this.showPage((this.page + 1) % this.pages.length);
        if (!this.bubble || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        this.bubble.classList.remove('is-turned');
        void this.bubble.offsetWidth; // restarts the turn
        this.bubble.classList.add('is-turned');
        this.typewrite();
    }

    /** In the bubble's corner, a dot for each piece: there is more to read. */
    private pageDots(bubble: HTMLElement): HTMLElement {
        const dots = document.createElement('span');
        dots.className = 'coach-pages';
        dots.hidden = true;
        dots.setAttribute('aria-hidden', 'true');
        bubble.append(dots);
        return dots;
    }

    /**
     * How far the bubble may grow below its box: on a screen, down to the board, its shadow kept off it.
     * Nothing for the bubbles of a dialog or of a page.
     */
    private room(): number {
        if (!this.bubble || !this.element.matches('.coach-dock')) return 0;
        const screen = this.element.closest<HTMLElement>('.screen');
        const board = screen?.querySelector('.board-stage');
        if (!board) return 0;
        const bottom = this.element.getBoundingClientRect().top + this.bubble.offsetTop + this.bubble.offsetHeight;
        return Math.max(0, Math.floor(board.getBoundingClientRect().top - bottom - SHADOW_REACH));
    }

    /** The bubble grown by so much below its box. */
    private grow(px: number): void {
        this.bubble?.style.setProperty('--coach-grow', px > 0 ? `${Math.ceil(px)}px` : '0px');
    }

    /** A tap on the bubble: the next piece of a paged line; else the long line, opened over the board. */
    private toggle(): void {
        const bubble = this.bubble;
        if (!bubble) return;
        if (this.pages.length > 1) {
            this.turnPage();
            return;
        }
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
     * The words appear one after the other: each in its own span, already in its place (nothing moves), faded in
     * after the one before; a breath after a comma, a longer one after a sentence. A move or a term comes whole.
     */
    private typewrite(): void {
        const text = this.text;
        if (!text) return;
        const words: HTMLElement[] = [];
        const split = (parent: Node): void => {
            for (const node of [...parent.childNodes]) {
                if (node instanceof HTMLElement) {
                    if (node.matches(WHOLE)) {
                        node.classList.add('coach-w');
                        words.push(node);
                    } else split(node);
                } else if (node instanceof Text && node.data.trim()) {
                    const parts = node.data.split(/([ \t\n\r]+)/).map((part) => {
                        if (!part.trim()) return document.createTextNode(part);
                        const word = document.createElement('span');
                        word.className = 'coach-w';
                        word.textContent = part;
                        words.push(word);
                        return word;
                    });
                    node.replaceWith(...parts);
                }
            }
        };
        split(text);
        if (!words.length) return;
        let at = 0;
        for (const word of words) {
            word.style.setProperty('--d', `${at}ms`);
            const said = word.textContent ?? '';
            at += WORD_MS + (/[.!?…][»”"]?$/.test(said) ? STOP_MS : /[,;:]$/.test(said) ? COMMA_MS : 0);
        }
        text.classList.add('is-typing');
        this.face?.classList.add('is-talking');
        // The line is shown whole at the latest when it should be (frames pause in a hidden page).
        this.ending = window.setTimeout(() => this.stopTyping(), at + 260);
    }

    private stopTyping(): void {
        window.clearTimeout(this.ending);
        this.text?.classList.remove('is-typing');
        this.face?.classList.remove('is-talking');
    }
}

/** Tags that may hold a sentence's end (the lines are the app's own HTML). */
const INLINE = /<(\/?)(strong|span|b|em)\b[^>]*>/g;

/**
 * A line in sentences, each whole (a tag opened in one is closed in it): « Échec et mat. Une partie
 * conclue en beauté ! » → two. A move number (« 4.Dxf7# ») is no sentence's end.
 */
export function sentences(html: string): string[] {
    const parts: string[] = [];
    const end = /([.!?…][»”"]?(?:<\/[a-z]+>)*)\s+(?=[A-ZÀ-ÖØ-Þ«"<\d])/g;
    let start = 0;
    for (let match = end.exec(html); match; match = end.exec(html)) {
        parts.push(html.slice(start, match.index + match[1]!.length));
        start = end.lastIndex;
    }
    parts.push(html.slice(start));
    return closed(parts);
}

/** A sentence where one breathes: after its colons and its commas. */
export const breaths = (sentence: string): string[] => closed(sentence.split(/(?<=[:,](?:<\/[a-z]+>)*)\s+/));

/** The parts of a line, those that a tag spans put together again. */
function closed(parts: readonly string[]): string[] {
    const whole: string[] = [];
    let open = '';
    for (const part of parts) {
        open = open ? `${open} ${part}` : part;
        let depth = 0;
        for (const tag of open.matchAll(INLINE)) depth += tag[1] ? -1 : 1;
        if (depth <= 0) {
            whole.push(open.trim());
            open = '';
        }
    }
    if (open) whole.push(open.trim());
    return whole.filter(Boolean);
}
