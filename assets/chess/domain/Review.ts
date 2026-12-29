import { winPercent } from './WinningChances.ts';
import type { Color, Evaluation, Uci } from './types.ts';

/**
 * The review of a game, from the engine's evaluation of every position: how much each move cost
 * (in winning chances), its class, and each side's accuracy. The formulas are those of Lichess
 * (https://lichess.org/page/accuracy).
 */
export type MoveClass = 'great' | 'best' | 'excellent' | 'good' | 'book' | 'inaccuracy' | 'mistake' | 'miss' | 'blunder' | 'forced';

/** Every class, from the finest to the worst (the order of the tables). */
export const CLASSES: MoveClass[] = ['great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder', 'forced'];

/** The classes of the moves that cost something. */
const ERRORS: readonly MoveClass[] = ['inaccuracy', 'mistake', 'miss', 'blunder'];
export const isError = (cls: MoveClass | null): boolean => cls !== null && ERRORS.includes(cls);

/** Whether a move is the capture back of a piece just taken on that square (often the only move, never a feat). */
export function isRecapture(previous: { to: string; captured?: string | undefined } | null, move: { to: string; captured?: string | undefined }): boolean {
    return previous !== null && previous.captured !== undefined && move.captured !== undefined && previous.to === move.to;
}

export interface ReviewedPly {
    ply: number;
    color: Color;
    san: string;
    uci: Uci;
    fen: string; // before the move
    /** The evaluation after the move, from White's point of view. */
    cp: number | null;
    mate: number | null;
    best: Uci | null;
    bestSan: string | null;
    /** Winning chances lost by the move, in points (0–100). */
    loss: number;
    accuracy: number;
    class: MoveClass;
}

export interface PlyInput {
    san: string;
    uci: Uci;
    fen: string; // before the move
    legalMoves: number;
    /** A move known to the opening books (the masters' games, the explorer). */
    book?: boolean;
    /** The capture back of a piece just taken on the same square (never a « très bien »). */
    recapture?: boolean;
}

/** An evaluation from White's point of view, and the engine's best move in that position. */
export interface PositionEval extends Pick<Evaluation, 'cp' | 'mate'> {
    best: Uci | null;
    bestSan?: string | null;
    /** The engine's second choice, when it was asked for two (a move « très bien » is the only good one). */
    second?: Pick<Evaluation, 'cp' | 'mate'> | null;
}

export const LABELS: Record<MoveClass, string> = {
    great: 'Très bien',
    best: 'Meilleur coup',
    excellent: 'Excellent',
    good: 'Bon coup',
    book: 'Théorique',
    inaccuracy: 'Imprécision',
    mistake: 'Erreur',
    miss: 'Occasion manquée',
    blunder: 'Gaffe',
    forced: 'Coup forcé',
};

/** The thresholds of « très bien » and of the missed chance, in winning-chance points. */
export const GREAT_GAP = 15;
export const MISS_GIFT = 10;
export const MISS_KEEP = 5;

/** Lichess's thresholds, in winning-chance points lost. */
export function classify(loss: number, playedBest: boolean, forced: boolean): MoveClass {
    if (forced) return 'forced';
    if (playedBest) return 'best';
    if (loss >= 15) return 'blunder';
    if (loss >= 10) return 'mistake';
    if (loss >= 5) return 'inaccuracy';
    if (loss < 2) return 'excellent';
    return 'good';
}

/**
 * An error, once it is known what it answers: a missed chance when the opponent had just erred and the move gives back what
 * they gave, without falling below where one stood before their mistake.
 * @param given the winning chances before the opponent's move (the mover's point of view, as `before` and `after`)
 */
export function asAnswer(cls: MoveClass, { before, after, given }: { before: number; after: number; given: number }): MoveClass {
    return isError(cls) && before - given >= MISS_GIFT && after >= given - MISS_KEEP ? 'miss' : cls;
}

