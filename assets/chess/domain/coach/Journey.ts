import { isError, type MoveClass } from '../Review.ts';
import { see } from '../board/Exchange.ts';
import { Position, type Side } from '../board/Position.ts';
import type { Uci } from '../types.ts';
import type { Cause } from './Causes.ts';
import { contextAt } from './Commentary.ts';
import { AS_GOOD } from './Evidence.ts';
import { allowedTitle, doneTitle, type Find, findOf, findRule, keyOf, lessonOf, missedTitle, preyOf, remedyTitle, ruleOf, type Slip, slipTitle, teaserOf } from './Lessons.ts';
import { type Blow, type Mistake, readFeat } from './Mistake.ts';
import type { Level } from './Pedagogy.ts';
import { parried, type Praise, praiseOf } from './Praise.ts';
import { followUp, type Quiz, quizOf } from './Quiz.ts';
import type { Idea } from './Reasoning.ts';
import { type Context, lastMove, play, sansOf, sideOfFen, winFor } from './Scene.ts';
import type { StoryPly } from './Story.ts';
import type { Theme } from './Tagger.ts';
import { pays, taleOf } from './Unfolding.ts';
import { aside, type Each, frenchMove, speaking, type Voice } from './Voice.ts';

/**
 * The way through a reviewed game: the few moves of the player worth a stop, chosen as a coach would. What a move costs is
 * not enough: a coach also asks whether this player could have seen it, whether it turned the game, whether it comes back
 * game after game, and whether it teaches something the other stops do not. A player who only hears about mistakes stops
 * listening: one fine move at least is among them, when there is one.
 */
export type MomentKind =
    /** A mistake: something is lost. */
    | 'fault'
    /** Something was there to take. */
    | 'chance'
    /** A fine move, or the right answer to a mistake of the opponent's. */
    | 'fine';

export interface Pick {
    /** The player's move (its index from 0). */
    index: number;
    kind: MomentKind;
    /** What it teaches (Lessons.ts), and the rule to take away. */
    key: Slip | Find;
    rule: string;
    /** That rule as Michel has it, whoever speaks: two stops that share it teach the same thing, and both coaches stop at the same moves. */
    teaches: string;
    /** What the opponent's mistake it punishes was worth, when there is one (the move before). */
    gift: number;
    /** The move the game turned on. */
    turning: boolean;
    /** How many times this month the player has made this mistake, this one counted. */
    times: number;
    score: number;
}

/** A stop with what it was chosen for. */
interface Candidate extends Pick {
    mistake?: Mistake;
    /** What a fine move strikes, or punishes. */
    blow: Blow | null;
    punished?: Mistake | undefined;
}

/** How many times over the month before the game the player has made each mistake, by its name (lessonOf). */
export type Habits = Readonly<Record<string, number>>;

/** What is known besides the moves. */
export interface Background {
    habits?: Habits | undefined;
    /** The move the game is told by (Story.ts); null when it is told by none, undefined when it is not told. */
    told?: number | null;
}

/** The rule in the words of the one who speaks, and what it teaches. */
const ruled = (rule: (voice: Voice) => string, voice: Voice): { rule: string; teaches: string } => ({ rule: rule(voice), teaches: rule({ ...voice, coach: 'michel' }) });

/** What a mistake teaches, and its rule. */
const teachingOf = (mistake: Mistake, voice: Voice) => ({ kind: mistake.cause === 'chance' && mistake.blow ? 'chance' as const : 'fault' as const, key: keyOf(mistake), ...ruled((by) => ruleOf(mistake, by), voice) });

/** How many stops a player can take in: three for a beginner, five beyond. */
export const STOPS: Readonly<Record<Level, number>> = { debutant: 3, intermediaire: 5, confirme: 5 };

/** How far one has to look to see it: on the board, a move ahead with a name to it, or further. */
type Reach = 'glance' | 'look' | 'calculate';

/** What a thing within reach is worth to each level: what one cannot see yet is left for later, what one always sees too. */
const WORTH: Readonly<Record<Level, Record<Reach, number>>> = {
    debutant: { glance: 1, look: 0.7, calculate: 0.25 },
    intermediaire: { glance: 0.8, look: 1, calculate: 0.7 },
    confirme: { glance: 0.45, look: 0.9, calculate: 1 },
};
/** Below this, a stop teaches nothing. */
const LEAST = 3;
/** An opponent's mistake worth telling when it is punished (points of winning chances). */
const GIFT = 8;
/** A fine move that answers no mistake. */
const FEAT = 8;
/** Taking back what has just been taken is seen by everyone. */
const OBVIOUS = 0.5;
/** The same lesson again counts less than a new one; one the player keeps needing, more. */
const AGAIN = 0.5;
const HABIT = 1.3;
/** From how many times over that month a mistake is a habit. */
const OFTEN = 2;
/** A stop this near the one before it goes on with it (plies). */
const WAKE = 5;
/** Castling is early until then (plies). */
const EARLY = 24;

