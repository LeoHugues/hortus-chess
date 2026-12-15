/** Against whom a game online is asked for (App\Play\OnlineSetup): a stranger, a friend, someone by name. */
export type Against = 'niveau' | 'ami' | 'pseudo';

/** What the button of the « En ligne » tab does, as its words are named in templates/play/_online.html.twig. */
export function situationOf(against: Against, speed: string): string {
    return speed === 'correspondence' ? `${against}-differe` : against;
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
