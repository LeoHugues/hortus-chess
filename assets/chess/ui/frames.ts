import { visit } from '@hotwired/turbo';

/**
 * The parts of a page asked for apart (Turbo frames: src/Controller/Frames.php), when they do not come.
 *
 * No answer: what waited for one says so, with « Réessayer », rather than waiting for ever. What was already shown
 * stays. An answer without the frame (signed out meanwhile, most often): the page it leads to, in place of Turbo's
 * « Content missing ».
 */
let installed = false;

/** Once, from app.js. */
export function watchFrames(): void {
    if (installed) return;
    installed = true;
    document.addEventListener('turbo:fetch-request-error', (event) => {
        const frame = event.target;
        if (event.defaultPrevented || !(frame instanceof HTMLElement) || frame.localName !== 'turbo-frame') return;
        sayItFailed(frame);
    });
    document.addEventListener('turbo:frame-missing', (event) => {
        if (event.defaultPrevented) return;
        const { response } = (event as CustomEvent<{ response: Response }>).detail;
        event.preventDefault();
        if (response.redirected) visit(response.url, { action: 'replace' });
        else sayItFailed(event.target as HTMLElement);
    });
}

function sayItFailed(frame: HTMLElement): void {
    const waiting = frame.querySelectorAll('.waiting');
    if (waiting.length === 0) return;
    const failed = document.createElement('div');
    failed.className = 'sheet empty';
    failed.setAttribute('role', 'alert');
    failed.innerHTML = '<p class="empty-title">Ça n’est pas arrivé</p><p class="meta">Vérifie ta connexion, puis réessaie.</p><button class="btn btn-sheet w-full" type="button">Réessayer</button>';
    failed.querySelector('button')!.addEventListener('click', () => visit(window.location.href, { action: 'replace' }));
    waiting.forEach((element, i) => (i === 0 ? element.replaceWith(failed) : element.remove()));
}
