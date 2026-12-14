import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';

/**
 * Reloads the page when one comes back to it (from another tab or app): after adding the passkey at the
 * identity provider, the invitation's steps show it done.
 */
export default class extends Controller<HTMLElement> {
    private readonly onVisible = (): void => {
        if (document.visibilityState === 'visible') visit(window.location.href, { action: 'replace' });
    };

    connect(): void {
        document.addEventListener('visibilitychange', this.onVisible);
    }

    disconnect(): void {
        document.removeEventListener('visibilitychange', this.onVisible);
    }
}
