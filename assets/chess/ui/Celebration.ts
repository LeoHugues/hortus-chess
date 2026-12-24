import { openSheet } from './sheets.ts';

/**
 * What an action earned, shown over the page: the XP that flies up, a level reached, the day's streak,
 * the badges. The reward comes from the server (App\Progress\Reward::toArray).
 *
 * The timing follows docs/refonte-ui.md (« Retours »): the square and the sound answer at once, Michel at
 * 120 ms, the reward from 400 ms. The XP rises first; the cards come one after another once it has gone, so
 * that two messages never share the same place.
 *
 * All of it goes over everything, a sheet open included (the result of a game, its options): the cards are modal
 * <dialog>s, the XP and the confetti popovers, all in the browser's top layer. A card put in the page under an open
 * sheet was shown but could not be touched (the page under a modal sheet is inert), and nothing could be done.
 */
export interface Reward {
    xp: number;
    levelReached: number | null;
    streak: number | null;
    /** Where the player stands after it (App\Progress\Reward::toArray): null when nothing was granted. */
    level?: { number: number; into: number; need: number } | null;
    badges: Array<{ code: string; title: string; description: string; piece: string; tone: string }>;
}

const PIECE_NAMES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };

/** From the call (the result is already on screen) to the first reward. */
const REWARD_DELAY = 400;
/** How long the XP floats (the .xp-float animation), and when the cards may follow it. */
const XP_FLOAT = 1400;
const AFTER_XP = 1100;
/** A card leaves in --dur-fast. */
const CARD_LEAVE = 160;

const queue: HTMLDialogElement[] = [];

/** What a card says. */
interface Moment {
    kind: 'level' | 'streak' | 'badge';
    title: string;
    text: string;
    piece: string;
    tone: string;
}

/** The cards kept for the next page, while the player is in the middle of an exercise (options.later). */
const KEPT = 'hortus:cards';

/** The card shown, if any. */
let shown: HTMLDialogElement | null = null;

// The page is left (chess/ui/sheets.ts): Turbo drops the card with it, and the others are not told over the next page.
if (typeof document !== 'undefined') {
    document.addEventListener('turbo:before-cache', () => {
        queue.length = 0;
        shown = null;
    });
}

/** Over everything (the top layer) when the browser can: a popover, which takes no touch and leaves the page alive. */
function showOver(element: HTMLElement): void {
    element.dataset.turboTemporary = '';
    document.body.append(element);
    if (typeof element.showPopover !== 'function') return;
    element.popover = 'manual';
    element.showPopover();
}

/**
 * @param options.floatXp false when the page tells the XP itself (the end of a game, in its sheet): no « +30 XP »
 *                        floating over it
 * @param options.later   the cards wait until the player leaves the boards (releaseCelebrations): a puzzle's solution, or
 *                        Michel's word on a mistake, is not covered by « 3 jours de suite »
 */
export function celebrate(reward: Reward | null | undefined, options: { floatXp?: boolean; later?: boolean } = {}): void {
    if (!reward) return;
    const moments: Moment[] = [];
    if (reward.levelReached) {
        moments.push({ kind: 'level', title: `Niveau ${reward.levelReached}`, text: 'Tu passes un niveau. Continue comme ça !', piece: 'K', tone: 'sun' });
    }
    if (reward.streak && reward.streak > 1) {
        moments.push({ kind: 'streak', title: `${reward.streak} jours de suite`, text: 'Ta série continue. Reviens demain pour la prolonger.', piece: 'P', tone: 'clay' });
    }
    for (const badge of reward.badges) {
        moments.push({ kind: 'badge', title: badge.title, text: badge.description, piece: badge.piece, tone: badge.tone });
    }

    setTimeout(() => {
        if (reward.xp > 0 && options.floatXp !== false) {
            const chip = document.createElement('div');
            chip.className = 'xp-float';
            chip.setAttribute('role', 'status');
            chip.textContent = `+${reward.xp} XP`;
            showOver(chip);
            setTimeout(() => chip.remove(), XP_FLOAT);
        }
        if (moments.length === 0) return;
        if (options.later && keep(moments)) return;
        setTimeout(() => {
            queue.push(...moments.map(card));
            if (!shown) showNext();
        }, reward.xp > 0 ? AFTER_XP : 0);
    }, REWARD_DELAY);
}