const SEEN: ReadonlySet<Blow['motif']> = new Set<Blow['motif']>(['take', 'retake', 'attack', 'chase']);
const GOOD: ReadonlySet<MoveClass> = new Set<MoveClass>(['great', 'best', 'excellent']);
const SOUND: ReadonlySet<MoveClass> = new Set<MoveClass>([...GOOD, 'good', 'book']);

function reachOf(blow: Blow | null | undefined, cause?: Cause): Reach {
    if (!blow) return 'look';
    // A move won is seen by fewer players than a piece in danger.
    if (blow.motif === 'chase' && blow.at === 0 && (cause === 'chance' || cause === 'time')) return 'look';
    if (blow.at > 0 || blow.motif === 'checks' || blow.motif === 'shelter' || (blow.motif === 'mate' && blow.line.moves.length > 1)) return 'calculate';
    return SEEN.has(blow.motif) || blow.motif === 'mate' ? 'glance' : 'look';
}

const mistakeIn = (ideas: readonly Idea[]) => ideas.find((idea) => idea.kind === 'mistake')?.mistake;

/** The tactics of the bubble (Tagger.ts), by what they teach; the others are read in the blow. */
export const THEMES: Readonly<Partial<Record<Theme, Find>>> = {
    fork: 'fork', discoveredAttack: 'discovery', doubleCheck: 'discovery', skewer: 'skewer', pin: 'pin', trappedPiece: 'trap', capturingDefender: 'defender', deflection: 'defender',
    hangingPiece: 'loose', promotion: 'promotion', exposedKing: 'checks',
};

/** What a fine move that answers no mistake teaches: the mate, what it strikes, or the tactic the bubble names further on. */
function featOf(ideas: readonly Idea[], blow: Blow | null, by: Side): Find | null {
    const own = ideas.filter((idea) => idea.by === by);
    if (own.some((idea) => idea.kind === 'mate' || idea.kind === 'mates')) return 'mate';
    const tactic = own.find((idea) => idea.kind === 'tactic');
    if (!tactic && !own.some((idea) => idea.kind === 'wins')) return null;
    return blow ? findOf(blow) : tactic?.theme ? THEMES[tactic.theme] ?? null : null;
}

const TAKEN: ReadonlySet<Find> = new Set<Find>(['loose', 'counted', 'cheaper', 'retake']);
/** A capture is no fine move when what it takes is given back at once: a trade, even the only one there was, wins nothing. */
const isKept = (key: Find, blow: Blow | null, context: Context, ideas: readonly Idea[]): boolean => !blow || !TAKEN.has(key) || (pays(taleOf(blow, context, ideas)) && !ideas.some(({ kind, detail, by }) => by === blow.by && kind === 'trade' && detail === 'even'));

/** A capture that only trades pieces: better than the move played, but nothing was there to win. */
const isTrade = ({ motif, takes, line }: Blow): boolean => motif === 'take' && takes === 0 && see(Position.fromFen(line.fen), line.moves[0]!.slice(0, 2), line.moves[0]!.slice(2, 4), true) <= 0;

/** What the answer to a mistake teaches: his capture did not hold, or the blow he allowed. */
const answerOf = ({ fault }: Mistake, blow: Blow): Find => (fault === 'took' && blow.takes === 0 ? 'retake' : findOf(blow));

/** What the coach can say of a move of the game (its index from 0): why, and what to play. */
export interface Answers {
    why(index: number): boolean;
    play(index: number): boolean;
}

