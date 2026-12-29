import { PageSnapshot, session, visit } from '@hotwired/turbo';
import { NEWS, RETURN, tellNews } from './news.ts';

/**
 * Pages that stay true to the server.
 *
 * Turbo shows a page one comes back to from its snapshot, without asking the server: the game just played was
 * still lit as if it were the player's turn, the challenge answered was still there. And nothing at all was
 * asked when the app came back to the foreground. So the pages that show such things say so
 * (`<body data-fresh>`, block « fresh » of base.html.twig), and are asked for again behind the one shown,
 * then morphed in place (no flash, the scroll kept):
 *
 * - `return`: on coming back to the page, or to the app; when something new is told (chess/ui/news.ts);
 * - `live`: the same, and every 45 seconds while it is on screen.
 *
 * In the Android app, each tab has its own page, and Android says they are all on screen. The app tells which one is
 * (`hortus:tab`, android/…/MainActivity.kt): the others ask nothing, and catch up when their tab is shown.
 *
 * Boards being played are never touched: their controllers catch up by themselves (`hortus:return`).
 *
 * A visit that gets no answer is given up too, instead of loading forever.
 */
const AWAY = 1_500; // hidden for less: the app was not really left
const EVERY = 45_000;
const STALE = 10_000; // a tab shown again after less than that is left as it is
const PATIENCE = 25_000; // a page never takes that long: the network is gone
const STUCK = 6_000; // back in the app, what was loading before gets this long to finish

let installed = false;
let hiddenAt: number | null = null;
let fromSnapshot = false;
let lastFresh = 0;
let running: AbortController | null = null;
/** Behind another tab: the app came back to the foreground, or something new was told, meanwhile. */
let cameBack = false;
let missed = false;

/** Listens to Turbo, to the page's visibility and to the news (app.js, once). */
export function keepPagesFresh(): void {
    if (installed) return;
    installed = true;
    lastFresh = Date.now();

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            hiddenAt = Date.now();
            return;
        }
        const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
        hiddenAt = null;
        if (away >= AWAY) comeBack();
    });
    // A browser's own « back » to the app, from another site.
    window.addEventListener('pageshow', (event) => {
        if (event.persisted) comeBack();
    });
    window.addEventListener('online', () => void refreshPage());
    document.addEventListener(NEWS, () => void refreshPage());
    document.addEventListener('hortus:tab', () => {
        if (isAside()) return;
        const stale = missed || Date.now() - lastFresh >= STALE;
        missed = false;
        if (cameBack) comeBack();
        else if (stale) void refreshPage();
    });
    // A notification arrived while the app is open (public/sw.js).
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', (event) => {
            if ((event.data as { type?: string } | null)?.type === NEWS) tellNews();
        });
    }

    document.addEventListener('turbo:visit', (event) => {
        giveUp();
        fromSnapshot = (event as CustomEvent<{ action: string }>).detail.action === 'restore';
    });
    document.addEventListener('turbo:submit-start', giveUp);
    document.addEventListener('turbo:before-fetch-request', (event) => {
        const options = (event as CustomEvent<{ fetchOptions: RequestInit }>).detail.fetchOptions;
        // The page itself is asked for: no need to do it again.
        if (event.target === document.documentElement) fromSnapshot = false;
        if (String(options.method ?? 'GET').toUpperCase() === 'GET') options.signal = withPatience(options.signal ?? null);
    });
    document.addEventListener('turbo:load', () => {
        if (fromSnapshot) {
            fromSnapshot = false;
            void refreshPage();
        } else {
            lastFresh = Date.now();
        }
    });

    // What the page's own controllers wrote (the coach's words, a row's state) is not the server's to undo, as long as it is
    // still about the same thing: the value of data-keep says which (another coach takes the place of the one who spoke).
    document.addEventListener('turbo:before-morph-element', (event) => {
        const { newElement } = (event as CustomEvent<{ newElement?: Element }>).detail;
        const kept = (event.target as Element).getAttribute('data-keep');
        if (newElement && kept !== null && kept === newElement.getAttribute('data-keep')) event.preventDefault();
    });

    window.setInterval(() => {
        if (document.body.dataset.fresh === 'live' && Date.now() - lastFresh >= EVERY) void refreshPage();
    }, 5_000);
}

