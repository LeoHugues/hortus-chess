/** A short message at the bottom of the screen ("Lichess ne répond pas…"). */
export function toast(message: string, tone: 'info' | 'error' = 'info'): void {
    const element = document.createElement('p');
    element.className = `toast toast-${tone}`;
    element.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    element.textContent = message;
    document.body.append(element);
    setTimeout(() => element.classList.add('is-leaving'), 3200);
    setTimeout(() => element.remove(), 3600);
}
