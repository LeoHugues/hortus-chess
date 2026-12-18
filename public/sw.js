/*
 * The service worker of the web app (docs/iphone.md): it shows the notifications the server pushes
 * (src/Notification/WebPushSender.php), tells the pages open that something is new, and a tap opens the game.
 * Nothing else: no cache, the pages always come from the server. Plain JavaScript, at the root of the site so that it covers every page.
 */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
    let notice = {};
    try {
        notice = event.data ? event.data.json() : {};
    } catch {
        notice = {};
    }
    // A push must always show something: Safari stops the notifications of a site that does not.
    // Shown first, then told: the page of that very game closes it at once (assets/chess/ui/phoneNotices.ts).
    event.waitUntil(self.registration.showNotification(notice.title || 'Hortus Chess', {
        body: notice.body || '',
        tag: notice.tag || undefined,
        renotify: Boolean(notice.tag),
        icon: '/icon-192.png',
        // The small icon of the status bar: Android keeps only its shape, so the wolf alone on transparent
        // (public/badge.svg, scripts/hortus/logo.mjs), not the orange square.
        badge: '/badge-96.png',
        data: { path: notice.path || '/' },
    }).finally(tellPages));
});

/** The app open on a page: it is brought up to date (assets/chess/ui/freshness.ts). */
async function tellPages() {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) client.postMessage({ type: 'hortus:news' });
}

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = new URL(event.notification.data?.path || '/', self.location.origin).href;
    event.waitUntil((async () => {
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of windows) {
            if (new URL(client.url).origin !== self.location.origin) continue;
            await client.focus();
            if ('navigate' in client) {
                await client.navigate(url).catch(() => undefined);
            }
            return;
        }
        await self.clients.openWindow(url);
    })());
});