/**
 * The page asked for again behind the one shown, and morphed in place. Nothing is said when it fails; the
 * answer tells whether the page is up to date. [asked]: by the player themselves (chess/ui/PullToRefresh.ts),
 * even with a form begun.
 */
export async function refreshPage(asked = false): Promise<boolean> {
    if (!document.body.dataset.fresh || document.visibilityState === 'hidden' || (!asked && (isBusy() || shownAddress() === ''))) return false;
    if (isAside()) {
        missed = true;
        return false;
    }
    giveUp();
    const request = new AbortController();
    running = request;
    lastFresh = Date.now();
    const address = pageAddress();
    try {
        const response = await fetch(shownAddress() || address, {
            headers: { Accept: 'text/html, application/xhtml+xml' },
            credentials: 'same-origin',
            signal: withPatience(request.signal),
        });
        const html = await response.text();
        // Meanwhile the player went elsewhere, or started something here.
        if (request.signal.aborted || address !== pageAddress()) return true;
        if (!asked && isBusy()) return false;
        if (response.redirected && new URL(response.url).pathname !== window.location.pathname) {
            // Signed out, most often: the page the server wants instead.
            visit(response.url, { action: 'replace' });
        } else if (response.ok) {
            // Without a visit, for Turbo, a page rendered is the same one refreshed: it morphs it.
            await session.view.renderPage(PageSnapshot.fromHTMLString(html));
        } else {
            return false;
        }
        return true;
    } catch {
        // Left for another page, or asked again meanwhile: nothing failed.
        if (request.signal.aborted) return true;
        // No network, no answer: the page stays as it is, the next occasion will do.
        return false;
    } finally {
        if (running === request) running = null;
    }
}

/** On a tab of the Android app that is not the one shown. */
function isAside(): boolean {
    return (window as unknown as { hortusAside?: boolean }).hortusAside === true;
}

function comeBack(): void {
    cameBack = isAside();
    if (cameBack) return;
    document.dispatchEvent(new Event(RETURN));
    const stuck = session.navigator.currentVisit;
    if (!stuck) {
        void refreshPage();
        return;
    }
    // A page was loading when the app was left: its connection is likely dead. A moment, then again.
    window.setTimeout(() => {
        if (session.navigator.currentVisit !== stuck) return;
        visit(stuck.location.href, { action: stuck.action === 'advance' ? 'advance' : 'replace' });
    }, STUCK);
}

function giveUp(): void {
    running?.abort();
    running = null;
}

function pageAddress(): string {
    return window.location.pathname + window.location.search;
}

/**
 * A list that went on as it was read (templates/games/_page.html.twig) says at which address it is whole: the page's
 * own would cut it under the player. Empty when it is too long to be read again.
 */
function shownAddress(): string | null {
    return document.querySelector<HTMLElement>('[data-refresh-address]')?.dataset.refreshAddress ?? null;
}

/** The player is in the middle of something: a page loading, a form sent or being filled, a sheet open. */
function isBusy(): boolean {
    if (document.querySelector('html[aria-busy="true"], form[aria-busy="true"], dialog[open]')) return true;
    const field = document.activeElement;
    if (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && !['radio', 'checkbox', 'submit', 'button'].includes(field.type))) return true;
    return [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('form :is(input, textarea, select)')].some(isFilled);
}

function isFilled(field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): boolean {
    if (field instanceof HTMLSelectElement) return [...field.options].some((option) => option.selected !== option.defaultSelected) && field.selectedIndex > 0;
    if (field.type === 'hidden') return false;
    if (field instanceof HTMLInputElement && ['radio', 'checkbox'].includes(field.type)) return field.checked !== field.defaultChecked;
    return field.value !== field.defaultValue;
}

/** The signal, also aborted after a while without an answer (as a network failure, which Turbo then shows). */
function withPatience(signal: AbortSignal | null): AbortSignal | null {
    if (typeof AbortSignal.timeout !== 'function') return signal;
    const timeout = AbortSignal.timeout(PATIENCE);
    if (!signal) return timeout;
    return typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : signal;
}