/** @param me the player's side */
function pickMoments(plies: readonly StoryPly[], me: Side, voice: Voice, ideasAt: (index: number) => Idea[], { why }: Answers, { habits = {}, told }: Background): Candidate[] {
    const { level } = voice;
    const worth = WORTH[level];
    const mine = plies.flatMap((ply, index) => (sideOfFen(ply.fen) === me && ply.class ? [index] : []));
    const turn = told == null ? null : ownTurn(plies, told, me);
    /** The mistakes of this game so far, by their name. */
    const made = new Map<string, number>();
    const candidates = mine.flatMap((index): Candidate[] => {
        const ply = plies[index]!;
        const ideas = ideasAt(index);
        if (isError(ply.class)) {
            const mistake = mistakeIn(ideas);
            const lesson = mistake && lessonOf(mistake);
            if (!lesson) return [];
            const before = habits[lesson] ?? 0;
            const times = before + 1 + (made.get(lesson) ?? 0);
            // An inaccuracy is not kept from game to game (App\Review\ReviewRecorder).
            if (ply.class !== 'inaccuracy') made.set(lesson, (made.get(lesson) ?? 0) + 1);
            if (!why(index)) return [];
            const { cause, blow = null } = mistake;
            if (cause === 'chance' && blow && isTrade(blow)) return [];
            const often = before >= OFTEN ? HABIT : 1;
            const score = ply.loss * worth[reachOf(blow, cause)] * often * (ply.class === 'inaccuracy' ? 0.5 : 1);
            return [{ index, ...teachingOf(mistake, voice), gift: 0, turning: false, times, score, mistake, blow }];
        }
        if (!(index === turn ? SOUND : GOOD).has(ply.class!) || !why(index)) return [];
        const before = plies[index - 1];
        const punished = before && isError(before.class ?? 'good') ? mistakeIn(ideasAt(index - 1)) : undefined;
        const answered = punished?.blow?.line.moves[0] === ply.uci ? punished.blow : null;
        const gift = answered && before!.loss >= GIFT ? before!.loss : 0;
        if (!gift && ply.class !== 'great' && index !== turn) return [];
        const context = contextAt(plies, index);
        const blow = answered ?? readFeat(context);
        const key = answered ? answerOf(punished!, answered) : featOf(ideas, blow, me);
        if (!key || !isKept(key, blow, context, ideas)) return [];
        return [{ index, kind: 'fine', key, ...ruled((by) => findRule(key, by), voice), gift, turning: false, times: 0, score: (gift || FEAT) * worth[reachOf(blow)] * (key === 'retake' ? OBVIOUS : 1), blow, punished: answered ? punished : undefined }];
    });
    // Where the game turned: the move it is told by; when it is not told, the heaviest swing, whoever made it.
    const swing = ({ index, gift }: Pick) => gift || plies[index]!.loss;
    const turned = told === undefined ? candidates.reduce<Candidate | null>((top, pick) => (swing(pick) >= 15 && (!top || swing(pick) > swing(top)) ? pick : top), null) : candidates.find(({ index }) => index === turn);
    if (turned) turned.turning = true;

    const ranked = [...candidates].sort((a, b) => b.score - a.score || a.index - b.index);
    // It is a stop, however hard to see it was: the report speaks of it first.
    const kept: Candidate[] = turned ? [turned] : [];
    const left = new Set(ranked.filter((pick) => pick !== turned));
    while (kept.length < STOPS[level]) {
        let best: Candidate | null = null;
        let most = LEAST;
        for (const pick of left) {
            if (kept.some((other) => isSame(other, pick))) continue;
            // What a fine move goes on to win is told with it; the same thing seen twice is told once.
            if (pick.kind === 'fine' && kept.some((k) => k.kind === 'fine' && (k.teaches === pick.teaches || (!pick.gift && Math.abs(k.index - pick.index) <= WAKE)))) continue;
            const score = pick.score * (kept.some(({ teaches }) => teaches === pick.teaches) ? AGAIN : 1);
            if (score >= most && (!best || score > most)) [best, most] = [pick, score];
        }
        if (!best) break;
        left.delete(best);
        kept.push(best);
    }
    if (!kept.some((pick) => pick.kind === 'fine')) {
        const fine = ranked.find((pick) => pick.kind === 'fine') ?? quietly(plies, mine, why, me, voice, ideasAt);
        if (fine) {
            if (kept.length >= STOPS[level]) kept.pop();
            kept.push(fine);
        }
    }
    return kept.sort((a, b) => a.index - b.index);
}

/** The same piece in danger, or there to take, a move or two later: it is told once. */
const isSame = (a: Candidate, b: Candidate): boolean => a.kind === b.kind && !!a.blow && !!b.blow && Math.abs(a.index - b.index) <= WAKE && preyOf(a.blow).square === preyOf(b.blow).square;

/** The player's move behind the one the game is told by: his own, his answer to a mistake, or the move that let the opponent's happen. */
function ownTurn(plies: readonly StoryPly[], told: number, me: Side): number {
    const ply = plies[told];
    if (!ply || sideOfFen(ply.fen) === me) return told;
    return isError(ply.class) ? told + 1 : told - 1;
}

/**
 * No fine move stands out: the soundest there was. A piece won; a threat answered, or a piece attacked, when another move would
 * have been worse; and for a beginner, castling, that many put off until it is too late: it speaks for itself, there is no
 * « Pourquoi ? » to it.
 */
