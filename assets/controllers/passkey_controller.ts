import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';

/** How long the provider's window is watched: a passkey takes a minute, not a quarter of an hour. */
const WATCH_FOR_MS = 15 * 60 * 1000;
/** The provider shows its "passkey added" for a moment: the window stays open that long. */
const SUCCESS_SHOWN_MS = 1200;

/**
 * The invitation's passkey step. The identity provider cannot send the friend back once the passkey is
 * added (it always ends on its own account page), so its page opens in a window of this page's own: this
 * page asks the server whether the passkey is there yet and, once it is, closes that window, which brings
 * the friend back here, on the next step. Without such a window (blocked, or in an app's web view), the
 * link opens as usual, and the page reloads when one comes back to it.
 */
export default class extends Controller<HTMLElement> {
    static values = { statusUrl: String, interval: { type: Number, default: 2000 } };

    declare readonly statusUrlValue: string;
    declare readonly intervalValue: number;

    private popup: Window | null = null;
    private timer: number | null = null;
    private until = 0;

    private readonly onVisible = (): void => {
        if (document.visibilityState !== 'visible') return;
        // While watching, a look is enough: a reload would lose the window.
        if (this.popup) void this.check();
        else this.reload();
    };

    connect(): void {
        document.addEventListener('visibilitychange', this.onVisible);
    }

    disconnect(): void {
        document.removeEventListener('visibilitychange', this.onVisible);
        this.stop();
    }

    open(event: Event): void {
        const link = event.currentTarget as HTMLAnchorElement;
        // Not "noopener": the window must stay this page's, for it to close it (the provider is our own).
        const popup = window.open(link.href, 'hortus-passkey');
        if (!popup) return;
        event.preventDefault();
        this.popup = popup;
        this.until = Date.now() + WATCH_FOR_MS;
        this.stop();
        this.timer = window.setInterval(() => void this.check(), this.intervalValue);
    }

    private async check(): Promise<void> {
        if (!this.popup) return;
        // Closed by the friend, or watched long enough: the page shows where things are.
        if (this.popup.closed || Date.now() > this.until) {
            this.done(false);
            return;
        }
        try {
            const response = await fetch(this.statusUrlValue, { headers: { Accept: 'application/json' } });
            if (!response.ok) return;
            const { passkey } = (await response.json()) as { passkey: boolean | null };
            if (passkey === true) this.done(true);
        } catch {
            // The next look will tell.
        }
    }

    private done(added: boolean): void {
        const popup = this.popup;
        this.popup = null;
        this.stop();
        if (added && popup && !popup.closed) {
            window.setTimeout(() => {
                popup.close();
                this.reload();
            }, SUCCESS_SHOWN_MS);
            return;
        }
        this.reload();
    }

    private stop(): void {
        if (this.timer !== null) window.clearInterval(this.timer);
        this.timer = null;
    }

    private reload(): void {
        visit(window.location.href, { action: 'replace' });
    }
}
