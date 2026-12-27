import { Chess, type Move } from 'chess.js';
import { see } from '../board/Exchange.ts';
import { distance, fileOf, other, Position, rankOf, type Role, type Side, VALUE } from '../board/Position.ts';
import { pawnStructure } from '../board/Structure.ts';
import type { MoveClass } from '../Review.ts';
import type { Square, Uci } from '../types.ts';
import { type Cast, castOf, falling } from './Cast.ts';
import { nullMoveFen, type ProbeLine, scoreFor, THREAT_GAIN } from './Evidence.ts';
import { TacticalLine } from './Line.ts';
import { readLine } from './LineReading.ts';
import { type Mistake, readAnswer, readMistake, type Remedy } from './Mistake.ts';
import { type Actor, actor, type Context, type IdeaLine, ideaLine, play, type PlyInput, sideOfFen, winFor } from './Scene.ts';
import { cook, mateTheme, type Theme } from './Tagger.ts';
import { evenOut, type Toll, tollBetween, WORTH } from './Toll.ts';

/**
 * Why a move matters, as typed ideas and not yet words: the coach's reasoning. It reads the evidence the
 * engine left (Evidence.ts) the way the « concept-guided » commentary does (Kim et al., NAACL 2025):
 * what changed between before and after the move. A mistake has its own reading (Mistake.ts): which piece
 * is lost, since when, by what. The tactics are named by Lichess's own tagger (Tagger.ts); the exchanges by
 * the SEE (board/Exchange.ts); the pawns by the usual structure terms (board/Structure.ts).
 *
 * Words come later (Words.ts), and the choice of what to say for the player's level (Pedagogy.ts).
 */
export type { Actor, Context, IdeaLine, PlyInput } from './Scene.ts';

export type IdeaKind =
    | 'mistake' | 'better' | 'answer'
    | 'mate' | 'mates' | 'tactic' | 'wins' | 'trade' | 'recapture' | 'threat' | 'parries'
    | 'unpins' | 'pins' | 'structure' | 'passedPawn' | 'promotes' | 'castles' | 'develops' | 'center' | 'kingActivity' | 'check';

export interface Idea {
    kind: IdeaKind;
    /** The side the idea works for: the mover, or the opponent (the punishment of a mistake, a threat it ignores). */
    by: Side;
    /** How much it is worth saying, 0–100: the strongest ideas first. */
    salience: number;
    /** The pieces involved, in an order each kind documents in Words.ts. */
    actors: Actor[];
    theme?: Theme;
    /** The moves that show it. */
    line?: IdeaLine;
    /** For a tactic: how many moves of the line are played when the actors stand as told (Cast.ts). Without a theme, the actor is the piece that falls. */
    at?: number;
    /**
     * The line is the one where the opponent takes back the obvious way (« if he takes back, … »); `fell`:
     * the move commented is that recapture, the trap closed.
     */
    branch?: 'if' | 'fell';
    /** Material won by `by`, in pawns. */
    gain?: number;
    /** The same in pieces: what `by` gives and gets. */
    toll?: Toll | null;
    /**
     * A detail the words need: « queens » for an exchange of queens, « even » for a piece taken in exchange for the one
     * just lost elsewhere, « doubled » pawns, « exchange » for the quality, « loose » for a piece taken that nothing
     * defended, « back » when it does not make up for what was just lost; for a mate no one can stop, « next » when it is the
     * opponent's, « only » when a single move is left before it, « threat » when it is ready; for the answer to a mistake,
     * « found » when it was played, « told » when the reason has named it.
     */
    detail?: string;
    /** For an exchange: the material the side is ahead by (every exchange brings it closer to the win). */
    ahead?: number;
    /** Why the move is a mistake, for it and for the move that was better. */
    mistake?: Mistake;
    /** An inaccuracy no one could explain in a sentence: nothing serious. */
    light?: boolean;
    /** What the answer to a mistake does, when the reason has not named it. */
    remedy?: Remedy;
    /** What the better move, or the answer, does (the first idea of its own reasoning), when nothing else tells. */
    simple?: Idea;
    /** A move nearly as good as the better one, and easier to understand. */
    simpler?: { line: IdeaLine; simple: Idea };
}

