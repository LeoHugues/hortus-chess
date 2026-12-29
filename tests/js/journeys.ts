import { Chess } from 'chess.js';
import { contextAt } from '../../assets/chess/domain/coach/Commentary.ts';
import { demonstrate, type Demonstration, type Question } from '../../assets/chess/domain/coach/Demonstration.ts';
import { type CoachedPly, type CoachOptions, GameCoach } from '../../assets/chess/domain/coach/GameCoach.ts';
import { journeyOf, type Moment } from '../../assets/chess/domain/coach/Journey.ts';
import type { Level } from '../../assets/chess/domain/coach/Pedagogy.ts';
import { type Context, type Idea, type PlyInput, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import type { StoryPly } from '../../assets/chess/domain/coach/Story.ts';
import { phaseStarts } from '../../assets/chess/domain/GameReport.ts';
import type { CoachName } from '../../assets/chess/domain/coach/Voice.ts';
import { isError } from '../../assets/chess/domain/Review.ts';
import type { Color } from '../../assets/chess/domain/types.ts';
import fixture from './fixtures/partie-a45-differee.json';

/** The way through a review (Journey.ts), on the reference game and on the moves kept in the fixtures. */
export const LEVELS: readonly Level[] = ['debutant', 'intermediaire', 'confirme'];

export const plies = fixture.plies as unknown as Array<CoachedPly & StoryPly>;
export const moves = plies.map(({ fen, uci }) => ({ before: fen, lan: uci }));
export const phases = phaseStarts([plies[0]!.fen, ...plies.map(({ fen, san }) => new Chess(fen).move(san).after)]);

const coaches = new Map<string, GameCoach>();
/** What there is to see in a move is the same for every reader, and for both coaches: it is worked out once. */
let ideas: unknown;
/** The reference game, read by one of its players: White won it. */
export function coachOf(viewer: Color, level: Level, options: Partial<CoachOptions> = {}): GameCoach {
    const key = JSON.stringify([viewer, level, options]);
    if (!coaches.has(key)) {
        const coach = GameCoach.of(plies, moves, phases, { viewer, level, result: viewer === 'white' ? 'win' : 'loss', ...options })!;
        ideas ??= (coach as unknown as { ideas: unknown }).ideas;
        coaches.set(key, Object.assign(coach, { ideas }));
    }
    return coaches.get(key)!;
}

const sanOf = ({ fen, uci }: PlyInput): string => new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;

interface Told {
    coach?: CoachName;
    /** The move the game is told by (Story.ts), if it is. */
    told?: number;
    /** The ideas of each move, when they have been worked out already. */
    read?: Map<number, Idea[]>;
}

/** The stops of a game made by hand, or of a few moves of one. */
export function journeyIn(game: readonly PlyInput[], viewer: Color, level: Level, { coach = 'michel', told, read = new Map() }: Told = {}): Moment[] {
    const voice = { viewer, level, coach };
    const story = storyOf(game);
    const ideasAt = (index: number): Idea[] => {
        if (!read.has(index)) read.set(index, reason(contextAt(story, index)));
        return read.get(index)!;
    };
    const answered = new Map<string, Demonstration | null>();
    const asked = (index: number, question: Question): Demonstration | null => {
        const key = `${index}${question}`;
        if (!answered.has(key)) answered.set(key, demonstrate(contextAt(story, index), ideasAt(index), question, voice));
        return answered.get(key)!;
    };
    const answers = { why: (index: number) => !!asked(index, 'why'), play: (index: number) => !!asked(index, 'play') && !asked(index, 'play')!.bare };
    return journeyOf(story, voice, ideasAt, answers, told === undefined ? {} : { told });
}

const storyOf = (game: readonly PlyInput[]): StoryPly[] => game.map((input) => ({ ...input, san: sanOf(input), loss: isError(input.class ?? 'good') ? 20 : 0, cp: null, mate: null }));

const thought = new WeakMap<Context, Map<number, Idea[]>>();
/** A move of the fixtures as the stop of a game of two or three moves; null when it teaches nothing. */
export function stopOf(context: Context, level: Level, coach: CoachName = 'michel'): { moment: Moment; plies: StoryPly[]; reader: Color } | null {
    const { ply, previous, earlier } = context;
    const game = storyOf([...(previous && earlier ? [earlier] : []), ...(previous ? [previous] : []), ply]);
    const reader: Color = ply.fen.split(' ')[1] === 'w' ? 'white' : 'black';
    const last = game.length - 1;
    const read = thought.get(context) ?? new Map<number, Idea[]>();
    thought.set(context, read);
    const moment = journeyIn(game, reader, level, { coach, told: last, read }).find(({ index }) => index === last);
    return moment ? { moment, plies: game, reader } : null;
}

export const plain = (html: string): string => html.replace(/<[^>]+>/g, '').replace(/\u00a0/g, ' ');
