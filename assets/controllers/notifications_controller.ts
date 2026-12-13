import { BridgeComponent } from '@hotwired/hotwire-native-bridge';
import { postJson } from '../chess/ui/http.ts';

interface Reply {
    data?: { granted?: boolean; token?: string };
}

const SENT_KEY = 'hortus-push-token';

/**
 * The phone's notifications (Hotwire Native bridge, android/…/NotificationsComponent.kt).
 *
 * - In the layout (`register` value), on every page of a signed-in player: the app asks once for the
 *   right to notify, then gives its Firebase token, sent to the server when it is new
 *   (src/Controller/NotificationController.php).
 * - In the profile (`meta` target): whether notifications are allowed; a tap asks for them, or sends a
 *   test notification through the server, the whole way.
 *
 * In a browser, or an app too old to know the component, nothing happens.
 */
export default class extends BridgeComponent {
    static component = 'notifications';
    static targets = ['meta'];
    static values = { register: Boolean };

    declare readonly metaTarget: HTMLElement;
    declare readonly hasMetaTarget: boolean;
    declare readonly registerValue: boolean;
    private granted = false;
    private readonly refresh = (): void => {
        if (document.visibilityState === 'visible') this.status();
    };

    connect(): void {
        super.connect();
        if (!this.enabled) return;
        if (this.registerValue) this.register();
        if (this.hasMetaTarget) {
            this.status();
            // Back from the phone's settings: allowed meanwhile?
            document.addEventListener('visibilitychange', this.refresh);
        }
    }

    disconnect(): void {
        document.removeEventListener('visibilitychange', this.refresh);
        super.disconnect();
    }

    tap(event: Event): void {
        event.preventDefault();
        if (!this.enabled) return;
        if (!this.granted) {
            this.send('allow', {}, (message) => {
                this.show((message as Reply).data?.granted ?? false);
                if (this.granted) this.register();
            });
            return;
        }
        this.say('Envoi d’une notification de test…');
        postJson<{ sent?: number }>('/api/notifications/test', {})
            .then(() => this.say('Notification envoyée : elle arrive dans un instant'))
            .catch((error: Error) => this.say(error.message));
    }

    /** The app asks for the right to notify the first time, then gives its token. */
    private register(): void {
        this.send('register', {}, (message) => {
            const token = (message as Reply).data?.token;
            if (!token || sessionStorage.getItem(SENT_KEY) === token) return;
            postJson('/api/notifications/appareil', { token })
                .then(() => sessionStorage.setItem(SENT_KEY, token))
                .catch(() => undefined); // the next page will try again
        });
    }

    private status(): void {
        this.send('status', {}, (message) => this.show((message as Reply).data?.granted ?? false));
    }

    private show(granted: boolean): void {
        this.granted = granted;
        this.say(granted ? 'Activées · toucher pour en recevoir une de test' : 'Désactivées · toucher pour les autoriser');
    }

    private say(text: string): void {
        if (this.hasMetaTarget) this.metaTarget.textContent = text;
    }
}