/** The themes worth naming to a player, the most telling first. */
export const TEACHABLE: readonly Theme[] = [
    'smotheredMate', 'backRankMate', 'anastasiaMate', 'arabianMate', 'hookMate', 'bodenMate', 'doubleBishopMate', 'dovetailMate',
    'capturingDefender', 'fork', 'skewer', 'discoveredAttack', 'doubleCheck', 'pin', 'deflection', 'attraction', 'trappedPiece',
    'xRayAttack', 'intermezzo', 'interference', 'clearance', 'promotion', 'underPromotion', 'sacrifice', 'exposedKing',
];

/** Names for the way a line is played: when the move simply takes a piece there to take, that is what to say. */
const INCIDENTAL: readonly Theme[] = ['deflection', 'attraction', 'xRayAttack', 'intermezzo', 'interference', 'clearance', 'exposedKing'];

const ERRORS: readonly MoveClass[] = ['inaccuracy', 'mistake', 'miss', 'blunder'];
/** A threat or a parry counts when it moves the winning chances by this much (in points of 100). */
export const THREAT_WIN = 10;

interface Found {
    /** None when no name fits that the board can show. */
    theme?: Theme;
    /** The pieces that show it; a mate speaks for itself. */
    cast: Cast | null;
    gain: number;
    toll: Toll | null;
    line: TacticalLine;
}

/**
 * What a line told for its `pov` is about, with the material it wins: the best teachable theme among those whose pieces
 * can be shown, for a name with nothing to see on the board teaches nothing.
 */
function tactic(line: TacticalLine | null): Found | null {
    const cut = line?.endingOnPov();
    if (!line || !cut || cut.nodes.length < 2) return null;
    // Counted for the one who loses it: the piece the first move takes, the one the words are about, stays in the count.
    const taken = cut.nodes[1]!.move.captured as Role | undefined;
    const toll = tollBetween(...line.span(), other(line.pov), taken ?? null);
    const found = { gain: line.gain(), toll: toll && { lost: toll.won, won: toll.lost }, line: cut };
    const themes = cook(cut);
    // A king without its pawns is a theme of attacks with the heavy pieces, not of endgames.
    const queens = cut.nodes[0]!.after.all(cut.pov).some(([, p]) => p.role === 'q');
    for (const theme of TEACHABLE) {
        if (!themes.includes(theme) || (theme === 'exposedKing' && !queens)) continue;
        const cast = castOf(cut, theme);
        if (cast || theme.endsWith('Mate')) return { ...found, theme, cast };
    }
    return { ...found, cast: null };
}

/** A tactic in an idea: its name, its pieces and when they are in place, what it wins. */
const told = ({ theme, cast, gain, toll }: Found): Pick<Idea, 'actors' | 'at' | 'theme' | 'gain' | 'toll'> => ({ actors: [], ...cast, ...(theme ? { theme } : {}), gain, toll });

const decisive = (found: Found | null, minimum: number): found is Found => !!found && (found.gain >= minimum || !!found.theme?.endsWith('Mate'));

/** Whether a recapture falls into a trap, and not merely into a second one on the same square. */
const isTrap = ({ theme, line: { nodes } }: Found) => !!theme || (!!nodes[3] && nodes[3].move.to !== nodes[2]!.move.to);

/** Whether a line merely starts by taking a piece that was there to take, whatever its name. */
const isPlainCapture = ({ gain }: Found, board: Position, move: Move) => !!move.captured && gain - see(board, move.from, move.to) < 2;

/** The piece the opponent's last move took, when a move takes back on that square. */
function takenBefore(previous: PlyInput | null | undefined, move: Move): Role | null {
    if (!previous || previous.uci.slice(2, 4) !== move.to || !move.captured) return null;
    return (play(previous.fen, previous.uci)?.captured as Role | undefined) ?? null;
}
const isRecapture = (previous: PlyInput | null | undefined, move: Move) => takenBefore(previous, move) !== null;

