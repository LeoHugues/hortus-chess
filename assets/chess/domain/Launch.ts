/** Against whom a game online is asked for (App\Play\OnlineSetup): a stranger, a friend, the first friend to come, someone by name. */
export type Against = 'niveau' | 'ami' | 'amis' | 'pseudo';

/** The value that stands for all one's friends, in place of the name of one. */
export const ANYONE = '*';

/** What the button of the « En ligne » tab does, as its words are named in templates/play/_online.html.twig. */
export function situationOf(against: Against, speed: string): string {
    if (isElsewhere(against, speed)) return `${against}-ailleurs`;
    return speed === 'correspondence' ? `${against}-differe` : against;
}

/** Lichess does not let an app look for a stranger in bullet nor in blitz: its own site does. */
export function isElsewhere(against: Against, speed: string): boolean {
    return against === 'niveau' && (speed === 'bullet' || speed === 'blitz');
}

/** The page of Lichess that looks for an opponent at this cadence ("3+2") as soon as it opens. */
export function poolUrl(cadence: string): string {
    return `https://lichess.org/#pool/${cadence}`;
}

/**
 * The family of cadences to fall back on when the one chosen is not allowed: the closest in order, the slower
 * one first (a bullet becomes a blitz). Null when none is allowed.
 */
export function closestFamily(families: readonly string[], allowed: readonly string[], current: string): string | null {
    const from = families.indexOf(current);
    return families
        .filter((family) => allowed.includes(family))
        .sort((a, b) => Math.abs(families.indexOf(a) - from) - Math.abs(families.indexOf(b) - from) || families.indexOf(b) - families.indexOf(a))[0] ?? null;
}
