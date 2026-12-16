import { Controller } from '@hotwired/stimulus';

/**
 * The disc of the tab bar (templates/_ui/nav.html.twig). On its own it is the wolf, « Jouer »: a tap opens the page,
 * a long press (or a push upwards) unfolds four shortcuts, reached by sliding the finger and letting go.
 *
 * A page that offers a move marks the element that makes it with data-dock-action (a submit button, a link):
 *   data-dock-icon    swords, puzzle, learn or outside: the disc's face
 *   data-dock-label   the word under the disc (« Défier », « Résoudre »…)
 *   data-dock-title   the card's first line; by default the element's own visible words
 *   data-dock-detail  its second line (« 10 min · classée »)
 *   data-dock-visual  a selector, in the page, of what to show beside the words (a face, a cadence's sign)
 *   data-dock-keep    the element stays visible (a card that is pressed whole); data-dock-hide hides what goes with it
 * The first such element that is not hidden wins. The disc presses it: the form, its checks and its wait stay the
 * page's. Whatever changes on the page (a friend chosen, a cadence), the disc follows: its face turns over, the card
 * nudges and lights the line that changed.
 */

type Move = { icon: string; label: string; title: string; detail: string; visual: string; off: boolean };

/** The move shown before this page: the disc turns over only when it changes, not at each page. */
let shown = 'wolf';

const HOLD_MS = 320;
const PUSH_PX = 24;

export default class extends Controller<HTMLElement> {
    static targets = ['disc', 'label', 'cue', 'visual', 'title', 'detail', 'scrim', 'fan', 'shortcut'];

    declare readonly discTarget: HTMLAnchorElement;
    declare readonly labelTarget: HTMLElement;
    declare readonly cueTarget: HTMLButtonElement;
    declare readonly visualTarget: HTMLElement;
    declare readonly titleTarget: HTMLElement;
    declare readonly detailTarget: HTMLElement;
    declare readonly scrimTarget: HTMLElement;
    declare readonly fanTarget: HTMLElement;
    declare readonly shortcutTargets: HTMLAnchorElement[];

    private source: HTMLElement | null = null;
    private move: Move | null = null;
    private observer: MutationObserver | null = null;
    private frame = 0;
    private holdTimer = 0;
    private holding = false;
    private start = { x: 0, y: 0 };
    private hot: HTMLAnchorElement | null = null;
    /** A long press opened the shortcuts: the click that follows is not a tap. */
    private swallowClick = false;