/** What a capture does: an exchange, a piece won, a recapture. */
/** The piece the opponent's last move has just won elsewhere: what a capture takes next comes in exchange, before it is a gain. */
function justLost(previous: PlyInput | null | undefined, earlier: PlyInput | null | undefined, move: Move): Role | null {
    const last = previous && play(previous.fen, previous.uci);
    if (!last?.captured || last.to === move.to) return null;
    // Unless it answered a capture worth as much.
    const first = earlier && play(earlier.fen, earlier.uci)?.captured;
    return VALUE[last.captured as Role] > (first ? VALUE[first as Role] : 0) ? (last.captured as Role) : null;
}

function readCapture(before: Position, move: Move, { previous, earlier }: Context, reply: readonly Uci[]): Idea | null {
    if (!move.captured) return null;
    const mover = move.color;
    const taken: Actor = { square: move.to, role: move.captured as Role, side: other(mover) };
    const piece = actor(before, move.from)!;
    const worth = see(before, move.from, move.to);
    const answered = reply[0]?.slice(2, 4) === move.to;
    // Taking back is no gain, unless the opponent took with a piece worth much more than what it won.
    const lent = takenBefore(previous, move);
    const balance = worth - (lent ? VALUE[lent] : 0);
    if (lent && balance < 2) return { kind: 'recapture', by: mover, salience: 22, actors: [piece, taken] };
    if (answered && Math.abs(balance) <= 1 && VALUE[taken.role] >= 3) {
        const queens = taken.role === 'q' && piece.role === 'q';
        return { kind: 'trade', by: mover, salience: queens ? 62 : 42, actors: [piece, taken], ...(queens ? { detail: 'queens' } : {}) };
    }
    if (balance > 0) {
        // A piece won outright comes before what the move threatens, or parries; a pawn, after.
        const salience = balance >= 2 ? 74 + Math.min(balance, 6) : 49;
        const lost = justLost(previous, earlier, move);
        const total = balance - (lost ? VALUE[lost] : 0);
        if (lost && total < 2 && WORTH[lost] === WORTH[taken.role]) return { kind: 'trade', by: mover, salience, actors: [piece, taken], detail: 'even' };
        // Told in pieces when it stops there: the piece taken for nothing, or for the one that took it.
        const given = VALUE[taken.role] === worth ? [] : VALUE[taken.role] - VALUE[piece.role] === worth ? [piece.role] : null;
        if (lost && total < 2) return { kind: 'wins', by: mover, salience, actors: [piece, taken], gain: balance, toll: given && { won: [taken.role], lost: given }, detail: 'back' };
        const exchange = taken.role === 'r' && (piece.role === 'n' || piece.role === 'b') && answered;
        const loose = !lent && before.isHanging(move.to);
        const paid = [lent, lost].filter((role) => role !== null);
        return { kind: 'wins', by: mover, salience, actors: [piece, taken], gain: total, toll: given && evenOut([...paid, ...given], [taken.role]), ...(exchange && !lost ? { detail: 'exchange' } : loose ? { detail: 'loose' } : {}) };
    }
    return null;
}

/**
 * The ideas of a move, every one the evidence supports, the strongest first. Pedagogy.ts then keeps those
 * the player should hear.
 */