function quietly(plies: readonly StoryPly[], mine: readonly number[], why: Answers['why'], me: Side, voice: Voice, ideasAt: (index: number) => Idea[]): Candidate | null {
    const sound = mine.filter(why).flatMap((index): Candidate[] => {
        const ply = plies[index]!;
        if (!ply.class || !GOOD.has(ply.class)) return [];
        const { best, second } = ply.evidence ?? {};
        const only = ply.class === 'great' ? 15 : best?.moves[0] === ply.uci && second ? winFor(best, me) - winFor(second, me) : 0;
        const context = contextAt(plies, index);
        const own = ideasAt(index).filter((idea) => idea.by === me);
        const strikes = own.some(({ kind }) => kind === 'wins' || kind === 'tactic' || kind === 'threat') ? readFeat(context) : null;
        const blow = strikes && isKept(findOf(strikes), strikes, context, own) ? strikes : null;
        const wins = !!blow && own.some(({ kind }) => kind === 'wins' || kind === 'tactic');
        // Taking back a piece for the one just lost is no exploit.
        if (!wins && (only < AS_GOOD || (lastMove(context)?.captured && play(ply.fen, ply.uci)?.captured))) return [];
        const key: Find | null = blow ? findOf(blow) : parried(context, own, voice) ? 'parry' : null;
        return key ? [{ index, kind: 'fine', key, ...ruled((by) => findRule(key, by), voice), gift: 0, turning: false, times: 0, score: only, blow }] : [];
    });
    const [soundest] = sound.sort((a, b) => b.score - a.score);
    if (soundest) return { ...soundest, score: LEAST };
    const castled = voice.level === 'debutant' ? mine.find((index) => index < EARLY && SOUND.has(plies[index]!.class!) && plies[index]!.san.startsWith('O-O')) : undefined;
    return castled === undefined ? null : { index: castled, kind: 'fine', key: 'castles', ...ruled((by) => findRule('castles', by), voice), gift: 0, turning: false, times: 0, score: LEAST, blow: null };
}

/** The two rules of the game: the one to work on first, then the one to keep, of the fine move one remembers it for. */
export function keepers<T extends Pick>(moments: readonly T[]): T[] {
    const byScore = [...moments].sort((a, b) => Number(b.kind === 'fine' && b.turning) - Number(a.kind === 'fine' && a.turning) || b.score - a.score);
    const work = byScore.find((moment) => moment.kind !== 'fine');
    const others = byScore.filter((moment) => moment !== work && moment.teaches !== work?.teaches);
    const keep = others.find((moment) => moment.kind === 'fine') ?? others[0];
    return [work, keep].filter((moment): moment is T => !!moment);
}

/** A move and where it leads: two of them are compared for a strong player. */
export interface Compared {
    san: string;
    cp: number | null;
    mate: number | null;
    /** The moves after it. */
    line: string[];
    best: boolean;
}

/** A stop of the review, with all that is said there. */
export interface Moment extends Pick {
    /** Why the engine's move was better, by the name of the habit (Causes.ts); none for a fine move. */
    cause: Cause | null;
    /** Its title before the player has looked: it gives nothing away. */
    teaser: string;
    /** The lesson, once he has. */
    lesson: string;
    /** The title of what to play instead; none for a fine move, or when nothing can be said of it. */
    remedy: string | null;
    /** What the coach says of a fine move as one comes to it, where the bubble has less to say. */
    praise: Praise | null;
    quiz: Quiz | null;
    /** The best move, and the one played. */
    compared: Compared[];
}

function compare(ply: StoryPly): Compared[] {
    const { best, reply } = ply.evidence ?? {};
    if (!best || best.moves[0] === ply.uci) return [];
    const sans = sansOf(ply.fen, best.moves.slice(0, 5));
    const after = play(ply.fen, ply.uci)?.after;
    const row = (san: string, line: string[], { cp, mate }: { cp: number | null; mate: number | null }, isBest: boolean): Compared => ({ san: frenchMove(san), cp, mate, line: line.map(frenchMove), best: isBest });
    return [row(sans[0] ?? '', sans.slice(1), best, true), row(ply.san, after ? sansOf(after, (reply?.moves ?? []).slice(0, 4)) : [], ply, false)];
}

