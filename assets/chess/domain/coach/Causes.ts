import { type Each, speaking, type Voice } from './Voice.ts';

/**
 * Why a move is a mistake, as a coach sorts them: not what the engine reads in it, but the habit that was missing. Each
 * cause has its rule, one sentence to take to the next game (the « blunder check » every coach teaches: checks, captures,
 * threats, and what the piece that moves was doing).
 */
export type Cause =
    /** The game is thrown away on the spot: the answer mates. */
    | 'mate'
    /** A won game given back: stalemate, a drawn ending. */
    | 'wasted'
    /** A piece put where it is taken. */
    | 'enPrise'
    /** A capture that costs more than it takes. */
    | 'exchange'
    /** It was attacked, or threatened, already. */
    | 'threat'
    /** The piece that moved (or was taken) was guarding something, or closing a line. */
    | 'guard'
    /** A pinned piece moved, or was counted on. */
    | 'pinned'
    /** Two targets at once: a fork, a skewer, a discovered attack. */
    | 'double'
    /** A piece with no square left. */
    | 'trapped'
    /** The king without shelter. */
    | 'king'
    /** Moves lost: a piece chased, pieces still at home. */
    | 'time'
    /** The technique of an ending. */
    | 'endgame'
    /** Something was there to take. */
    | 'chance'
    /** Nothing a club player could have told himself: better said than made up. */
    | 'subtle';

/** The rule of each cause: what to do, to Michel; what to ask oneself, to Véra. */
const LESSONS: Each<Readonly<Record<Exclude<Cause, 'subtle'>, string>>> = {
    michel: {
        mate: 'Avant de jouer, regarde tous les échecs qu’il peut donner.',
        wasted: 'Quand il n’a presque plus rien, laisse une case à son roi, ou donne échec.',
        enPrise: 'Avant de poser une pièce, regarde qui peut la prendre.',
        exchange: 'Avant de prendre, compte qui peut reprendre.',
        threat: 'Avant de jouer, demande-toi ce qu’il menace.',
        guard: 'Avant de bouger une pièce, regarde ce qu’elle protège.',
        pinned: 'Une pièce clouée ne compte plus comme défenseur, et elle ne bouge pas sans risque.',
        double: 'Méfie-toi quand deux de tes pièces peuvent être attaquées d’un seul coup.',
        trapped: 'Garde toujours une case de repli à tes pièces.',
        king: 'Un roi au centre ou sans pions devant lui, c’est la première cible.',
        time: 'Une pièce chassée, c’est un coup perdu.',
        endgame: 'En finale, le roi passe devant son pion.',
        chance: 'À chaque coup, regarde les échecs, puis les prises, puis les attaques.',
    },
    vera: {
        mate: 'Avant chaque coup : quels échecs peut-il donner ?',
        wasted: 'Il n’a presque plus rien ? Laisse une case à son roi, ou donne échec.',
        enPrise: 'Avant de poser une pièce : qui peut la prendre ?',
        exchange: 'Avant de prendre : qui peut reprendre ?',
        threat: 'Une question avant chaque coup : que veut-il ?',
        guard: 'Avant de bouger une pièce : que protège-t-elle ?',
        pinned: 'Ta pièce est clouée ? Elle ne défend plus, et ne bouge pas sans risque.',
        double: 'Un seul coup peut-il attaquer deux de tes pièces ?',
        trapped: 'Ta pièce a-t-elle une case de repli ? Gardes-en toujours une.',
        king: 'Qui protège ton roi ? Au centre ou sans pions devant lui, c’est la cible.',
        time: 'Avant de poser une pièce : qui pourra la chasser ?',
        endgame: 'En finale, qui passe devant ? Le roi, puis son pion.',
        chance: 'Échecs, prises, attaques : as-tu regardé les trois ?',
    },
};

/** The guard was not the piece that moved: it has been taken, lured or chased. */
const LONE_GUARD: Each<string> = { michel: 'Une pièce qui n’a qu’un défenseur tombe avec lui.', vera: 'Un seul défenseur ? S’il tombe, ta pièce tombe aussi.' };

/** The rule to remember, for the player who made the mistake; none when nothing can be told of it. */
export const lessonOf = ({ cause, fault }: { cause: Cause; fault?: string }, voice: Pick<Voice, 'coach'>): string | undefined =>
    (cause === 'subtle' ? undefined : cause === 'guard' && !fault ? LONE_GUARD[speaking(voice)] : LESSONS[speaking(voice)][cause]);
