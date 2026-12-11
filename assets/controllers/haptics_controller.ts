import { BridgeComponent } from '@hotwired/hotwire-native-bridge';

/**
 * The phone's vibrations in the Android app (Hotwire Native bridge, android/…/HapticsComponent.kt).
 * The pages ask for one with a "haptic" event; in a browser, navigator.vibrate does it when it can.
 */
export default class extends BridgeComponent {
    static component = 'haptics';

    connect(): void {
        super.connect();
        document.addEventListener('haptic', this.onHaptic);
    }

    disconnect(): void {
        document.removeEventListener('haptic', this.onHaptic);
        super.disconnect();
    }

    private onHaptic = (event: Event): void => {
        const { cue, pattern } = (event as CustomEvent<{ cue: string; pattern: number | number[] }>).detail;
        if (this.enabled) {
            this.send('vibrate', { cue });
        } else {
            navigator.vibrate?.(pattern);
        }
    };
}
