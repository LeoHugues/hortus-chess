import { canGoBack } from './history.ts';
import { isNativeApp, nativeSupports, sendNative } from './bridge.ts';

/**
 * Back to the page one came from, as Android's own back does: the app's bridge (android/…/NavigationComponent.kt)
 * or the browser's history. False when neither knows one (a page opened from outside, an app too old): the
 * caller then goes to [fallback] itself.
 */
export function goBack(fallback: string): boolean {
    if (nativeSupports('navigation')) {
        sendNative('navigation', 'back', { fallback });
        return true;
    }
    if (isNativeApp() || !canGoBack()) return false;
    history.back();
    return true;
}
