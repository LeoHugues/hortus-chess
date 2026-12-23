import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const renderPage = vi.fn(async () => {});
vi.mock('@hotwired/turbo', () => ({
    PageSnapshot: { fromHTMLString: (html: string) => html },
    session: { view: { renderPage }, navigator: { currentVisit: null } },
    visit: vi.fn(),
}));

/** The app's five tabs are five pages, all « visible » for Android: only the one shown may ask the server. */
describe('A page behind another tab', () => {
    const document = Object.assign(new EventTarget(), {
        visibilityState: 'visible',
        body: { dataset: { fresh: 'live' } },
        documentElement: {},
        activeElement: null,
        querySelector: () => null,
        querySelectorAll: () => [],
    });
    const location = { pathname: '/', search: '', hash: '', href: 'https://hortus.test/', origin: 'https://hortus.test' };
    const page = Object.assign(new EventTarget(), { location, setInterval: vi.fn(), setTimeout, clearTimeout, hortusAside: false });
    const ask = vi.fn(async () => ({ ok: true, redirected: false, text: async () => '<html></html>' }));
    const settle = () => vi.advanceTimersByTimeAsync(10);
    const show = (aside: boolean): void => {
        page.hortusAside = aside;
        document.dispatchEvent(new Event('hortus:tab'));
    };

    beforeEach(async () => {
        vi.useFakeTimers({ now: 1_000_000 });
        vi.stubGlobal('document', document);
        vi.stubGlobal('window', page);
        vi.stubGlobal('location', location);
        vi.stubGlobal('navigator', {});
        for (const field of ['HTMLTextAreaElement', 'HTMLInputElement']) vi.stubGlobal(field, class {});
        vi.stubGlobal('fetch', ask);
        (await import('../../assets/chess/ui/freshness.ts')).keepPagesFresh();
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('asks nothing when the app comes back, and catches up once shown', async () => {
        show(true);
        document.visibilityState = 'hidden';
        document.dispatchEvent(new Event('visibilitychange'));
        await vi.advanceTimersByTimeAsync(5_000);
        document.visibilityState = 'visible';
        document.dispatchEvent(new Event('visibilitychange'));
        await settle();
        expect(ask).not.toHaveBeenCalled();

        show(false);
        await settle();
        expect(ask).toHaveBeenCalledTimes(1);

        // Shown again at once: it is up to date.
        show(true);
        show(false);
        await settle();
        expect(ask).toHaveBeenCalledTimes(1);
    });
});
