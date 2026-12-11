import type { Evaluation } from './types.ts';

/**
 * Winning chances from an evaluation, as Lichess computes them (a logistic curve fitted on its games):
 * between 0 and 100, from the point of view of the side the evaluation is given for.
 */
const MULTIPLIER = -0.00368208;

export function winPercentFromCp(cp: number): number {
    const clamped = Math.max(-1000, Math.min(1000, cp));
    return 50 + 50 * (2 / (1 + Math.exp(MULTIPLIER * clamped)) - 1);
}

export function winPercent(evaluation: Pick<Evaluation, 'cp' | 'mate'>): number {
    if (evaluation.mate !== null) {
        return evaluation.mate > 0 ? 100 : 0;
    }
    return winPercentFromCp(evaluation.cp ?? 0);
}

/** "+1.4", "−0.3", "#3", "#−2": as written above the evaluation bar. */
export function formatEvaluation(evaluation: Pick<Evaluation, 'cp' | 'mate'>): string {
    if (evaluation.mate !== null) {
        return evaluation.mate === 0 ? '#' : `#${evaluation.mate < 0 ? '−' : ''}${Math.abs(evaluation.mate)}`;
    }
    const pawns = (evaluation.cp ?? 0) / 100;
    const sign = pawns > 0 ? '+' : pawns < 0 ? '−' : '';
    return sign + Math.abs(pawns).toFixed(1);
}
