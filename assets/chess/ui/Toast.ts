/**
 * A short message floating at the bottom of the screen ("Lichess ne répond pas…"), on the float plane.
 * One at a time: a new message replaces the one shown, never on top of it. It stays long enough to be read
 * (about 40 ms a character, 2.6 to 6 s), then leaves in --dur-base.
 */
const LEAVE_MS = 240;

export function toast(message: string, tone: 'info' | 'error' = 'info'): void {
    document.querySelectorAll<HTMLElement>('.toast').forEach((old) => {
        old.classList.add('is-leaving');
        setTimeout(() => old.remove(), LEAVE_MS);
    });
    const element = document.createElement('p');
    element.className = `toast toast-${tone}`;
    element.dataset.turboTemporary = ''; // not kept with a page left (chess/ui/sheets.ts)
    element.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    element.textContent = message;
    document.body.append(element);
    const stay = Math.min(6000, Math.max(2600, message.length * 40));
    setTimeout(() => element.classList.add('is-leaving'), stay);
    setTimeout(() => element.remove(), stay + LEAVE_MS);
}
