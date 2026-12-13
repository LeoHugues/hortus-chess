import { BridgeComponent } from '@hotwired/hotwire-native-bridge';

interface Reply {
    data?: { version?: string; status?: string; latest?: string };
}

/**
 * « Appli Android » in the profile (Hotwire Native bridge, android/…/UpdateComponent.kt): the version
 * running, and a tap looks for a newer one at once. An app too old to know this component keeps the row
 * as it is: a link to download the latest build.
 */
export default class extends BridgeComponent {
    static component = 'update';
    static targets = ['meta'];

    declare readonly metaTarget: HTMLElement;
    private version = '';

    connect(): void {
        super.connect();
        this.version = this.metaTarget.dataset.version ?? '';
        if (!this.enabled) return;
        this.send('version', {}, (message) => {
            this.version = (message as Reply).data?.version ?? this.version;
            this.say('Rechercher une mise à jour');
        });
    }

    check(event: Event): void {
        if (!this.enabled) return; // the link downloads the latest build
        event.preventDefault();
        this.say('Recherche en cours…');
        this.send('check', {}, (message) => {
            const { status, latest } = (message as Reply).data ?? {};
            this.say({
                latest: 'C’est la dernière version',
                installing: `Installation de la version ${latest ?? ''}…`,
                offered: `Version ${latest ?? ''} prête à installer`, // builds before 1.0.71
                busy: 'Recherche déjà en cours…',
                failed: 'Recherche impossible : réessaie plus tard',
            }[status ?? ''] ?? 'Rechercher une mise à jour');
        });
    }

    private say(text: string): void {
        this.metaTarget.textContent = this.version ? `Version ${this.version} · ${text}` : text;
    }
}
