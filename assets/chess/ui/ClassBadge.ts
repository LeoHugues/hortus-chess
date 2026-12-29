import { LABELS, type MoveClass } from '../domain/Review.ts';
import { formatEvaluation } from '../domain/WinningChances.ts';

/** The verdict on a move, as it is shown: its badge, its evaluation. */

/** The sign of each class, as on the badges (and in chess books); the book and the thumb are drawn (ICONS). */
export const GLYPHS: Record<MoveClass, string> = { great: '!', best: '★', excellent: '', good: '✓', book: '', inaccuracy: '?!', mistake: '?', miss: '✕', blunder: '??', forced: '→' };
const ICONS: Partial<Record<MoveClass, string>> = {
    excellent: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M7.5 10.5v9H4.75a1.25 1.25 0 0 1-1.25-1.25v-6.5c0-.69.56-1.25 1.25-1.25zm2 9.1V10l3.62-6.04a1.6 1.6 0 0 1 2.93 1.1l-.8 3.94h4.2a2 2 0 0 1 1.97 2.36l-1.27 6.9A2.4 2.4 0 0 1 17.8 20.2H11a1.5 1.5 0 0 1-1.5-.6z"/></svg>',
    book: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M3 5.6c2.9-1 5.9-.9 8 .7v13.1c-2.1-1.5-5.1-1.6-8-.6zM21 5.6c-2.9-1-5.9-.9-8 .7v13.1c2.1-1.5 5.1-1.6 8-.6z"/></svg>',
};

export function classBadge(cls: MoveClass, animate: boolean): HTMLElement {
    const badge = document.createElement('span');
    badge.className = 'class-badge';
    badge.dataset.class = cls;
    if (ICONS[cls]) badge.innerHTML = ICONS[cls]!;
    else badge.textContent = GLYPHS[cls];
    badge.title = LABELS[cls];
    badge.setAttribute('aria-label', LABELS[cls]);
    if (!animate) badge.style.animation = 'none';
    return badge;
}

/** "+1,4", "−0,3", "#3": an evaluation written the French way. */
export function frenchEval(evaluation: { cp: number | null; mate: number | null }): string {
    // Less than a twentieth of a pawn is an even game, without a sign: never « −0,0 ».
    if (evaluation.mate === null && Math.abs(evaluation.cp ?? 0) < 5) return '0,0';
    return formatEvaluation(evaluation).replace('.', ',');
}
