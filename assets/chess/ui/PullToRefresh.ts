import type { CoachName } from '../domain/coach/Voice.ts';
import { refreshPage } from './freshness.ts';
import { feedback, playerSettings } from './page.ts';
import { toast } from './Toast.ts';

/**
 * « Tirer pour rafraîchir », drawn by the app itself, the same on Android and on an iPhone: a pawn comes down
 * with the finger, rocking; pulled far enough, it takes on the look of the player's coach, Michel's cap or Véra's bun:
 * let go, and the page is asked for again while the pawn sways from side to side.
 *
 * Only on the pages that can be out of date (`<body data-fresh>`, chess/ui/freshness.ts), from their very top.
 * Never on a screen where one plays, nor in a sheet. The Android app's own arrow is off
 * (src/Native/NativeConfiguration.php).
 */

/** How far the finger goes before the pull counts (px), and before it is taken for a pull at all. */
const ENOUGH = 120;
const SLOP = 8;
/** How far down the pawn comes at most, whatever the finger does. */
const REACH = 96;
/** The sway is seen for at least that long, even when the server answers at once. */
const SWAY = 700;
const LEAVE = 260;

/** What falls on the pawn's head, as each coach wears it (templates/_ui/michel.html.twig, vera.html.twig). */
const WORN: Readonly<Record<CoachName, string>> = {
    michel: `<svg viewBox="24 17 76 38" aria-hidden="true">
<path d="M27.5 47.5C26 32 41 20.5 61 20.5S96.5 30 95.5 44.5c-.1 1.8-1.3 3-3.1 3.1L30.6 50c-1.6 0-3-1-3.1-2.5z" fill="#8E5F3E"/>
<path d="M95.5 44.5c-.1 1.8-1.3 3-3.1 3.1L30.6 50c-1.6 0-3-1-3.1-2.5-.2-2.4 0-4.6.4-6.7 21 3 44 2.6 67.2-2.5.4 1.6.5 3.3.4 5.2z" fill="#7A4F31"/>
<path d="M38 30.5c5.5-5 13-7.6 21.5-7.8-6.4 2.7-11.7 6.6-15.3 11.6-2.2 3-6.2.2-6.2-3.8z" fill="#A6744F"/>
<path d="M61 21.5c-1.2 7.4-1.4 14.4-.6 21.4M61 21.5c8.4 4.3 13.8 11.4 15.4 20.3" stroke="#74492D" stroke-width="1.5" stroke-linecap="round" fill="none"/>
<circle cx="61" cy="21.3" r="2.6" fill="#6A4128"/>
<path d="M27.6 49.4c19.5-6.4 46.2-7 66.6-1.6 2.6.7 2.8 4.1.2 4.8-21.8 4.4-44.7 4.4-66.1 1.1-2.6-.4-3.1-3.5-.7-4.3z" fill="#6A4128"/>
</svg>`,
    vera: `<svg viewBox="30 8 62 31" aria-hidden="true">
<circle cx="60.5" cy="24" r="11.6" fill="#7A3F2C"/>
<path d="M51.8 19.7c2.7-5.4 9.7-7.4 15.3-4-6.1-.4-10.9 2.2-13.6 7.3-1.2 1.7-2.6-.4-1.7-3.3z" fill="#A25F46"/>
<path d="M71.5 20.6c1.9 7.3-2.6 14.1-10.1 15 4.9-2.6 8.2-7.4 10.1-15z" fill="#57291C"/>
<g transform="translate(0 2) rotate(-20 60.5 22)"><path d="M36.5 19.5h9.5v5h-9.5zM75 19.5h9.5v5H75z" fill="#F2B93B"/><path d="M36.5 22h9.5v2.5h-9.5zM75 22h9.5v2.5H75z" fill="#D89A24"/>
<path d="M84.5 19.5l7 2.5-7 2.5z" fill="#F3DDBB"/><path d="M89.3 21.2l2.2.8-2.2.8z" fill="#3B2A26"/><path d="M33 19.5h3.5v5H33a1.6 1.6 0 0 1-1.6-1.6v-1.8a1.6 1.6 0 0 1 1.6-1.6z" fill="#EE8B73"/></g>
</svg>`,
};

let installed = false;