export function reason(context: Context): Idea[] {
    const { ply, previous, earlier } = context;
    const chess = new Chess(ply.fen);
    let move: Move;
    try {
        move = chess.move({ from: ply.uci.slice(0, 2), to: ply.uci.slice(2, 4), promotion: ply.uci[4] });
    } catch {
        return [];
    }
    const mover: Side = move.color;
    const opponent = other(mover);
    const before = Position.fromFen(ply.fen);
    const after = Position.fromFen(move.after);
    const evidence = ply.evidence ?? {};
    const reply = evidence.reply?.moves ?? [];
    const ideas: Idea[] = [];
    const error = ply.class !== null && ERRORS.includes(ply.class);
    const moved = actor(after, move.to)!;

    if (chess.isCheckmate()) {
        const found = previous ? tactic(TacticalLine.play(previous.fen, [previous.uci, ply.uci])) : null;
        ideas.push({ kind: 'mate', by: mover, salience: 100, actors: [moved], ...(found?.theme?.endsWith('Mate') ? { theme: found.theme } : {}) });
        return ideas;
    }

    const capture = readCapture(before, move, context, reply);

    // —— A mistake: why, what was better, and the answer. ——
    if (error) {
        const mistake = readMistake(context);
        const subtle = !mistake || mistake.cause === 'subtle';
        // A recapture into the trap the opponent's capture set, when the answer says nothing plainer.
        const trap = previous && (subtle || mistake.cause === 'chance') && isRecapture(previous, move) ? closedTrap(previous, ply, earlier ?? null) : null;
        // Nothing to say of its own: the pawns it ruins, the exchange it makes.
        const damage = subtle ? lastingDamage(ply.fen, [ply.uci, ...reply], mover) : null;
        if (trap) ideas.push(trap);
        else if (damage) ideas.push({ ...damage, by: opponent, salience: 84 });
        else if (subtle && capture?.kind === 'trade') ideas.push(capture);
        else if (mistake) ideas.push({ kind: 'mistake', by: mistake.blow?.by ?? mover, salience: 86, actors: piecesOf(mistake), mistake, ...(mistake.blow ? { line: mistake.blow.line } : {}), ...(subtle && ply.class === 'inaccuracy' ? { light: true } : {}) });
        const better = mistake ? betterMove(mistake, context, subtle && ply.class === 'inaccuracy') : null;
        if (better) ideas.push(better);
        if (reply[0]) {
            const named = trap ? trap.line?.moves[2] : damage || mistake?.cause === 'chance' ? null : mistake?.blow?.line.moves[0];
            const told = named === reply[0];
            const found = context.next === reply[0];
            const remedy = told ? null : readAnswer(ply);
            const simple = remedy?.does === 'plain' ? purposeOf(evidence.reply!, { ply: { ...ply, fen: move.after }, previous: ply, earlier: previous ?? null }, PRINCIPLES) : null;
            ideas.push({ kind: 'answer', by: opponent, salience: 36, actors: [], line: ideaLine(move.after, reply, 1), ...(found || told ? { detail: [found ? 'found' : '', told ? 'told' : ''].filter(Boolean).join(' ') } : {}), ...(remedy ? { remedy } : {}), ...(simple ? { simple } : {}) });
        }
        return finish(ideas);
    }

    // A mate no one can stop: nothing else matters.
    const mate = forcedMate(ply, move);
    if (mate?.by === opponent) return [mate];
    if (mate) ideas.push(mate);

    // —— What the move does. ——
    // A tactic it starts (its own line, or the line if the opponent takes back the obvious way).
    if (previous) {
        const played = evidence.reply ? tactic(TacticalLine.play(previous.fen, [previous.uci, ply.uci, ...reply], evidence.reply.won)) : null;
        const plain = capture?.kind === 'wins' && (capture.gain ?? 0) >= 2;
        const branchLine = evidence.recaptures?.find((r) => r.of === 'played')?.line;
        const branchWorks = branchLine && evidence.reply && scoreFor(branchLine, mover) - scoreFor(evidence.reply, mover) >= THREAT_GAIN;
        const branch = branchWorks ? tactic(TacticalLine.play(previous.fen, [previous.uci, ...branchLine!.moves])) : null;
        if (decisive(branch, 2) && isTrap(branch) && (branch.theme || !plain)) {
            // A piece won outright is told first, then what would come of taking back.
            ideas.push({ kind: 'tactic', by: mover, salience: plain ? 73 : branch.theme ? 84 : 66, ...told(branch), line: ideaLine(ply.fen, branchLine!.moves), branch: 'if' });
        } else if (decisive(played, 2) && !(isPlainCapture(played, before, move) && (capture?.kind === 'wins' || capture?.kind === 'trade' || INCIDENTAL.includes(played.theme!)))) {
            // Without a name, the piece that falls; before the promotion of a pawn that is not on its way yet. Not one given
            // up to win: the side it falls to must be the one that is well.
            const fallen = move.captured || winFor(evidence.reply!, mover) < 50 ? null : falling(played.line);
            const falls = fallen && played.toll?.won.includes(fallen.role) ? fallen : null;
            const far = played.theme === 'promotion' && ![1, 6].includes(rankOf(played.cast!.actors[0]!.square));
            const found: Found = falls && (!played.theme || far) ? { ...played, theme: undefined, cast: { actors: [falls], at: 1 } } : played;
            // A pawn that has just become a queen says it by itself.
            if (found.cast && !(found.theme === 'promotion' && move.promotion)) ideas.push({ kind: 'tactic', by: mover, salience: 82, ...told(found), line: ideaLine(ply.fen, [ply.uci, ...reply]) });
        }
    }

    if (capture) ideas.push(capture);

    // An exchange offered: the opponent's best answer takes the piece, and it is taken back.
    let offered: Square | null = null;
    if (!move.captured && reply[0]?.slice(2, 4) === move.to && reply[1]?.slice(2, 4) === move.to && VALUE[moved.role] >= 3) {
        const taker = actor(after, reply[0].slice(0, 2));
        if (taker && VALUE[taker.role] === VALUE[moved.role]) {
            ideas.push({ kind: 'trade', by: mover, salience: 40, actors: [moved, taker], detail: 'offer' });
            offered = taker.square;
        }
    }
    // Trading when ahead: every exchange brings the win closer.
    const ahead = before.materialDiff(mover);
    for (const idea of ideas) {
        if (idea.kind === 'trade' && idea.detail !== 'even' && ahead >= 2) Object.assign(idea, { ahead, salience: idea.salience + 12 });
    }

    // The threat it makes.
    const threat = standingThreat(ply);
    // The two pieces look at each other: it is the exchange that is offered, not the piece that is threatened.
    if (threat && threat.actors[0]?.square !== offered) ideas.push(threat);

    // The opponent's threat it answers.
    const theirs = previous ? standingThreat(previous) : null;
    if (theirs && reply[0] !== theirs.line?.moves[0] && !ideas.some((i) => i.kind === 'tactic')) {
        ideas.push({ ...theirs, kind: 'parries', by: mover, salience: 60 });
    }

    // Pins: one on its own pieces undone, one on the opponent's made.
    const worth = (pinned: Actor | null, behind: Actor | null) => !!pinned && !!behind && pinned.role !== 'p' && (behind.role === 'k' || behind.role === 'q' || behind.role === 'r');
    for (const pin of before.pinsOn(mover).filter((p) => before.holds(p))) {
        const pinned = actor(after, pin.pinned);
        const behind = actor(after, pin.behind) ?? actor(before, pin.behind);
        if (pin.pinned === move.from || !pinned || pinned.side !== mover || !worth(pinned, behind)) continue;
        if (after.pinsOn(mover).some((p) => p.pinned === pin.pinned)) continue;
        const pinner = actor(after, pin.pinner);
        if (!pinner || pinner.side === mover) continue;
        ideas.push({ kind: 'unpins', by: mover, salience: 56, actors: [moved, pinned, behind!, pinner] });
        break;
    }
    const newPin = after.pinsOn(opponent).find((p) => p.pinner === move.to && after.holds(p) && !before.pinsOn(opponent).some((q) => q.pinned === p.pinned && q.pinner === p.pinner));
    if (newPin && worth(actor(after, newPin.pinned), actor(after, newPin.behind))) {
        const behind = after.at(newPin.behind)!;
        ideas.push({ kind: 'pins', by: mover, salience: newPin.absolute || behind.role === 'q' ? 52 : 40, actors: [moved, actor(after, newPin.pinned)!, actor(after, newPin.behind)!], ...(newPin.absolute ? { detail: 'absolute' } : {}) });
    }

    // The pawns: a structure ruined by the recapture forced, a passed pawn.
    if (move.captured && reply[0]?.slice(2, 4) === move.to) {
        const damage = structureDamage(ply.fen, [ply.uci, reply[0]], opponent);
        if (damage) ideas.push({ ...damage, by: mover, salience: 44 });
    }
    const passed = newPassedPawn(before, after, mover, move);
    if (passed) ideas.push(passed);

    if (move.promotion) ideas.push({ kind: 'promotes', by: mover, salience: 80, actors: [moved] });
    if (move.flags.includes('k') || move.flags.includes('q')) ideas.push({ kind: 'castles', by: mover, salience: 34, actors: [moved], detail: move.flags.includes('k') ? 'short' : 'long' });

    // The opening: a piece that comes out, a pawn in the centre.
    const fullmove = Number(ply.fen.split(' ')[5] ?? 1);
    if (ply.phase === 'opening' && fullmove <= 12 && !move.captured) {
        const home = mover === 'w' ? 0 : 7;
        if ((moved.role === 'n' || moved.role === 'b') && rankOf(move.from) === home) {
            const centre = after.attacks(move.to).filter((s) => ['d4', 'e4', 'd5', 'e5'].includes(s));
            ideas.push({ kind: 'develops', by: mover, salience: 26, actors: [moved], detail: centre.join(',') });
        }
        if (moved.role === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(move.to)) ideas.push({ kind: 'center', by: mover, salience: 27, actors: [moved] });
    }

    // The endgame: the king walks in.
    if (ply.phase === 'endgame' && moved.role === 'k' && !move.captured) {
        const centre = (s: Square) => Math.max(Math.abs(fileOf(s) * 2 - 7), Math.abs(rankOf(s) * 2 - 7));
        const pawnsNear = (s: Square) => after.all(opponent).filter(([q, p]) => p.role === 'p' && distance(q, s) <= 2).length;
        if (centre(move.to) < centre(move.from) || pawnsNear(move.to) > pawnsNear(move.from)) {
            ideas.push({ kind: 'kingActivity', by: mover, salience: 36, actors: [moved] });
        }
    }

    if (move.san.includes('+')) ideas.push({ kind: 'check', by: mover, salience: 24, actors: [moved] });
    return finish(ideas);
}

