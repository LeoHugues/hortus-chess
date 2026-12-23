/**
 * The code of the boards comes when a page asks for it (controllers marked « stimulusFetch: 'lazy' »), not with the
 * first page: without a bundler, each module is a request, and the page only came alive once it had them all.
 *
 * A request may fail (a tunnel, a phone waking up): asked for again, then the page is loaded anew, once. The page
 * whose first modules are missing does the same (templates/base.html.twig).
 */
type Loader = () => Promise<{ default: unknown }>;

const PAUSES = [400, 1500];
const RELOADED = 'hortus:reloaded';
const FETCHED = 'hortus:modules';

/** The loaders of the controllers, that do not give up at the first failure. */
export function sturdy(loaders: Record<string, Loader>, wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); })): Record<string, Loader> {
    return Object.fromEntries(Object.entries(loaders).map(([name, load]) => [name, async () => {
        for (const pause of PAUSES) {
            try {
                return await load();
            } catch {
                await wait(pause);
            }
        }
        try {
            return await load();
        } catch (error) {
            reloadOnce();
            throw error;
        }
    }]));
}

/** Loads the page anew, unless that has just been done, or there is no network to do it with. */
export function reloadOnce(): void {
    if (!navigator.onLine) return;
    try {
        if (Date.now() - Number(sessionStorage.getItem(RELOADED)) < 60_000) return;
        sessionStorage.setItem(RELOADED, String(Date.now()));
    } catch {
        return; // no memory of it: it could go on for ever
    }
    window.location.reload();
}

/**
 * Once the page is there and nothing else is going on, brings the other modules into the browser's cache: the first
 * board opened then finds them. Only fetched, not run; once per version of the app.
 */
export function fetchTheRest(): void {
    // One page at a time: the Android app has five of them, one per tab.
    const alone = () => (navigator.locks ? navigator.locks.request('hortus:modules', fetchAll) : fetchAll());
    const start = () => window.setTimeout(() => { void alone(); }, 2500);
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
}

async function fetchAll(): Promise<void> {
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const map = document.querySelector('script[type="importmap"]')?.textContent;
    if (saving || !map) return;
    try {
        const urls = [...new Set(Object.values((JSON.parse(map) as { imports: Record<string, string> }).imports))].filter((url) => url.endsWith('.js'));
        const version = urls.join('|').split('').reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) | 0, 7).toString(36);
        if (localStorage.getItem(FETCHED) === version) return;
        // A few at a time: the player's own requests go first.
        for (let i = 0; i < urls.length; i += 4) {
            await Promise.all(urls.slice(i, i + 4).map(async (url) => { await (await fetch(url, { priority: 'low' } as RequestInit)).arrayBuffer(); }));
        }
        localStorage.setItem(FETCHED, version);
    } catch {
        // Another time: the modules are asked for when they are needed anyway.
    }
}