/** Listens to the finger at the top of the pages (app.js, once). */
export function installPullToRefresh(): void {
    if (installed) return;
    installed = true;

    let start: { x: number; y: number } | null = null;
    let token: HTMLElement | null = null;
    let ready = false;
    let refreshing = false;

    const follow = (event: TouchEvent): void => {
        const touch = event.touches[0];
        if (!start || !touch || event.touches.length > 1) {
            letGo(false);
            return;
        }
        const down = touch.clientY - start.y;
        if (!token) {
            if (Math.abs(down) < SLOP && Math.abs(touch.clientX - start.x) < SLOP) return;
            // Up, or sideways (a row of cards), or the page is scrolling already: not a pull.
            if (down <= 0 || Math.abs(touch.clientX - start.x) > down || window.scrollY > 0 || !event.cancelable) {
                letGo(false);
                return;
            }
            token = draw();
        }
        // The page stays where it is: no bounce of the browser's own under the pawn.
        if (event.cancelable) event.preventDefault();
        const pulled = Math.max(0, down - SLOP);
        // It comes down with the finger, then resists more and more.
        const y = REACH * (1 - Math.exp(-pulled / 90));
        token.style.setProperty('--pull-y', `${y.toFixed(1)}px`);
        token.style.setProperty('--pull-lean', `${(Math.sin(pulled / 26) * 11).toFixed(1)}deg`);
        token.style.setProperty('--pull-seen', Math.min(1, pulled / 40).toFixed(2));
        if (pulled >= ENOUGH !== ready) {
            ready = !ready;
            token.classList.toggle('is-ready', ready);
            feedback().play(ready ? 'select' : 'tick');
        }
    };

    const letGo = (asked = true): void => {
        window.removeEventListener('touchmove', follow);
        window.removeEventListener('touchend', onEnd);
        window.removeEventListener('touchcancel', onCancel);
        start = null;
        const shown = token;
        const wanted = asked && ready;
        token = null;
        ready = false;
        if (!shown) return;
        if (!wanted) {
            leave(shown);
            return;
        }
        refreshing = true;
        shown.classList.add('is-refreshing');
        void Promise.all([refreshPage(true), new Promise((resolve) => setTimeout(resolve, SWAY))]).then(([done]) => {
            refreshing = false;
            leave(shown);
            if (done) feedback().play('tick');
            else toast('La page n’a pas pu être mise à jour : vérifie ta connexion.', 'error');
        });
    };
    const onEnd = (): void => letGo();
    const onCancel = (): void => letGo(false);

    document.addEventListener('touchstart', (event) => {
        const touch = event.touches[0];
        if (!touch || event.touches.length > 1 || refreshing || !canPull(event.target)) return;
        start = { x: touch.clientX, y: touch.clientY };
        // Only for the length of this touch: a listener that may stop the scroll slows every page down.
        window.addEventListener('touchmove', follow, { passive: false });
        window.addEventListener('touchend', onEnd);
        window.addEventListener('touchcancel', onCancel);
    }, { passive: true });
}

function canPull(target: EventTarget | null): boolean {
    if (window.scrollY > 0 || !document.body.dataset.fresh || document.body.classList.contains('is-screen')) return false;
    if (!(target instanceof Element) || document.querySelector('dialog[open]')) return false;
    if (target.closest('.cg-wrap, input[type=range], textarea, dialog, .celebration')) return false;
    // A list scrolled on its own inside the page goes up first.
    for (let parent: Element | null = target; parent && parent !== document.body; parent = parent.parentElement) {
        if (parent.scrollTop > 0) return false;
    }
    return true;
}

/** Outside the body: the page refreshed replaces it, the pawn stays. */
function draw(): HTMLElement {
    document.querySelectorAll('.pull').forEach((old) => old.remove());
    const token = document.createElement('div');
    token.className = 'pull';
    token.setAttribute('aria-hidden', 'true');
    token.innerHTML = `<span class="pull-piece"><span class="pull-pawn"></span><span class="pull-cap">${WORN[playerSettings().coach]}</span></span>`;
    document.documentElement.append(token);
    return token;
}

function leave(token: HTMLElement): void {
    token.classList.add('is-leaving');
    setTimeout(() => token.remove(), LEAVE);
}
