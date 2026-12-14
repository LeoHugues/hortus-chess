import { Controller } from '@hotwired/stimulus';
import { canGoBack } from '../chess/ui/history.ts';
import { isNativeApp, nativeSupports, sendNative } from '../chess/ui/bridge.ts';

/**
 * The « Retour » buttons of the pages (`a.back`): back to the page one came from, as Android's own back does,
 * and not forward to the address of the link, which piled pages up and sometimes led to the home page.
 *
 * - In the Android app, the bridge (android/…/NavigationComponent.kt) pops the screen; on the first screen
 *   (opened from a notification), it goes to the link's address instead.
 * - In a browser, the history, when the page before is one of the app's.
 * - Otherwise (an app too old to know the component, a page opened from outside), the link is followed.
 *
 * In the layout, once per page.
 */
export default class extends Controller {
    private readonly onClick = (event: MouseEvent): void => {
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a.back') : null;
        if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        if (nativeSupports('navigation')) {
            event.preventDefault();
            event.stopPropagation();
            sendNative('navigation', 'back', { fallback: link.href });
        } else if (!isNativeApp() && canGoBack()) {
            event.preventDefault();
            event.stopPropagation();
            history.back();
        }
    };

    connect(): void {
        // Before Turbo, which would follow the link (it listens on the document too).
        document.addEventListener('click', this.onClick, true);
    }

    disconnect(): void {
        document.removeEventListener('click', this.onClick, true);
    }
}
