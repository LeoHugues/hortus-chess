import { tellIfLeft } from './news.ts';

/**
 * Talking to the app's own server from the pages that play in the browser: JSON both ways, with the
 * CSRF token of the page (<meta name="csrf-token">), checked by the controllers.
 */
export function postJson<T = Record<string, unknown>>(url: string, body: unknown): Promise<T> {
    return tellIfLeft(send<T>(url, body));
}

async function send<T>(url: string, body: unknown): Promise<T> {
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-CSRF-Token': document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? '',
        },
        body: JSON.stringify(body),
        credentials: 'same-origin',
    });
    if (!response.ok) {
        const error = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(error.error ?? `Le serveur a répondu ${response.status}.`);
    }
    return (await response.json()) as T;
}

export async function getJson<T>(url: string): Promise<T> {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
    if (!response.ok) throw new Error(`Le serveur a répondu ${response.status}.`);
    return (await response.json()) as T;
}
