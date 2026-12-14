import { BridgeComponent } from '@hotwired/hotwire-native-bridge';
import { toast } from '../chess/ui/Toast.ts';

/**
 * Shares a link (an invitation): the phone's share sheet in the Android app (Hotwire Native bridge,
 * android/…/ShareComponent.kt), the browser's where it has one, otherwise the link is copied.
 */
export default class extends BridgeComponent {
    static component = 'share';
    static values = { url: String, text: String };

    declare readonly urlValue: string;
    declare readonly textValue: string;

    share(event: Event): void {
        event.preventDefault();
        const text = this.textValue ? `${this.textValue}\n${this.urlValue}` : this.urlValue;
        if (this.enabled) {
            this.send('share', { text });
            return;
        }
        if (navigator.share) {
            navigator.share({ text: this.textValue, url: this.urlValue }).catch(() => undefined);
            return;
        }
        this.copy();
    }

    copy(event?: Event): void {
        event?.preventDefault();
        void navigator.clipboard?.writeText(this.urlValue).then(() => toast('Lien copié.'));
    }
}
