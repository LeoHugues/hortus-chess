/** A short message that pops over the board and fades away (« Échec ! », a draw refused, a hint). */
export function boardPill(frame: HTMLElement, text: string, tone: 'check' | 'sun' | 'good' | null = null, duration = 1600): HTMLElement {
    frame.querySelector('.board-pill')?.remove();
    const pill = document.createElement('p');
    pill.className = 'board-pill';
    pill.textContent = text;
    if (tone) pill.dataset.tone = tone;
    frame.append(pill);
    pill.animate([{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%, -8px)' }], { duration: 300, delay: duration, fill: 'forwards' }).finished.then(() => pill.remove(), () => pill.remove());
    return pill;
}