    connect(): void {
        document.documentElement.classList.add('has-dock');
        this.read(false);
        this.observer = new MutationObserver(() => this.schedule());
        const page = document.querySelector('main') ?? document.body;
        this.observer.observe(page, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'aria-disabled', 'class', 'data-dock-title', 'data-dock-detail', 'data-dock-visual', 'data-dock-label', 'checked'] });
        page.addEventListener('change', this.schedule);
        document.addEventListener('turbo:submit-start', this.busy);
        document.addEventListener('turbo:submit-end', this.idle);
    }

    disconnect(): void {
        // A page without the bar (a game) must not hide its buttons: the next bar says it again when it comes.
        document.documentElement.classList.remove('has-dock', 'has-dock-action');
        this.observer?.disconnect();
        (document.querySelector('main') ?? document.body).removeEventListener('change', this.schedule);
        document.removeEventListener('turbo:submit-start', this.busy);
        document.removeEventListener('turbo:submit-end', this.idle);
        cancelAnimationFrame(this.frame);
        window.clearTimeout(this.holdTimer);
    }

    /** A tap on the disc or its card: the page's move, or « Jouer ». */
    press(event: Event): void {
        if (this.swallowClick) {
            event.preventDefault();
            this.swallowClick = false;
            return;
        }
        this.replay(this.face(), 'is-tapped');
        if (!this.source || !this.move) {
            this.buzz('select');
            return;
        }
        event.preventDefault();
        if (this.move.off) {
            this.buzz('error');
            this.replay(this.cueTarget, 'is-nudged');
            return;
        }
        this.buzz('select');
        this.source.click();
    }

    hold(event: PointerEvent): void {
        if (this.move || event.button > 0) return;
        this.holding = true;
        this.start = { x: event.clientX, y: event.clientY };
        this.discTarget.classList.add('is-pressed');
        window.clearTimeout(this.holdTimer);
        this.holdTimer = window.setTimeout(() => this.unfold(), HOLD_MS);
    }

    slide(event: PointerEvent): void {
        if (!this.holding) return;
        if (this.fanTarget.hidden) {
            if (this.start.y - event.clientY > PUSH_PX) this.unfold();
            return;
        }
        // The key under the finger, or the nearest within reach.
        const near = this.shortcutTargets
            .map((shortcut) => {
                const box = shortcut.querySelector('.dock-shortcut-key')!.getBoundingClientRect();
                return { shortcut, distance: Math.hypot(event.clientX - (box.left + box.width / 2), event.clientY - (box.top + box.height / 2)) };
            })
            .filter((one) => one.distance < 48)
            .sort((a, b) => a.distance - b.distance)[0]?.shortcut ?? null;
        if (near !== this.hot) {
            this.hot?.classList.remove('is-hot');
            near?.classList.add('is-hot');
            this.hot = near;
            if (near) this.buzz('tick');
        }
    }

    release(event: PointerEvent): void {
        window.clearTimeout(this.holdTimer);
        this.discTarget.classList.remove('is-pressed');
        if (!this.holding) return;
        this.holding = false;
        if (this.fanTarget.hidden) return;
        // Opened by this press: the click it ends is not a tap. Let go on a key: that shortcut.
        this.swallowClick = true;
        if (this.hot && event.type === 'pointerup') {
            const shortcut = this.hot;
            this.buzz('select');
            this.fold();
            shortcut.click();
        }
    }

    noMenu(event: Event): void {
        event.preventDefault();
    }

    fold(): void {
        if (this.fanTarget.hidden) return;
        this.fanTarget.hidden = true;
        this.scrimTarget.hidden = true;
        this.element.classList.remove('is-open');
        this.hot?.classList.remove('is-hot');
        this.hot = null;
    }

    private unfold(): void {
        if (!this.holding || !this.fanTarget.hidden) return;
        this.discTarget.classList.remove('is-pressed');
        this.fanTarget.hidden = false;
        this.scrimTarget.hidden = false;
        this.element.classList.add('is-open');
        this.buzz('heavy');
    }

    private readonly schedule = (): void => {
        cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame(() => this.read(true));
    };

    /** What the page offers now, and the disc and its card made to say it. */
    private read(live: boolean): void {
        const source = [...document.querySelectorAll<HTMLElement>('main [data-dock-action]')].find((element) => !element.closest('[hidden]')) ?? null;
        const before = this.move;
        this.source = source;
        this.move = source ? this.describe(source) : null;
        const key = this.move ? `${this.move.icon}|${this.move.title}|${this.move.detail}` : 'wolf';
        document.documentElement.classList.toggle('has-dock-action', this.move !== null);
        this.element.classList.toggle('is-action', this.move !== null);

        const icon = this.move?.icon ?? 'wolf';
        this.element.querySelectorAll<HTMLElement>('.dock-icon').forEach((one) => (one.hidden = one.dataset.icon !== icon));
        this.labelTarget.textContent = this.move?.label ?? 'Jouer';
        this.discTarget.classList.toggle('is-off', this.move?.off ?? false);
        this.discTarget.setAttribute('aria-label', this.move ? [this.move.title, this.move.detail].filter(Boolean).join(', ') : this.discTarget.getAttribute('aria-label') ?? 'Jouer');

        if (!this.move) {
            this.cueTarget.hidden = true;
        } else {
            this.titleTarget.textContent = this.move.title;
            this.detailTarget.textContent = this.move.detail;
            this.showVisual(this.move.visual);
            const appearing = this.cueTarget.hidden;
            this.cueTarget.hidden = false;
            if (appearing) this.replay(this.cueTarget, 'is-rising');
        }

        // A change: the face turns over; a change made here, the card nudges and lights the line that changed.
        const changed = live ? key !== (before ? `${before.icon}|${before.title}|${before.detail}` : 'wolf') : key !== shown;
        if (changed) {
            if (!before || !this.move || before.icon !== this.move.icon || !live) this.replay(this.face(), 'is-turning');
            if (live && before && this.move) {
                this.replay(this.cueTarget, 'is-nudged');
                if (before.title !== this.move.title) this.replay(this.titleTarget, 'is-lit');
                if (before.detail !== this.move.detail) this.replay(this.detailTarget, 'is-lit');
            }
            if (live) this.buzz('tick');
        }
        shown = key;
    }

    private describe(source: HTMLElement): Move {
        const own = source.cloneNode(true) as HTMLElement;
        own.querySelectorAll('[hidden], svg, .sr-only').forEach((node) => node.remove());
        const words = (own.textContent ?? '').replace(/\s+/g, ' ').trim();
        return {
            icon: source.dataset.dockIcon ?? 'swords',
            label: source.dataset.dockLabel ?? 'Lancer',
            title: source.dataset.dockTitle ?? words,
            detail: source.dataset.dockDetail ?? '',
            visual: source.dataset.dockVisual ?? '',
            off: source.hasAttribute('disabled') || source.getAttribute('aria-disabled') === 'true',
        };
    }

    /** Beside the words, what the move is made with: a copy of it from the page, or the disc's own sign. */
    private showVisual(selector: string): void {
        const model = selector ? document.querySelector<HTMLElement>(selector) : null;
        const copy = model ? (model.cloneNode(true) as HTMLElement) : (this.element.querySelector<HTMLElement>(`.dock-icon[data-icon="${this.move?.icon}"]`)?.firstElementChild?.cloneNode(true) as HTMLElement | undefined);
        copy?.removeAttribute('id');
        this.visualTarget.replaceChildren(...(copy ? [copy] : []));
    }

    private face(): HTMLElement {
        return this.discTarget.querySelector<HTMLElement>('.dock-disc-face')!;
    }

    private readonly busy = (event: Event): void => {
        if (this.source && (event.target as Element).contains(this.source)) this.discTarget.classList.add('is-busy');
    };

    private readonly idle = (): void => {
        this.discTarget.classList.remove('is-busy');
    };

    /** Restarts a one-time animation. */
    private replay(element: Element, name: string): void {
        element.classList.remove(name);
        void (element as HTMLElement).offsetWidth;
        element.classList.add(name);
        element.addEventListener('animationend', () => element.classList.remove(name), { once: true });
    }

    /** The phone's vibration (haptics_controller.ts), when the player keeps them. */
    private buzz(cue: 'tick' | 'select' | 'heavy' | 'error'): void {
        const settings = document.querySelector<HTMLMetaElement>('meta[name="player-settings"]')?.content;
        try {
            if (settings && JSON.parse(settings).haptics === false) return;
        } catch {
            // Settings unreadable: vibrate as by default.
        }
        const pattern = { tick: 6, select: 8, heavy: 30, error: [30, 40, 30] }[cue];
        document.dispatchEvent(new CustomEvent('haptic', { detail: { cue, pattern } }));
    }
}
