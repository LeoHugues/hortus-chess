/**
 * Two things any part of the app may want to know, told as events on the document:
 *
 * - `hortus:return`: the player is back after a while away (another app, the phone locked). What was held open
 *   meanwhile (a stream from Lichess) is to be taken as dead: the phone cuts it without saying so.
 * - `hortus:news`: something changed for the player (a notice arrived, a move was sent from the page just
 *   left): the page shown may be out of date. The Android app says it too (android/…/MainActivity.kt).
 *
 * Both are told or heard by chess/ui/freshness.ts, which brings the pages up to date.
 */
export const RETURN = 'hortus:return';
export const NEWS = 'hortus:news';

export function tellNews(): void {
    document.dispatchEvent(new Event(NEWS));
}

/**
 * Runs something that changes the player's games or progress. If they left the page before it was done (a move
 * sent, then « Retour » at once), the page they are on was drawn too early: it is told.
 */
export async function tellIfLeft<T>(action: Promise<T>): Promise<T> {
    const from = window.location.pathname;
    const result = await action;
    if (window.location.pathname !== from) tellNews();
    return result;
}
