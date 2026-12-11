import { formatEvaluation, winPercent } from '../domain/WinningChances.ts';
import type { Evaluation } from '../domain/types.ts';

/** The evaluation bar beside the board: White's share fills from the bottom (or the top, flipped). */
export function renderEvalBar(bar: HTMLElement, evaluation: Pick<Evaluation, 'cp' | 'mate'> | null, whitePov: Pick<Evaluation, 'cp' | 'mate'> | null = evaluation): void {
    const fill = bar.querySelector<HTMLElement>('[data-fill]');
    const label = bar.querySelector<HTMLElement>('[data-label]');
    if (!whitePov) {
        bar.classList.add('is-idle');
        return;
    }
    bar.classList.remove('is-idle');
    const share = winPercent(whitePov);
    if (fill) fill.style.height = `${share}%`;
    if (label) {
        label.textContent = formatEvaluation(whitePov);
        label.classList.toggle('on-white', share >= 50);
    }
}

/** An evaluation given for the side to move, turned to White's point of view. */
export function toWhitePov(evaluation: Pick<Evaluation, 'cp' | 'mate'>, turn: 'w' | 'b'): { cp: number | null; mate: number | null } {
    const sign = turn === 'w' ? 1 : -1;
    return { cp: evaluation.cp === null ? null : evaluation.cp * sign, mate: evaluation.mate === null ? null : evaluation.mate * sign };
}
