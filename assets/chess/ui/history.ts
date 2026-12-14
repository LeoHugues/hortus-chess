/**
 * Coming back to a page as one left it (the « Retour » button, Android's back, the browser's).
 *
 * Turbo restores a page from its snapshot, but the Stimulus controllers start afresh: the tab chosen, the move
 * being looked at, would be lost. Each page notes such a state here (sessionStorage, per address) and takes it
 * back when the visit is a return. In the Android app, the native back is also a return (a "restore" visit),
 * and the address it knows is the one the page was opened at: a hash written since is unknown to it, hence
 * the notes rather than the address.
 */
let lastAction: string | null = null;
let installed = false;

/** Listens to Turbo's visits (app.js, once). */
export function trackVisits(): void {
    if (installed) return;
    installed = true;
    document.addEventListener('turbo:visit', (event) => {
        lastAction = (event as CustomEvent<{ action: string }>).detail.action;
    });
}

/** The page shown is one the player comes back to (back button, Android's back), not a new visit. */
export function isReturning(): boolean {
    return lastAction === 'restore';
}

/** The page's address, to note its state under: read it on connect (on disconnect, Turbo shows the next one's). */
export function pageAddress(): string {
    return `${window.location.pathname}${window.location.search}`;
}

function key(name: string, address: string): string {
    return `hortus-page:${address}:${name}`;
}

export function remember(name: string, value: unknown, address = pageAddress()): void {
    try {
        sessionStorage.setItem(key(name, address), JSON.stringify(value));
    } catch {
        // Private browsing, storage full: the page simply starts afresh next time.
    }
}

export function recall<T>(name: string, address = pageAddress()): T | null {
    try {
        const raw = sessionStorage.getItem(key(name, address));
        return raw === null ? null : (JSON.parse(raw) as T);
    } catch {
        return null;
    }
}

/**
 * « Retour » : back to the page before when there is one in the app (the history Turbo keeps), else to the
 * link's own address (a page opened from a notification, or from outside).
 */
export function canGoBack(): boolean {
    const state = history.state as { turbo?: { restorationIndex?: number } } | null;
    return (state?.turbo?.restorationIndex ?? 0) > 0;
}
