import { Controller } from '@hotwired/stimulus';
import { postJson } from '../chess/ui/http.ts';

const SENT_KEY = 'hortus-web-push';

/**
 * The web app's notifications (Web Push, docs/iphone.md): on an iPhone, the site added to the Home Screen
 * (iOS 16.4+); on a computer, the browser.
 *
 * - In the layout (`register` value), on every page of a signed-in player who allowed them: gives the
 *   server the browser's subscription when it is new (src/Controller/NotificationController.php).
 * - In the profile (`meta` target): shown only where the browser can receive them (on an iPhone, not in
 *   Safari, only once installed). A tap asks for the right to notify (iOS asks only after a tap), then
 *   sends a test notification through the server, the whole way.
 *
 * The service worker (public/sw.js) shows the notifications and opens the game on a tap.
 */
export default class extends Controller {
    static targets = ['meta'];
    static values = { key: String, register: Boolean };

    declare readonly metaTarget: HTMLElement;
    declare readonly hasMetaTarget: boolean;
    declare readonly keyValue: string;
    declare readonly registerValue: boolean;

    connect(): void {
        if (!supported()) return;
        if (this.registerValue) {
            if (Notification.permission === 'granted') this.subscribe().catch(() => undefined); // the next page will try again
            return;
        }
        (this.element as HTMLElement).hidden = false;
        this.show();
        // Ready before the tap: iOS asks for the right to notify only during one.
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
    }

    async tap(event: Event): Promise<void> {
        event.preventDefault();
        if (!supported()) return;
        if (Notification.permission === 'denied') {
            this.say('Refusées : autorise Hortus Chess dans les réglages du téléphone (Notifications)');
            return;
        }
        if (Notification.permission !== 'granted') {
            const permission = await Notification.requestPermission();
            this.show();
            if (permission !== 'granted') return;
        }
        try {
            this.say('Envoi d’une notification de test…');
            await this.subscribe(true);
            await postJson('/api/notifications/test', {});
            this.say('Notification envoyée : elle arrive dans un instant');
        } catch (error) {
            this.say((error as Error).message);
        }
    }

    /** The browser's subscription with the push service, made if need be, given to the server when new. */
    private async subscribe(force = false): Promise<void> {
        const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        await navigator.serviceWorker.ready;
        let subscription = await registration.pushManager.getSubscription();
        // Made with another key (the server's changed): renewed.
        const key = subscription?.options.applicationServerKey;
        if (subscription && key && encode(key) !== this.keyValue) {
            await subscription.unsubscribe();
            subscription = null;
        }
        subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decode(this.keyValue) });
        const json = JSON.stringify(subscription.toJSON());
        if (!force && sessionStorage.getItem(SENT_KEY) === json) return;
        await postJson('/api/notifications/navigateur', subscription.toJSON());
        sessionStorage.setItem(SENT_KEY, json);
    }

    private show(): void {
        this.say({
            granted: 'Activées · toucher pour en recevoir une de test',
            denied: 'Refusées dans les réglages du téléphone',
            default: 'Désactivées · toucher pour les autoriser',
        }[Notification.permission]);
    }

    private say(text: string): void {
        if (this.hasMetaTarget) this.metaTarget.textContent = text;
    }
}

/** Notifications can come here: a service worker and Web Push (on an iPhone, only in the installed app). */
function supported(): boolean {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function decode(base64url: string): Uint8Array<ArrayBuffer> {
    const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function encode(key: ArrayBuffer): string {
    return btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