/** The pieces a mistake is about: those struck, the one that strikes, the one in between. */
function piecesOf(mistake: Mistake): Actor[] {
    const { blow } = mistake;
    return blow ? [...blow.targets, blow.striker, ...(blow.through ? [blow.through] : [])] : [mistake.moved];
}

/** How much worse the engine's second choice may be, in winning chances, to be « nearly as good ». */
const SIMPLER_GAP = 4;
/** What makes a move simple to find: a principle, or a plain gain. */
const PRINCIPLES: readonly IdeaKind[] = ['castles', 'develops', 'center', 'recapture', 'trade', 'unpins', 'parries', 'passedPawn', 'kingActivity'];
const PLAIN: readonly IdeaKind[] = ['tactic', 'wins', ...PRINCIPLES];

/** The first thing a move does that a player recognises, read as if it had been played. */
function purposeOf(line: ProbeLine, context: Context, kinds: readonly IdeaKind[]): Idea | null {
    const { ply, previous, earlier } = context;
    const mover = sideOfFen(ply.fen);
    const own = reason({
        ply: { fen: ply.fen, uci: line.moves[0]!, class: 'good', phase: ply.phase, evidence: { reply: { ...line, moves: line.moves.slice(1) } } },
        previous: previous ?? null,
        earlier: earlier ?? null,
    });
    return own.find((idea) => kinds.includes(idea.kind) && idea.by === mover) ?? null;
}

