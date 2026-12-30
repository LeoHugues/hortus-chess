import type { Move } from 'chess.js';
import { type Context, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { demonstrate, type Demonstration, type Question } from '../../assets/chess/domain/coach/Demonstration.ts';
import { type Level, LOAD } from '../../assets/chess/domain/coach/Pedagogy.ts';
import { COACHES, frenchMove } from '../../assets/chess/domain/coach/Voice.ts';
import type { Color } from '../../assets/chess/domain/types.ts';
import { judge } from './beats.ts';

/**
 * What must hold for any answer of a coach's (« Pourquoi ? », « Que jouer ? »): every sentence true on its board (beats.ts),
 * something said of each board, sentences one can read, and no more moves than the idea needs.
 */
export const VIEWERS: readonly Color[] = ['white', 'black'];
export const QUESTIONS: readonly Question[] = ['why', 'play'];

export const plain = (html: string) => html.replace(/<[^>]+>/g, '');
export const played = ({ beats }: Demonstration): Move[] => beats.flatMap(({ boards }) => boards.flatMap(({ move }) => (move ? [move] : [])));
export const sentencesOf = ({ beats }: Demonstration): string[] => beats.flatMap(({ phrases }) => phrases.flatMap((phrase) => plain(phrase).split(/(?<=[.!?]) (?=[A-ZÀÉ])/)));

const drawing = ({ shapes }: Demonstration['beats'][number]) => shapes.map((s) => (s.kind === 'ring' ? `(${s.square})` : `${s.from}${s.kind === 'arrow' ? '→' : '—'}${s.to}`)).join(' ');
/** « [↩ Fg5] Fg5 met ton fou à l’abri. {f4→g5} »: the moves that lead to the board, the words, the drawing. */
export const written = (answer: Demonstration | null): string[] => (answer?.beats ?? []).map((beat) => `[${beat.boards.map(({ move }) => (move ? frenchMove(move.san) : '↩')).join(' ')}] ${plain(beat.phrases.join(' '))} {${drawing(beat)}}`);

/** Words of the machine, or that have slipped out of the code. */
const NEVER = /\bmoteur\b|coup attendu|\b(?:undefined|null|NaN)\b|\s\s/;

/** @returns what is wrong with an answer; nothing when all is right */
export function wrongs(answer: Demonstration, context: Context, viewer: Color, level: Level = 'debutant'): string[] {
    const { faults, unread } = judge(answer, context, viewer === 'white' ? 'w' : 'b');
    const moves = played(answer);
    return [
        ...faults,
        ...unread.map((sentence) => `une tournure que beats.ts ne lit pas : ${sentence}`),
        ...answer.beats.flatMap(({ phrases }, i) => (phrases.some((phrase) => plain(phrase).trim()) ? [] : [`rien n’est dit au temps ${i + 1}`])),
        ...sentencesOf(answer).filter((sentence) => sentence.length > 130 || NEVER.test(sentence)).map((sentence) => `phrase à revoir : ${sentence}`),
        // As far as the idea shows, and no further: four moves, or what the level can follow; a mate goes to its end.
        ...(moves.length > Math.max(4, LOAD[level].moves) && !moves.at(-1)!.san.includes('#') ? [`${moves.length} demi-coups`] : []),
    ];
}

/** The answers about a moment kept in the fixtures, by both coaches and for both players, with what is wrong with each. */
export function answersOf(context: Context): Array<{ answer: Demonstration; asked: string; wrong: string[] }> {
    const ideas = reason(context);
    return COACHES.flatMap((coach) => VIEWERS.flatMap((viewer) => QUESTIONS.flatMap((question) => {
        const answer = demonstrate(context, ideas, question, { viewer, level: 'debutant', coach, stands: context.ply.fen.split(' ')[1] as 'w' | 'b' });
        return answer ? [{ answer, asked: `${coach}, ${viewer}, ${question} : ${written(answer).join(' ')}`, wrong: wrongs(answer, context, viewer) }] : [];
    })));
}
