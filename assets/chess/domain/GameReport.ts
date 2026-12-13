import { emptyCounts, moveAccuracy, type MoveClass } from './Review.ts';
import type { Color, Uci } from './types.ts';

/**
 * The report of a reviewed game, from the moves as they are kept (App\Review\ReviewRecorder): the phases
 * of the game and each side's accuracy in them, the key moments, the count of each kind of move, the
 * theme of puzzles to work on, and how long the review will take.
 */
export interface ReportPly {
    san: string;
    /** The evaluation after the move, from White's point of view. */
    cp: number | null;
    mate: number | null;
    best: Uci | null;
    bestSan: string | null;
    class: MoveClass;
    /** Winning chances lost by the move, in points (0–100). */
    loss: number;
}

export type Phase = 'opening' | 'middlegame' | 'endgame';
export const PHASES: Phase[] = ['opening', 'middlegame', 'endgame'];
export const PHASE_LABELS: Record<Phase, string> = { opening: 'Ouverture', middlegame: 'Milieu de partie', endgame: 'Finale' };

/** Where the middlegame and the endgame begin, as indexes of positions (0: the start, i: after the i-th move). */
export interface PhaseStarts {
    middlegame: number | null;
    endgame: number | null;
}

/** The side that plays the i-th move (from 0), when the first move is `first`'s. */
export function colorOfPly(index: number, first: Color = 'white'): Color {
    return (index % 2 === 0) === (first === 'white') ? 'white' : 'black';
}

/**
 * The phases, after Lichess's divider: the middlegame begins when the pieces thin out (ten knights,
 * bishops, rooks and queens or fewer) or a back rank empties, or by the 15th move at the latest; the
 * endgame when six pieces or fewer are left.
 */
export function phaseStarts(fens: string[]): PhaseStarts {
    let middlegame: number | null = null;
    let endgame: number | null = null;
    fens.forEach((fen, index) => {
        const board = fen.split(' ')[0] ?? '';
        const pieces = (board.match(/[nbrqNBRQ]/g) ?? []).length;
        const ranks = board.split('/');
        const sparse = (rank: string | undefined, white: boolean) => (rank ?? '').split('').filter((c) => (white ? /[A-Z]/ : /[a-z]/).test(c)).length < 4;
        if (middlegame === null && (pieces <= 10 || sparse(ranks[7], true) || sparse(ranks[0], false) || index >= 30)) middlegame = index;
        if (endgame === null && pieces <= 6) endgame = index;
    });
    if (endgame !== null && (middlegame === null || middlegame > endgame)) middlegame = endgame;
    return { middlegame, endgame };
}

/** The phase of the position at `index`. */
export function phaseAt(index: number, starts: PhaseStarts): Phase {
    if (starts.endgame !== null && index >= starts.endgame) return 'endgame';
    if (starts.middlegame !== null && index >= starts.middlegame) return 'middlegame';
    return 'opening';
}

/** The accuracy of a series of moves, from what each one lost: the mean of their mean and harmonic mean. */
export function accuracyOf(losses: number[]): number | null {
    if (losses.length === 0) return null;
    const accuracies = losses.map((loss) => moveAccuracy(100, 100 - loss));
    const mean = accuracies.reduce((a, b) => a + b, 0) / accuracies.length;
    const harmonic = accuracies.length / accuracies.reduce((sum, a) => sum + 1 / Math.max(a, 0.5), 0);
    return Math.round(((mean + harmonic) / 2) * 10) / 10;
}

export interface PhaseReport {
    phase: Phase;
    /** The moves of each side in the phase. */
    moves: Record<Color, number>;
    accuracy: Record<Color, number | null>;
}

/** Each side's accuracy in each phase the game went through (a move belongs to the phase it was played in). */
export function phaseReport(plies: ReportPly[], starts: PhaseStarts, first: Color = 'white'): PhaseReport[] {
    return PHASES.map((phase) => {
        const losses: Record<Color, number[]> = { white: [], black: [] };
        plies.forEach((ply, i) => {
            if (phaseAt(i, starts) === phase) losses[colorOfPly(i, first)].push(ply.loss);
        });
        return {
            phase,
            moves: { white: losses.white.length, black: losses.black.length },
            accuracy: { white: accuracyOf(losses.white), black: accuracyOf(losses.black) },
        };
    }).filter((report) => report.moves.white + report.moves.black > 0);
}

