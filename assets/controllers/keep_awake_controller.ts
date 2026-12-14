import { BridgeComponent } from '@hotwired/hotwire-native-bridge';

/**
 * The screen kept on while a board is shown (a game, a puzzle, a lesson, an analysis): one may think for a
 * long while without touching the phone, and it must neither dim nor lock meanwhile.
 *
 * In the layout, on every page: `on` says whether this page keeps the screen on (base.html.twig). In the
 * Android app, the page tells the bridge (android/…/ScreenComponent.kt), which sets the window's flag; in a
 * browser, the Screen Wake Lock API does it, taken again when the page comes back to the foreground (the
 * browser lets it go when the page is hidden).
 */
export default class extends BridgeComponent {
    static component = 'screen';
    static values = { on: Boolean };

    declare readonly onValue: boolean;
    private lock: WakeLockSentinel | null = null;
    private readonly onVisible = (): void => {
        if (document.visibilityState === 'visible') void this.acquire();
    };

    connect(): void {
        super.connect();
        if (this.enabled) {
            // Every page says it, so that a page without a board lets the screen sleep again.
            this.send('keepAwake', { on: this.onValue });
            return;
        }
        if (!this.onValue) return;
        void this.acquire();
        document.addEventListener('visibilitychange', this.onVisible);
    }

    disconnect(): void {
        document.removeEventListener('visibilitychange', this.onVisible);
        void this.lock?.release().catch(() => undefined);
        this.lock = null;
        super.disconnect();
    }

    private async acquire(): Promise<void> {
        if (!('wakeLock' in navigator) || (this.lock && !this.lock.released)) return;
        try {
            this.lock = await navigator.wakeLock.request('screen');
        } catch {
            // Refused (battery saver, page hidden): the screen sleeps as usual.
        }
    }
}
