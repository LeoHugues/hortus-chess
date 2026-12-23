/**
 * The sheets (<dialog>): opened here, and closed when their page is left.
 *
 * Turbo keeps a page left as it was, to show it again on « Retour ». A sheet still open came back with it, but dead:
 * a <dialog> marked open without being modal, over the board, its buttons without their controller, and opening it
 * again threw (`InvalidStateError`). So nothing is kept open: every sheet is closed just before the page is kept. What
 * lives over the page only for a moment (a celebration, confetti, a toast) carries `data-turbo-temporary`: Turbo takes
 * it out of the page kept.
 */

let installed = false;

/** Once, from app.js. */
export function closeSheetsOnLeave(): void {
    if (installed) return;
    installed = true;
    document.addEventListener('turbo:before-cache', () => {
        document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((dialog) => dialog.close());
    });
}

/**
 * Opens a sheet over the page; whether it is shown. Never throws: what follows (a game to save…) goes on even when
 * the player has already left the page, or when the sheet is open.
 */
export function openSheet(dialog: HTMLDialogElement): boolean {
    if (!dialog.isConnected) return false;
    if (dialog.open) {
        if (dialog.matches(':modal')) return true;
        dialog.close();
    }
    dialog.showModal();
    return true;
}
