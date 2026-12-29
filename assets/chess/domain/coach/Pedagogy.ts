import type { Side } from '../board/Position.ts';
import type { Idea, IdeaKind } from './Reasoning.ts';

/**
 * What to tell a player, for their level. A coach does not say the same things to everyone: the basics
 * (develop, castle, the centre) help a beginner and bore a stronger player, who wants the structure and
 * the plans (the « expertise reversal effect » of Kalyuga: what guides a novice gets in an expert's way).
 * The bands follow the usual ratings; the spans of each idea, the progression of the Steps method
 * (Brunia and van Wijgerden): the material and the tactics first, the pawns and the plans later.
 */
export type Level = 'debutant' | 'intermediaire' | 'confirme';

export const LEVELS: readonly Level[] = ['debutant', 'intermediaire', 'confirme'];

/** The player's level from their rating (Lichess or Chess.com); without one, a beginner. */
export function levelOf(rating: number | null | undefined): Level {
    if (!rating) return 'debutant';
    if (rating < 1200) return 'debutant';
    if (rating < 1800) return 'intermediaire';
    return 'confirme';
}

/** From which level to which level an idea is worth saying. */
const SPAN: Record<IdeaKind, [Level, Level]> = {
    mistake: ['debutant', 'confirme'],
    mate: ['debutant', 'confirme'],
    mates: ['debutant', 'confirme'],
    tactic: ['debutant', 'confirme'],
    wins: ['debutant', 'confirme'],
    threat: ['debutant', 'confirme'],
    parries: ['debutant', 'confirme'],
    unpins: ['debutant', 'confirme'],
    pins: ['debutant', 'confirme'],
    structure: ['debutant', 'confirme'],
    passedPawn: ['debutant', 'confirme'],
    promotes: ['debutant', 'confirme'],
    trade: ['debutant', 'confirme'],
    kingActivity: ['debutant', 'intermediaire'],
    check: ['debutant', 'intermediaire'],
    recapture: ['debutant', 'debutant'],
    castles: ['debutant', 'debutant'],
    develops: ['debutant', 'debutant'],
    center: ['debutant', 'debutant'],
};

/** The ideas that come back move after move: said once, then left out for a while. */
export const ROUTINE: ReadonlySet<IdeaKind> = new Set<IdeaKind>(['develops', 'center', 'castles', 'kingActivity', 'recapture', 'check', 'passedPawn']);

/**
 * What a player takes in at once: how many ideas on a move (more than two, and nobody reads them), how many half-moves of a
 * line, unless it mates. A beginner follows one idea, over a move and its answer; a strong one reads the line to its end.
 */
export const LOAD: Readonly<Record<Level, { ideas: number; moves: number }>> = {
    debutant: { ideas: 1, moves: 3 },
    intermediaire: { ideas: 2, moves: 4 },
    confirme: { ideas: 2, moves: 5 },
};

export function spans(kind: IdeaKind, level: Level): boolean {
    const [from, until] = SPAN[kind];
    const at = LEVELS.indexOf(level);
    return at >= LEVELS.indexOf(from) && at <= LEVELS.indexOf(until);
}

/**
 * The ideas to say for a move, as many as this level takes in, the strongest first.
 * @param recent the kinds of ideas said on the last moves (the routine ones are not said again so soon)
 */
export function select(ideas: Idea[], level: Level, recent: readonly IdeaKind[] = [], viewer: Side | null = null): Idea[] {
    const kept = ideas
        .filter((idea) => spans(idea.kind, level))
        .map((idea) => {
            const routine = ROUTINE.has(idea.kind);
            // The opponent's routine moves interest the player less than their own.
            const weight = idea.salience - (routine && recent.includes(idea.kind) ? 30 : 0) - (routine && viewer !== null && idea.by !== viewer ? 10 : 0);
            return { idea, weight };
        })
        .filter(({ weight }) => weight >= 15)
        .sort((a, b) => b.weight - a.weight)
        .map(({ idea }) => idea);
    const out: Idea[] = [];
    for (const idea of kept) {
        if (out.length >= LOAD[level].ideas) break;
        if (out.length && redundant(out, idea)) continue;
        if (out.length && idea.salience < 30) continue;
        out.push(idea);
    }
    return out;
}

/** An idea that says again what a stronger one already says. */
function redundant(said: Idea[], idea: Idea): boolean {
    const kinds = new Set(said.map((i) => i.kind));
    if (idea.kind === 'check' || idea.kind === 'recapture' || kinds.has('mates')) return true;
    if (idea.kind === 'wins' && (kinds.has('tactic') || kinds.has('trade'))) return true;
    if (idea.kind === 'pins' && kinds.has('tactic')) return true;
    if (idea.kind === 'passedPawn' && said.some((i) => i.theme === 'promotion')) return true;
    if (idea.kind === 'parries' && kinds.has('unpins')) return true;
    if (idea.kind === 'threat' && kinds.has('tactic')) return true;
    // A piece one means to take is not offered in exchange.
    if (idea.kind === 'trade' && idea.detail === 'offer' && kinds.has('threat')) return true;
    return false;
}
