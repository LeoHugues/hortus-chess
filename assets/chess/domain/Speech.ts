import type { InsightShape } from './coach/Shapes.ts';
import type { Scene } from './coach/Staging.ts';
import type { MoveClass } from './Review.ts';
import type { Color } from './types.ts';

/**
 * What a coach says, whoever speaks: a line and a mood (the face that goes with it). The lines themselves are each coach's
 * own (Michel.ts, Vera.ts; coaches.ts gives those of the player's), and those of a game reviewed are in coach/.
 * No browser here: ui/Coach.ts shows them.
 */
export type Mood = 'neutral' | 'happy' | 'think' | 'wow' | 'oops' | 'cheer';
export type Tone = 'good' | 'bad' | 'sun' | null;

export interface Line {
    text: string;
    mood: Mood;
    tone?: Tone;
}

export type Random = () => number;

export function pick<T>(list: readonly T[], random: Random = Math.random): T {
    return list[Math.floor(random() * list.length) % list.length]!;
}

/** Names come from the players (usernames): they are escaped, the lines being shown as HTML. */
export function escapeHtml(text: string): string {
    return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** « 86,4 % » */
export function frenchPercent(value: number): string {
    return value >= 99.95 ? '100 %' : `${value.toFixed(1).replace('.', ',')} %`;
}

/** « un moment », « trois moments » */
export const momentsText = (count: number): string => (count > 1 ? `${['', '', 'deux', 'trois', 'quatre', 'cinq'][count] ?? count} moments` : 'un moment');

/** Who has the move, said first at the top of the bubble: the line under it need not say it again. */
export function puzzleTrait(color: Color): string {
    return color === 'white' ? 'Trait aux Blancs' : 'Trait aux Noirs';
}

/** The puzzles solved in a row, as the server counts them after a result. */
export interface PuzzleStreak {
    current: number;
    best: number;
    record: boolean;
    milestone: boolean;
    /** The streak a miss has just ended (0 when it goes on). */
    broken: number;
    /** Whether this puzzle counted in it (one seen before does not). */
    counted: boolean;
}

/** What stands above the text of a step once a move is played, in a lesson, an opening or an endgame. */
export type StepTitles = Readonly<Record<'goOn' | 'wrong' | 'solved' | 'otherGood' | 'nearly' | 'learned', string>>;

/** The headline of a move in the review's bubble: « e6 est le meilleur », « Df6 est une erreur ». */
const VERDICTS: Record<Exclude<MoveClass, 'miss'>, string> = {
    great: 'est très bien', best: 'est le meilleur', excellent: 'est excellent', good: 'est un bon coup', book: 'est théorique',
    inaccuracy: 'est imprécis', mistake: 'est une erreur', blunder: 'est une gaffe', forced: 'est forcé',
};

export function moveHeadline(cls: MoveClass, san: string): string {
    // The move itself is no error: the chance it lets go is what counts.
    return cls === 'miss' ? 'Occasion manquée' : `${san} ${VERDICTS[cls]}`;
}

/** A scene of the review: its words with the face that goes with them, and what is drawn on the board the move leaves. */
export interface MoveScene extends Line {
    shapes: InsightShape[];
}

/**
 * What is said of a move as one comes to it, scene by scene: what it does, or why it is a mistake (coach/, Insight.ts).
 * What to play instead is not given away: « Que jouer ? ».
 * @param line the coach's own comment on the move: its face, and its words when there is no idea to tell
 */
export function moveScenes(line: Line, scenes: readonly Scene[]): MoveScene[] {
    if (!scenes.length) return [{ ...line, shapes: [] }];
    return scenes.map(({ phrases, shapes }) => ({ ...line, text: phrases.join(' '), shapes }));
}
