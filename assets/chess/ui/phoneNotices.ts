import { nativeSupports, sendNative } from './bridge.ts';
import { RETURN } from './news.ts';

/**
 * The notifications already on the phone, taken away once they are no longer news: the Android app removes its
 * own (android/…/NotificationsComponent.kt, « dismiss »), the web app closes those its service worker showed
 * (public/sw.js). The server cannot do the latter: a web push must always show something.
 */

/** The test notification asked for in the profile: it is there to be looked at. */
const TEST = 'test';

/** One notification (src/Notification/Notice.php, its tag), or all of them. */
export function dismissNotices(tag: string | null = null): void {
    if (nativeSupports('notifications')) {
        sendNative('notifications', 'dismiss', tag === null ? {} : { tag });
        return;
    }
    if (!('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.getRegistration()
        .then((registration) => registration?.getNotifications(tag === null ? {} : { tag }))
        .then((notices) => notices?.forEach((notice) => {
            if (tag !== null || notice.tag !== TEST) notice.close();
        }))
        .catch(() => undefined);
}

/**
 * Nothing new in the app any more (the tab bar says it, [data-unread]: _ui/nav.html.twig, or what the Android app's own
 * bar is told, base.html.twig): nothing left on the phone either.
 */
export function keepNoticesTrue(): void {
    let cleared = false;
    const check = (): void => {
        const bar = document.querySelector<HTMLElement>('[data-unread]');
        if (!bar) return;
        const nothingNew = bar.dataset.unread === '0';
        if (nothingNew && !cleared) dismissNotices();
        cleared = nothingNew;
    };
    document.addEventListener('turbo:load', check);
    document.addEventListener('turbo:render', check);
    // Notifications may have come while the app was away: to be looked at again.
    document.addEventListener(RETURN, () => {
        cleared = false;
    });
}