/** The accuracy of one move, from the winning chances before and after (mover's point of view). */
export function moveAccuracy(winBefore: number, winAfter: number): number {
    if (winAfter >= winBefore) return 100;
    const accuracy = 103.1668 * Math.exp(-0.04354 * (winBefore - winAfter)) - 3.1669;
    return Math.max(0, Math.min(100, accuracy + 1)); // +1: Lichess's uncertainty bonus
}

/**
 * @param evals one more than the plies: the evaluation of the starting position, then after each move
 */
export function review(plies: PlyInput[], evals: PositionEval[]): ReviewedPly[] {
    if (evals.length !== plies.length + 1) {
        throw new Error('One evaluation per position is needed, the starting one included.');
    }
    return plies.map((ply, i) => {
        const color: Color = ply.fen.split(' ')[1] === 'b' ? 'black' : 'white';
        const before = evals[i]!;
        const after = evals[i + 1]!;
        const winBefore = color === 'white' ? winPercent(before) : 100 - winPercent(before);
        const winAfter = color === 'white' ? winPercent(after) : 100 - winPercent(after);
        const loss = Math.max(0, winBefore - winAfter);
        const playedBest = before.best === ply.uci;
        let cls = classify(loss, playedBest, ply.legalMoves === 1);
        // Theory: a move of the books that loses nothing much.
        if (ply.book && cls !== 'forced' && loss < 10) cls = 'book';
        // « Très bien »: the best move when the second best was far worse (the only move), not a mere recapture.
        if (cls === 'best' && before.second && !ply.recapture) {
            const winSecond = color === 'white' ? winPercent(before.second) : 100 - winPercent(before.second);
            if (winBefore - winSecond >= GREAT_GAP && winAfter >= 30) cls = 'great';
        }
        if (i > 0) {
            const gift = evals[i - 1]!;
            cls = asAnswer(cls, { before: winBefore, after: winAfter, given: color === 'white' ? winPercent(gift) : 100 - winPercent(gift) });
        }
        return {
            ply: i + 1,
            color,
            san: ply.san,
            uci: ply.uci,
            fen: ply.fen,
            cp: after.cp,
            mate: after.mate,
            best: before.best,
            bestSan: before.bestSan ?? null,
            loss: Math.round(loss * 10) / 10,
            accuracy: moveAccuracy(winBefore, winAfter),
            class: cls,
        };
    });
}

/**
 * A side's accuracy over the game: the mean of a volatility-weighted mean and a harmonic mean of its
 * moves' accuracies, as Lichess does (the weights make the critical moments count more).
 */
export function gameAccuracy(reviewed: ReviewedPly[], evals: PositionEval[], color: Color): number | null {
    const wins = evals.map((e) => winPercent(e));
    const windowSize = Math.max(2, Math.min(8, Math.floor(reviewed.length / 10)));
    const weights = reviewed.map((_, i) => {
        const start = Math.max(0, i + 1 - windowSize);
        const window = wins.slice(start, Math.max(start + windowSize, i + 2));
        return Math.max(0.5, Math.min(12, standardDeviation(window)));
    });
    const mine = reviewed.map((ply, i) => ({ accuracy: ply.accuracy, weight: weights[i]! })).filter((_, i) => reviewed[i]!.color === color);
    if (mine.length === 0) return null;
    const weighted = mine.reduce((sum, m) => sum + m.accuracy * m.weight, 0) / mine.reduce((sum, m) => sum + m.weight, 0);
    const harmonic = mine.length / mine.reduce((sum, m) => sum + 1 / Math.max(m.accuracy, 0.5), 0);
    return Math.round(((weighted + harmonic) / 2) * 10) / 10;
}

/** How many moves of each class a side played. */
export function tally(reviewed: ReviewedPly[], color: Color): Record<MoveClass, number> {
    const counts = emptyCounts();
    for (const ply of reviewed) {
        if (ply.color === color) counts[ply.class]++;
    }
    return counts;
}

/** A count at zero for every class. */
export function emptyCounts(): Record<MoveClass, number> {
    return Object.fromEntries(CLASSES.map((cls) => [cls, 0])) as Record<MoveClass, number>;
}

function standardDeviation(values: number[]): number {
    if (values.length < 2) return 0;
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
}