/** The move that was better: what it does about the mistake (Mistake.ts), or else in general. */
function betterMove(mistake: Mistake, context: Context, light: boolean): Idea | null {
    const { remedy, by } = mistake;
    const { best } = context.ply.evidence ?? {};
    if (!remedy || !best) return null;
    const simple = remedy.does === 'plain' ? purposeOf(best, context, PRINCIPLES) : null;
    const simpler = remedy.does === 'plain' && !simple && !light ? simplerMove(context) : null;
    return { kind: 'better', by, salience: 40, actors: remedy.piece ? [remedy.piece] : [], line: remedy.line, mistake, ...(light ? { light } : {}), ...(simple ? { simple } : {}), ...(simpler ? { simpler } : {}) };
}

/**
 * A move nearly as good as the engine's and easier to understand, when the engine's own is a matter of
 * position: its second choice, if it does something a player recognises (it develops, castles, takes
 * back, wins material…). A human move, in the sense that it follows the principles taught.
 */
function simplerMove(context: Context): Idea['simpler'] | null {
    const { ply, previous } = context;
    const { best, second } = ply.evidence ?? {};
    if (!best?.moves.length || !second?.moves.length || second.moves[0] === ply.uci || second.moves[0] === best.moves[0]) return null;
    const mover = sideOfFen(ply.fen);
    if (winFor(best, mover) - winFor(second, mover) > SIMPLER_GAP) return null;
    // The engine's move wins something concrete: that one is to learn.
    if (readLine(ply.fen, best.moves, best, previous?.fen ?? ply.fen)?.nature === 'tactic') return null;
    const simple = purposeOf(second, context, PLAIN);
    return simple ? { line: ideaLine(ply.fen, second.moves, 1), simple } : null;
}