/** @return whether they could be kept (private browsing: no) */
function keep(moments: Moment[]): boolean {
    try {
        const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? '[]') as Moment[];
        sessionStorage.setItem(KEPT, JSON.stringify([...kept, ...moments]));
        return true;
    } catch {
        return false;
    }
}

/** The cards kept, shown at last on the first page that is not a board (assets/app.js). */
export function releaseCelebrations(): void {
    const release = () => {
        // The preview Turbo shows while the page comes is not the page.
        if (document.body.classList.contains('is-screen') || document.documentElement.hasAttribute('data-turbo-preview')) return;
        let kept: Moment[] = [];
        try {
            kept = JSON.parse(sessionStorage.getItem(KEPT) ?? '[]') as Moment[];
            sessionStorage.removeItem(KEPT);
        } catch { /* nothing kept */ }
        if (!kept.length) return;
        setTimeout(() => {
            queue.push(...kept.map(card));
            if (!shown) showNext();
        }, REWARD_DELAY);
    };
    document.addEventListener('turbo:load', release);
}

function card({ kind, title, text, piece, tone }: Moment): HTMLDialogElement {
    const dialog = document.createElement('dialog');
    dialog.className = 'celebration';
    dialog.dataset.turboTemporary = '';
    dialog.setAttribute('aria-labelledby', `celebration-${kind}`);
    dialog.innerHTML = `
        <div class="celebration-card" data-kind="${kind}">
            <span class="arch arch-lg tone-${tone}"><span class="piece-img white ${PIECE_NAMES[piece] ?? 'knight'}"></span></span>
            <p class="label">${kind === 'badge' ? 'Nouveau badge' : kind === 'level' ? 'Niveau supérieur' : 'Série'}</p>
            <h2 id="celebration-${kind}"></h2>
            <p class="muted"></p>
            <button type="button" class="btn btn-primary btn-lg w-full">Super</button>
        </div>`;
    dialog.querySelector('h2')!.textContent = title;
    dialog.querySelector('.muted')!.textContent = text;
    return dialog;
}

/** A handful of confetti in the app's colours (the theme's tokens), falling over the page. */
export function confetti(count = 70): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const layer = document.createElement('div');
    layer.className = 'confetti';
    const style = getComputedStyle(document.documentElement);
    const colours = [
        ['--color-clay', '#E8692C'], ['--color-sun', '#F6C453'], ['--color-sage', '#93C06E'],
        ['--color-lilac', '#CDB8F2'], ['--color-coral', '#F0907A'], ['--color-text', '#F6EEE3'],
    ].map(([token, fallback]) => style.getPropertyValue(token!).trim() || fallback!);
    for (let i = 0; i < count; i++) {
        const bit = document.createElement('i');
        bit.style.left = `${Math.random() * 100}%`;
        bit.style.background = colours[i % colours.length]!;
        bit.style.setProperty('--dx', `${(Math.random() - 0.5) * 160}px`);
        bit.style.setProperty('--r', `${(Math.random() - 0.5) * 1080}deg`);
        bit.style.animationDelay = `${Math.random() * 300}ms`;
        bit.style.animationDuration = `${1400 + Math.random() * 900}ms`;
        layer.append(bit);
    }
    showOver(layer);
    setTimeout(() => layer.remove(), 2800);
}

function showNext(): void {
    const next = queue.shift();
    shown = next ?? null;
    if (!next) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.append(next);
    // Modal: over everything, a sheet open included, and the only thing one can touch. Android's back closes it
    // first (closeOnBack.ts).
    openSheet(next);
    document.dispatchEvent(new Event('hortus:layers'));
    if (next.querySelector('[data-kind="level"], [data-kind="badge"]')) confetti();
    document.dispatchEvent(new CustomEvent('haptic', { detail: { cue: 'success', pattern: [10, 50, 20] } }));
    const button = next.querySelector('button')!;
    button.focus({ preventScroll: true });

    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        document.removeEventListener('keydown', onKey);
        next.classList.add('is-leaving');
        setTimeout(() => {
            if (next.open) next.close();
            next.remove();
            document.dispatchEvent(new Event('hortus:layers'));
            if (shown !== next) return; // its page was left meanwhile
            if (queue.length === 0) before?.focus({ preventScroll: true });
            showNext();
        }, CARD_LEAVE);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    // Escape, or Android's back (closeOnBack.ts sends « cancel »): the card leaves as with its button.
    next.addEventListener('cancel', (event) => {
        event.preventDefault();
        close();
    });
    button.addEventListener('click', close);
    next.addEventListener('click', (event) => event.target === next && close());
}
