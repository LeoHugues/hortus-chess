import { BridgeComponent } from '@hotwired/hotwire-native-bridge';

/**
 * « Rapport de diagnostic » in the Android app (Hotwire Native bridge, android/…/DiagnosticComponent.kt):
 * the app's journal of what happened (crashes, the page closed by Android, how it ended), shared with
 * the phone's own share sheet.
 */
export default class extends BridgeComponent {
    static component = 'diagnostic';

    share(event: Event): void {
        event.preventDefault();
        this.send('share');
    }
}
