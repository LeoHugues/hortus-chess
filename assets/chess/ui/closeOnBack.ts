import { isNativeApp, sendNative } from './bridge.ts';

/**
 * Android's back, in the app, closes what is open over the page before it takes the screen away: a sheet (a
 * <dialog>: the game's options, the planned moves, the chat, a result, a player…) or a celebration card. The app
 * knew nothing of them: back left the whole screen from under the sheet.
 *
 * The page tells the app whether something is open (android/…/NavigationComponent.kt). On back, the app asks it to
 * close the one on top (`hortus:back`), as Escape does in a browser: a sheet may hold back (the planned moves ask
 * before dropping a change). Nothing open after all: the app goes back itself (`pass`).
 */

/** The sheets open, in the order they opened: the last one is on top. */
const opened: HTMLDialogElement[] = [];
let reported = false;

/** Once, from app.js. */
export function closeOnBack(): void {
    if (!isNativeApp()) return;
    new MutationObserver((records) => {
        for (const { target } of records) {
            if (!(target instanceof HTMLDialogElement)) continue;
            const at = opened.indexOf(target);
            if (at >= 0) opened.splice(at, 1);
            if (target.open) opened.push(target);
        }
        report();
    }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['open'] });
    // A celebration comes and goes (Celebration.ts); a new page has none of the last one's sheets.
    document.addEventListener('hortus:layers', report);
    document.addEventListener('turbo:load', report);
    document.addEventListener('turbo:render', report);
    document.addEventListener('hortus:back', () => {
        if (!closeTop()) sendNative('navigation', 'pass');
    });
}

function topSheet(): HTMLDialogElement | null {
    for (let i = opened.length - 1; i >= 0; i--) {
        const dialog = opened[i]!;
        if (dialog.open && dialog.isConnected) return dialog;
    }
    return document.querySelector<HTMLDialogElement>('dialog[open]');
}

function celebration(): Element | null {
    return document.querySelector('.celebration:not(.is-leaving)');
}

function closeTop(): boolean {
    const sheet = topSheet();
    if (sheet) {
        if (sheet.dispatchEvent(new Event('cancel', { cancelable: true }))) sheet.close();
        return true;
    }
    if (celebration()) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        return true;
    }
    return false;
}

function report(): void {
    const open = topSheet() !== null || celebration() !== null;
    if (open === reported) return;
    reported = open;
    sendNative('navigation', 'layers', { open });
}