/** What a strong player is told of a fine move, when it comes from the wrong recapture, or when there was more to see. */
const RETAKES: Each<string> = { michel: 'Plusieurs façons de reprendre ? Compare ce que chacune abandonne.', vera: 'Avec quoi reprendre ? Compare ce que chaque pièce abandonne.' };
const IN_BETWEEN: Each<string> = { michel: 'Après une prise, cherche la prise intermédiaire avant de reprendre.', vera: 'Avant de reprendre : une autre prise menace-t-elle plus fort ?' };

/** The stops of a game, ready to be told. */
export function journeyOf(plies: readonly StoryPly[], voice: Voice, ideasAt: (index: number) => Idea[], answers: Answers, background: Background = {}): Moment[] {
    const me: Side = voice.viewer === 'black' ? 'b' : 'w';
    return pickMoments(plies, me, voice, ideasAt, answers, background).map(({ mistake, blow, punished, ...pick }): Moment => {
        if (mistake) return stopAt(pick, mistake, plies, answers.play(pick.index), voice);
        const context = contextAt(plies, pick.index);
        return { ...pick, ...admired(pick.key as Find, blow, punished, plies, pick.index, ideasAt(pick.index), voice), ...(voice.level === 'confirme' ? further(followUp(context, voice), voice) : { quiz: null }) };
    });
}

/**
 * A mistake as a stop, whether or not the way goes by it: wherever it is met again (« Mes erreurs », a session, a puzzle
 * missed), it has the same title, the same question, the same rule.
 * @param explained whether anything can be said of the move to play
 */
export const momentOf = (plies: readonly StoryPly[], index: number, mistake: Mistake, explained: boolean, voice: Voice): Moment =>
    stopAt({ index, ...teachingOf(mistake, voice), gift: 0, turning: false, times: 1, score: plies[index]!.loss }, mistake, plies, explained, voice);

const stopAt = (pick: Pick, mistake: Mistake, plies: readonly StoryPly[], explained: boolean, voice: Voice): Moment =>
    ({ ...pick, ...missed(mistake, plies[pick.index]!, explained, voice), quiz: quizOf(contextAt(plies, pick.index), mistake, { explained, rival: rivalOf(plies[pick.index + 1]) }, voice) });

/** What else would have punished the move: the opponent's second choice, when it is as good as the first. */
function rivalOf(next: StoryPly | undefined): Uci | null {
    const { best, second } = next?.evidence ?? {};
    const side = next && sideOfFen(next.fen);
    return side && best && second && winFor(best, side) - winFor(second, side) <= AS_GOOD ? second.moves[0] ?? null : null;
}

/** A mistake, or a chance. @param explained whether anything can be said of the move to play */
function missed(mistake: Mistake, ply: StoryPly, explained: boolean, voice: Voice): Omit<Moment, keyof Pick | 'quiz'> {
    const best = ply.evidence?.best?.moves[0] as Uci | undefined;
    const bestSan = best ? play(ply.fen, best)?.san ?? null : null;
    const { cause, blow } = mistake;
    return {
        cause,
        teaser: teaserOf(mistake, ply.san, voice),
        lesson: cause === 'chance' && blow ? missedTitle(blow, bestSan ?? '', voice) : slipTitle(mistake, ply.san, voice),
        remedy: explained ? remedyTitle(mistake, bestSan, voice) : null,
        praise: null,
        compared: voice.level === 'confirme' ? compare(ply) : [],
    };
}

/** A fine move. */
function admired(key: Find, blow: Blow | null, punished: Mistake | undefined, plies: readonly StoryPly[], index: number, ideas: readonly Idea[], voice: Voice): Omit<Moment, keyof Pick | 'quiz'> & Partial<ReturnType<typeof ruled>> {
    const context = contextAt(plies, index);
    const slip = voice.level === 'confirme' && punished && blow && (blow.takes === 0 || blow.motif === 'mate') ? plies[index - 1]! : null;
    const title = (slip && allowedTitle(blow!, punished!, aside(slip.san, sideOfFen(slip.fen)), voice)) ?? doneTitle(key, blow, voice);
    return {
        cause: null,
        teaser: title,
        lesson: title,
        remedy: null,
        praise: key === 'parry' ? parried(context, ideas, voice) : blow && praiseOf(key, blow, punished, context, ideas, voice),
        compared: [],
        ...(slip && punished!.remedy?.does === 'retakesWith' ? ruled((by) => RETAKES[speaking(by)], voice) : {}),
    };
}

/** The rest of a combination, for one who has played its first move: the question has its own rule. */
const further = (quiz: Quiz | null, voice: Voice): { quiz: Quiz | null } & Partial<ReturnType<typeof ruled>> => (quiz ? { quiz, ...ruled((by) => IN_BETWEEN[speaking(by)], voice) } : { quiz });
