import { Controller } from '@hotwired/stimulus';

const AHEAD = 600; // px before the end of the list: the rest is there before one arrives
const PATIENCE = 15_000;

/**
 * A long list that goes on by itself (templates/games/_page.html.twig): its last row is a link to what follows,
 * followed when it comes near the screen. The answer takes its place: more rows, and the next link if any.
 * Without an answer the link says so, and a tap tries again.
 */
export default class extends Controller<HTMLElement> {
    static targets = ['next'];

    private observer: IntersectionObserver | null = null;
    private request: AbortController | null = null;

    disconnect(): void {
        this.observer?.disconnect();
        this.observer = null;
        this.request?.abort();
        this.request = null;
    }

    nextTargetConnected(next: HTMLAnchorElement): void {
        // From Turbo's cache, perhaps: kept while it was loading.
        delete next.dataset.state;
        this.observer ??= new IntersectionObserver((entries) => {
            const near = entries.find((entry) => entry.isIntersecting);
            if (near) void this.follow(near.target as HTMLAnchorElement);
        }, { rootMargin: `0px 0px ${AHEAD}px` });
        this.observer.observe(next);
    }

    nextTargetDisconnected(next: HTMLAnchorElement): void {
        this.observer?.unobserve(next);
    }

    load(event: Event): void {
        event.preventDefault();
        void this.follow(event.currentTarget as HTMLAnchorElement);
    }

    private async follow(next: HTMLAnchorElement): Promise<void> {
        if (next.dataset.state === 'loading') return;
        next.dataset.state = 'loading';
        this.observer?.unobserve(next);
        const request = new AbortController();
        this.request = request;
        const tooLong = window.setTimeout(() => request.abort(), PATIENCE);
        try {
            const response = await fetch(next.dataset.url ?? next.href, { headers: { Accept: 'text/html' }, credentials: 'same-origin', signal: request.signal });
            // Signed out: the page itself will lead to the sign-in.
            if (!response.ok || response.redirected) throw new Error(`Le serveur a répondu ${response.status}.`);
            const rows = document.createElement('template');
            rows.innerHTML = await response.text();
            if (next.isConnected) next.replaceWith(rows.content);
        } catch {
            next.dataset.state = 'failed';
        } finally {
            window.clearTimeout(tooLong);
            if (this.request === request) this.request = null;
        }
    }
}