export interface KeyMoment {
    /** The move's index (from 0). */
    index: number;
    mine: boolean;
    class: MoveClass;
    loss: number;
    /** The move that cost the most: where the game turned. */
    turning: boolean;
}

/**
 * The moments to look at again, in the order they were played: the player's mistakes and blunders (the
 * worst first when there are too many), the opponent's blunders (chances to seize), and the player's
 * inaccuracies when there is nothing worse.
 */
export function keyMoments(plies: ReportPly[], isMine: (index: number) => boolean, max = 5): KeyMoment[] {
    const all = plies.map((ply, index) => ({ index, mine: isMine(index), class: ply.class, loss: ply.loss }));
    const byLoss = (a: { loss: number }, b: { loss: number }) => b.loss - a.loss;
    let mine = all.filter((m) => m.mine && (m.class === 'mistake' || m.class === 'blunder' || m.class === 'miss')).sort(byLoss);
    if (mine.length === 0) mine = all.filter((m) => m.mine && m.class === 'inaccuracy').sort(byLoss).slice(0, 2);
    const theirs = all.filter((m) => !m.mine && m.class === 'blunder').sort(byLoss).slice(0, 2);
    const picked = [...mine.slice(0, max - theirs.length), ...theirs].sort((a, b) => a.index - b.index);
    const worst = picked.reduce<number>((top, m, i) => (m.loss > (picked[top]?.loss ?? -1) ? i : top), -1);
    return picked.map((m, i) => ({ ...m, turning: i === worst && m.loss >= 10 }));
}

export const SHOWN_CLASSES: MoveClass[] = ['great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

/** The classes a player is shown again in the review (the « Suivant » button stops there). */
export const ERROR_CLASSES: MoveClass[] = ['inaccuracy', 'mistake', 'miss', 'blunder'];

/** How many moves of each class a side played. */
export function classCount(plies: ReportPly[], color: Color, first: Color = 'white'): Record<MoveClass, number> {
    const counts = emptyCounts();
    plies.forEach((ply, i) => {
        if (colorOfPly(i, first) === color) counts[ply.class]++;
    });
    return counts;
}

/**
 * A theme of puzzles to work on after the game (one of PuzzleThemes'): the mates when one was missed,
 * otherwise the phase the player played worst in, if it was not good; null after a clean game.
 */
export function suggestedTheme(plies: ReportPly[], player: Color, first: Color = 'white', starts: PhaseStarts | null = null): string | null {
    const sign = player === 'white' ? 1 : -1;
    const missedMate = plies.some((ply, i) => {
        if (colorOfPly(i, first) !== player || !['mistake', 'blunder', 'miss'].includes(ply.class)) return false;
        const before = i > 0 ? plies[i - 1]! : null;
        return before !== null && before.mate !== null && Math.sign(before.mate) === sign && (ply.mate === null || Math.sign(ply.mate) !== sign);
    });
    if (missedMate) return 'mate';
    if (!starts) return null;
    const weakest = phaseReport(plies, starts, first)
        .filter((report) => report.moves[player] >= 3 && (report.accuracy[player] ?? 100) < 80)
        .sort((a, b) => (a.accuracy[player] ?? 100) - (b.accuracy[player] ?? 100))[0];
    return weakest?.phase ?? null;
}

/** About how long the review takes, in seconds, for a number of positions (the engine's pace on a phone). */
export function estimateSeconds(positions: number, perPosition = 0.7): number {
    return Math.max(3, Math.round(positions * perPosition));
}

/** "12 s", "1 min 20" : a duration as Michel says it. */
export function formatDuration(seconds: number): string {
    const s = Math.max(1, Math.round(seconds));
    if (s < 60) return `${s} s`;
    const minutes = Math.floor(s / 60);
    const rest = s % 60;
    return rest >= 5 ? `${minutes} min ${String(rest - (rest % 5)).padStart(2, '0')}` : `${minutes} min`;
}
