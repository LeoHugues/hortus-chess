import type { Line, Mood, Tone } from '../domain/Michel.ts';

/**
 * Michel on the page (templates/_ui/coach.html.twig): his face takes the mood of the line, the bubble pops
 * and the words come one after the other while his moustache moves.
 * The lines are the app's own (domain/Michel.ts), with <strong> for the moves: they are shown as HTML.
 */
export class Coach {
    private readonly face: SVGElement | null;
    private readonly bubble: HTMLElement | null;
    private readonly text: HTMLElement | null;
    private timer = 0;

    constructor(readonly element: HTMLElement) {
        this.face = element.querySelector<SVGElement>('.michel');
        this.bubble = element.querySelector<HTMLElement>('.coach-bubble');
        this.text = element.querySelector<HTMLElement>('.coach-text');
    }

    say(line: Line | string, options: { animate?: boolean } = {}): void {
        const { text, mood, tone } = typeof line === 'string' ? { text: line, mood: 'neutral' as Mood, tone: null } : line;
        this.mood(mood);
        if (!this.bubble || !this.text) return;
        if (tone) this.bubble.dataset.tone = tone;
        else delete this.bubble.dataset.tone;
        this.bubble.classList.remove('is-new');
        void this.bubble.offsetWidth; // restarts the pop
        this.bubble.classList.add('is-new');
        window.clearInterval(this.timer);
        this.text.innerHTML = text;
        if (options.animate === false || matchMedia('(prefers-reduced-motion: reduce)').matches) {
            this.face?.classList.remove('is-talking');
            return;
        }
        this.typewrite();
    }

    mood(mood: Mood): void {
        if (!this.face) return;
        if (this.face.dataset.mood === mood) return;
        this.face.dataset.mood = mood;
        // Restart the mood's own animation (a hop for "cheer", a shake for "oops").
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

    /** The words appear one after the other (about a second for a long line). */
    private typewrite(): void {
        const nodes: Array<{ node: Text; full: string }> = [];
        const walker = document.createTreeWalker(this.text!, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
            const node = walker.currentNode as Text;
            nodes.push({ node, full: node.data });
            node.data = '';
        }
        const total = nodes.reduce((sum, n) => sum + n.full.length, 0);
        const perTick = Math.max(1, Math.ceil(total / 55));
        let shown = 0;
        this.face?.classList.add('is-talking');
        this.timer = window.setInterval(() => {
            shown += perTick;
            let left = shown;
            for (const { node, full } of nodes) {
                node.data = full.slice(0, Math.max(0, left));
                left -= full.length;
            }
            if (shown >= total) {
                window.clearInterval(this.timer);
                this.face?.classList.remove('is-talking');
            }
        }, 18);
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