/** The strongest first; one idea per kind. */
function finish(ideas: Idea[]): Idea[] {
    const seen = new Set<IdeaKind>();
    return ideas.sort((a, b) => b.salience - a.salience).filter((i) => (seen.has(i.kind) ? false : (seen.add(i.kind), true)));
}

/**
 * A recapture that walks into the trap: the opponent's capture had a line « if he takes back », and this
 * move is that recapture.
 */
function closedTrap(previous: PlyInput, ply: PlyInput, earlier: PlyInput | null): Idea | null {
    const branch = previous.evidence?.recaptures?.find((r) => r.of === 'played')?.line;
    if (!earlier || !branch || branch.moves[0] !== previous.uci || branch.moves[1] !== ply.uci) return null;
    const found = tactic(TacticalLine.play(earlier.fen, [earlier.uci, ...branch.moves]));
    if (!decisive(found, 2) || !isTrap(found)) return null;
    return {
        kind: 'tactic',
        by: sideOfFen(previous.fen),
        salience: 87,
        ...told(found),
        line: ideaLine(previous.fen, branch.moves),
        branch: 'fell',
    };
}

/** How many moves ahead a mate that cannot be avoided is worth telling: no one sees further. */
const MATE_SIGHT = 3;

/** The mate a move forces, whatever the answer, or the one the opponent now has: the king it falls on, the moves that lead to it. */
function forcedMate(ply: PlyInput, move: Move): Idea | null {
    const reply = ply.evidence?.reply;
    if (!reply?.mate) return null;
    const by: Side = reply.mate > 0 ? 'w' : 'b';
    const next = by !== move.color;
    const left = 2 * Math.abs(reply.mate) - (next ? 1 : 0);
    const line = ideaLine(move.after, reply.moves, left);
    if (left > 2 * MATE_SIGHT || line.sans.length < left || !line.sans[left - 1]!.endsWith('#')) return null;
    const board = Position.fromFen(move.after);
    const king = actor(board, board.king(other(by))!)!;
    if (next) return { kind: 'mates', by, salience: 96, actors: [king], line, detail: 'next' };
    const passed = nullMoveFen(move.after);
    // One move away: the only answer there is, or a mate ready whatever is played.
    const only = left === 2 && new Chess(move.after).moves().length === 1;
    const threat = left === 2 && !only && !!passed && !!play(passed, line.moves[1]!)?.san.endsWith('#');
    return { kind: 'mates', by, salience: 96, actors: [king], line, ...(only ? { detail: 'only' } : threat ? { detail: 'threat' } : {}) };
}

/**
 * The threat a move makes: the engine's line if its side could play again, when it raises its winning
 * chances by ten points and is concrete (a capture, a check, or a named tactic).
 */
function standingThreat(ply: PlyInput): Idea | null {
    const evidence = ply.evidence;
    if (!evidence?.threat || !evidence.reply || !evidence.threat.moves.length) return null;
    const mover = sideOfFen(ply.fen);
    if (winFor(evidence.threat, mover) - winFor(evidence.reply, mover) < THREAT_WIN) return null;
    const afterMove = play(ply.fen, ply.uci);
    const passed = afterMove ? nullMoveFen(afterMove.after) : null;
    if (!passed) return null;
    const next = play(passed, evidence.threat.moves[0]!);
    if (!next) return null;
    const threat = { kind: 'threat', by: mover, salience: 72 } as const;
    const line = ideaLine(passed, evidence.threat.moves);
    const board = Position.fromFen(passed);
    const target = actor(board, next.to);
    // A piece to take outright, a mate: nothing more to say.
    if (!next.san.includes('#') && !(target && see(board, next.from, next.to) >= 2)) {
        const branch = evidence.recaptures?.find((r) => r.of === 'threat')?.line;
        const viaBranch = branch ? tactic(TacticalLine.afterPass(ply.fen, ply.uci, passed, branch.moves)) : null;
        // Without a name for it, only what one sees coming: a check or a capture.
        const forcing = /[x+#]/.test(viaBranch?.line.nodes[3]?.move.san ?? '');
        if (decisive(viaBranch, 2) && isTrap(viaBranch) && (viaBranch.theme || forcing)) return { ...threat, ...told(viaBranch), line: ideaLine(passed, branch!.moves), branch: 'if' };
        const direct = tactic(TacticalLine.afterPass(ply.fen, ply.uci, passed, evidence.threat.moves));
        // What it threatens to do next, not later; and a piece is trapped by the move that attacks it.
        const traps = direct?.theme !== 'trappedPiece' || Position.fromFen(next.after).attacks(next.to).includes(direct.cast!.actors[0]!.square);
        const incidental = !!direct?.theme && INCIDENTAL.includes(direct.theme) && isPlainCapture(direct, board, next);
        if (direct?.theme && direct.cast?.at === 1 && decisive(direct, 1) && traps && !incidental) return { ...threat, ...told(direct), line };
    }
    const named = next.san.includes('#') ? mateTheme(TacticalLine.afterPass(ply.fen, ply.uci, passed, evidence.threat.moves)!) : null;
    if (!next.captured && !/[+#]/.test(next.san)) return null;
    const loose = target && target.role !== 'p' && board.isHanging(next.to);
    return { ...threat, actors: target ? [target] : [], line, ...(named ? { theme: named } : loose ? { theme: 'hangingPiece' } : {}) };
}

/** New doubled or isolated pawns for `victim` after these moves (the exchange played out). */
function structureDamage(fen: string, moves: Uci[], victim: Side): Pick<Idea, 'kind' | 'actors' | 'detail' | 'line'> | null {
    const chess = new Chess(fen);
    for (const uci of moves) {
        try {
            chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        } catch {
            break;
        }
    }
    const position = Position.fromFen(chess.fen());
    const before = pawnStructure(Position.fromFen(fen), victim);
    const after = pawnStructure(position, victim);
    const doubled = after.doubled.filter((f) => !before.doubled.includes(f));
    const isolated = after.isolated.filter((s) => !before.isolated.includes(s));
    if (!doubled.length) return null;
    const pawns = position.all(victim).filter(([s, p]) => p.role === 'p' && doubled.includes(fileOf(s))).map(([s, p]) => ({ square: s, role: p.role, side: p.side }));
    const alsoIsolated = pawns.some((p) => isolated.includes(p.square));
    return { kind: 'structure', actors: pawns, detail: alsoIsolated ? 'doubledIsolated' : 'doubled', line: ideaLine(fen, moves, moves.length) };
}

/** The pawns ruined by the first exchange of a line and still so at its end: a pawn on its way to take is not doubled. */
function lastingDamage(fen: string, moves: Uci[], victim: Side): ReturnType<typeof structureDamage> {
    const files = (found: ReturnType<typeof structureDamage>) => found?.actors.map((p) => fileOf(p.square)) ?? [];
    const now = structureDamage(fen, moves.slice(0, 3), victim);
    const later = files(structureDamage(fen, moves, victim));
    return files(now).some((f) => later.includes(f)) ? now : null;
}

function newPassedPawn(before: Position, after: Position, mover: Side, move: Move): Idea | null {
    const was = new Set(pawnStructure(before, mover).passed);
    const now = pawnStructure(after, mover).passed;
    const fresh = now.find((s) => !was.has(s) && !(s === move.to && was.has(move.from)));
    if (fresh) return { kind: 'passedPawn', by: mover, salience: 46, actors: [{ square: fresh, role: 'p', side: mover }], detail: 'new' };
    if (move.piece === 'p' && was.has(move.from) && now.includes(move.to)) {
        const rank = mover === 'w' ? rankOf(move.to) : 7 - rankOf(move.to);
        if (rank >= 4) return { kind: 'passedPawn', by: mover, salience: 34 + rank * 2, actors: [{ square: move.to, role: 'p', side: mover }], detail: 'push' };
    }
    return null;
}
