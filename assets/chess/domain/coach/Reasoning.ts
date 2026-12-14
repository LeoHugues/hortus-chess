import { Chess, type Move } from 'chess.js';
import { see } from '../board/Exchange.ts';
import { distance, fileOf, other, Position, rankOf, type Role, type Side, VALUE } from '../board/Position.ts';
import { pawnStructure } from '../board/Structure.ts';
import type { Phase } from '../GameReport.ts';
import type { MoveClass } from '../Review.ts';
import type { Square, Uci } from '../types.ts';
import { winPercent } from '../WinningChances.ts';
import { nullMoveFen, type PlyEvidence, type ProbeLine, scoreFor, THREAT_GAIN } from './Evidence.ts';
import { type LineNode, TacticalLine } from './Line.ts';
import { type LineOutcome, readLine } from './LineReading.ts';
import { cook, type Theme } from './Tagger.ts';

/**
 * Why a move matters, as typed ideas and not yet words: the coach's reasoning. It reads the evidence the
 * engine left (Evidence.ts) the way the « concept-guided » commentary does (Kim et al., NAACL 2025):
 * what changed between before and after the move, and, for a mistake, between the line played and the
 * line that should have been. The tactics are named by Lichess's own tagger (Tagger.ts); the exchanges by
 * the SEE (board/Exchange.ts); the pawns by the usual structure terms (board/Structure.ts).
 *
 * Words come later (Words.ts), and the choice of what to say for the player's level (Pedagogy.ts).
 */
export type IdeaKind =
    | 'mate' | 'tactic' | 'missed' | 'punish' | 'finesse' | 'simpler' | 'ignoresThreat' | 'hangs' | 'wins' | 'trade' | 'recapture' | 'threat' | 'parries'
    | 'unpins' | 'pins' | 'structure' | 'passedPawn' | 'promotes' | 'castles' | 'develops' | 'center' | 'kingActivity' | 'check';

/** A piece in an idea: where it stands, what it is, whose it is. */
export interface Actor {
    square: Square;
    role: Role;
    side: Side;
}

export interface IdeaLine {
    /** The position the moves start from. */
    fen: string;
    moves: Uci[];
    /** The same moves in SAN (English letters: Words.ts writes them the French way). */
    sans: string[];
}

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
    /**
     * The line is the one where the opponent takes back the obvious way (« if he takes back, … »); `fell`:
     * the move commented is that recapture, the trap closed.
     */
    branch?: 'if' | 'fell';
    /** Material won by `by`, in pawns. */
    gain?: number;
    /** A detail the words need: « queens » for an exchange of queens, « doubled » pawns, « exchange » for the quality… */
    detail?: string;
    /** For an exchange: the material the side is ahead by (every exchange brings it closer to the win). */
    ahead?: number;
    /** The line starts with the opponent's answer to the move (the punishment of a mistake), not the move. */
    answer?: boolean;
    /** What the line leads to at its end, when it works for `by` and can be told (LineReading.ts). */
    outcome?: LineOutcome;
    /** For a simpler move: what it does (the first idea of its own reasoning). */
    simple?: Idea;
}

/** The themes worth naming to a player, the most telling first. */
export const TEACHABLE: readonly Theme[] = [
    'smotheredMate', 'backRankMate', 'anastasiaMate', 'arabianMate', 'hookMate', 'bodenMate', 'doubleBishopMate', 'dovetailMate',
    'capturingDefender', 'fork', 'skewer', 'discoveredAttack', 'doubleCheck', 'pin', 'deflection', 'attraction', 'trappedPiece',
    'xRayAttack', 'intermezzo', 'interference', 'clearance', 'promotion', 'underPromotion', 'sacrifice', 'hangingPiece', 'exposedKing',
];

export interface PlyInput {
    /** The position before the move. */
    fen: string;
    uci: Uci;
    class: MoveClass | null;
    evidence?: PlyEvidence | undefined;
    phase: Phase;
}

export interface Context {
    ply: PlyInput;
    /** The opponent's move just before, if any: the scene a tactic is set in, the threat it made. */
    previous?: PlyInput | null;
    /** The move before that one (the scene of the opponent's move). */
    earlier?: PlyInput | null;
}

const ERRORS: readonly MoveClass[] = ['inaccuracy', 'mistake', 'miss', 'blunder'];
/** A threat or a parry counts when it moves the winning chances by this much (in points of 100). */
export const THREAT_WIN = 10;

const sideOfFen = (fen: string): Side => (fen.split(' ')[1] === 'b' ? 'b' : 'w');
const winFor = (line: Pick<ProbeLine, 'cp' | 'mate'>, side: Side) => (side === 'w' ? winPercent(line) : 100 - winPercent(line));

function actor(position: Position, square: Square): Actor | null {
    const piece = position.at(square);
    return piece ? { square, role: piece.role, side: piece.side } : null;
}

function play(fen: string, uci: Uci): Move | null {
    try {
        return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
        return null;
    }
}

function sansOf(fen: string, moves: readonly Uci[]): string[] {
    const chess = new Chess(fen);
    const out: string[] = [];
    for (const uci of moves) {
        try {
            out.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
        } catch {
            break;
        }
    }
    return out;
}

function ideaLine(fen: string, moves: readonly Uci[], plies = 4): IdeaLine {
    const kept = moves.slice(0, plies);
    return { fen, moves: kept, sans: sansOf(fen, kept) };
}

/** The best teachable theme of a line told for its `pov`, with the material it wins. */
function tactic(line: TacticalLine | null): { theme: Theme; gain: number; line: TacticalLine } | null {
    const cut = line?.endingOnPov();
    if (!line || !cut || cut.nodes.length < 2) return null;
    const themes = cook(cut);
    // A king without its pawns is a theme of attacks with the heavy pieces, not of endgames.
    const queens = cut.nodes[0]!.after.all(cut.pov).some(([, p]) => p.role === 'q');
    const theme = TEACHABLE.find((t) => themes.includes(t) && (t !== 'exposedKing' || queens));
    if (!theme) return null;
    return { theme, gain: line.gain(), line: cut };
}

const decisive = (found: { theme: Theme; gain: number } | null, minimum: number) => !!found && (found.gain >= minimum || found.theme.endsWith('Mate'));

/** Whether a move takes back on the square the opponent's last move took on. */
function isRecapture(previous: PlyInput | null | undefined, move: Move): boolean {
    if (!previous || previous.uci.slice(2, 4) !== move.to || !move.captured) return false;
    return !!play(previous.fen, previous.uci)?.captured;
}

/** What a capture does: an exchange, a piece won, a recapture. */
function readCapture(before: Position, move: Move, previous: PlyInput | null | undefined, reply: readonly Uci[]): Idea | null {
    if (!move.captured) return null;
    const mover = move.color;
    const taken: Actor = { square: move.to, role: move.captured as Role, side: other(mover) };
    const piece = actor(before, move.from)!;
    const balance = see(before, move.from, move.to);
    const answered = reply[0]?.slice(2, 4) === move.to;
    if (isRecapture(previous, move)) return { kind: 'recapture', by: mover, salience: 22, actors: [piece, taken] };
    if (answered && Math.abs(balance) <= 1 && VALUE[taken.role] >= 3) {
        const queens = taken.role === 'q' && piece.role === 'q';
        return { kind: 'trade', by: mover, salience: queens ? 62 : 42, actors: [piece, taken], ...(queens ? { detail: 'queens' } : {}) };
    }
    if (balance > 0) {
        const exchange = taken.role === 'r' && (piece.role === 'n' || piece.role === 'b') && answered;
        return { kind: 'wins', by: mover, salience: 45 + balance * 4, actors: [piece, taken], gain: balance, ...(exchange ? { detail: 'exchange' } : {}) };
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
        ideas.push({ kind: 'mate', by: mover, salience: 100, actors: [moved], ...(found && found.theme.endsWith('Mate') ? { theme: found.theme } : {}) });
        return ideas;
    }

    const capture = readCapture(before, move, previous, reply);

    // —— A mistake: why. ——
    if (error) {
        // An exchange stays an exchange, even a poor one.
        if (capture?.kind === 'trade') ideas.push(capture);
        // A recapture into the trap the opponent's capture set.
        const trap = previous && isRecapture(previous, move) ? closedTrap(previous, ply, earlier ?? null) : null;
        // The threat the opponent had made, still there.
        const threat = previous && !trap ? standingThreat(previous) : null;
        if (trap) ideas.push(trap);
        else if (threat && reply[0] === threat.line?.moves[0]) ideas.push({ ...threat, kind: 'ignoresThreat', by: opponent, salience: 88 });
        else if (evidence.reply) {
            const punishment = explainLine(move.after, evidence.reply, ply.fen, ply.uci, opponent, evidence.recaptures?.find((r) => r.of === 'reply')?.line);
            if (punishment) ideas.push(punishment);
        }
        // A piece left where it can be taken (not the one that has just taken: that is an exchange).
        const first = reply[0];
        if (first && !(move.captured && first.slice(2, 4) === move.to)) {
            const target = after.at(first.slice(2, 4));
            if (target && target.side === mover && target.role !== 'p') {
                const loss = see(after, first.slice(0, 2), first.slice(2, 4));
                if (loss >= 2) ideas.push({ kind: 'hangs', by: opponent, salience: 70 + loss, actors: [{ square: first.slice(2, 4), role: target.role, side: mover }], gain: loss, line: ideaLine(move.after, reply, 2) });
            }
        }
        // A missed chance: what the move should have done.
        if (ply.class === 'miss' && evidence.best) {
            const found = previous ? tactic(TacticalLine.play(previous.fen, [previous.uci, ...evidence.best.moves])) : null;
            const best = evidence.best.moves;
            const named = decisive(found, 1);
            const outcome = named ? null : told(readLine(ply.fen, best, evidence.best, previous?.fen ?? ply.fen), mover);
            ideas.push({ kind: 'missed', by: mover, salience: 84, actors: named ? tacticActors(found!.line, found!.theme) : attackedBy(ply.fen, best[0]!), ...(named ? { theme: found!.theme, gain: found!.gain } : {}), ...(outcome ? { outcome } : {}), line: ideaLine(ply.fen, best) });
        }
        // The pawns it ruins.
        const damage = structureDamage(ply.fen, [ply.uci, ...reply.slice(0, 2)], mover);
        if (damage) ideas.push({ ...damage, by: opponent, salience: 38 });
        // No named reason: the answer that punishes it.
        const retaken = !!move.captured && reply[0]?.slice(2, 4) === move.to;
        if (!ideas.some((i) => i.kind !== 'trade' && i.kind !== 'structure') && reply.length) {
            const line = TacticalLine.play(ply.fen, [ply.uci, ...reply]);
            const gain = retaken || !line ? 0 : line.gain();
            const outcome = gain >= 1 ? null : told(readLine(move.after, reply, evidence.reply ?? null, ply.fen), opponent);
            const best = evidence.best?.moves ?? [];
            if (gain >= 1 || (outcome && !retaken)) {
                ideas.push({ kind: 'punish', by: opponent, salience: 50, actors: attackedBy(move.after, reply[0]!), line: ideaLine(move.after, reply, 3), ...(gain >= 1 ? { gain } : {}), ...(outcome ? { outcome } : {}) });
            } else if (best.length) {
                // Nothing to show in the answer: what the engine's move leads to; for an inaccuracy, a nuance said as such.
                const preferred = told(readLine(ply.fen, best, evidence.best ?? null, previous?.fen ?? ply.fen), mover);
                if (ply.class === 'inaccuracy' || preferred) {
                    ideas.push({ kind: 'finesse', by: mover, salience: 46, actors: [], line: ideaLine(ply.fen, best, 1), ...(preferred ? { outcome: preferred } : {}), ...(ply.class === 'inaccuracy' ? {} : { detail: 'better' }) });
                } else if (!retaken) {
                    ideas.push({ kind: 'punish', by: opponent, salience: 50, actors: attackedBy(move.after, reply[0]!), line: ideaLine(move.after, reply, 3) });
                }
            }
        }
        const simpler = simplerMove(ply, previous ?? null, earlier ?? null);
        if (simpler) ideas.push(simpler);
        return finish(ideas);
    }

    // —— What the move does. ——
    // A tactic it starts (its own line, or the line if the opponent takes back the obvious way).
    if (previous) {
        const played = evidence.reply ? tactic(TacticalLine.play(previous.fen, [previous.uci, ply.uci, ...reply])) : null;
        const branchLine = evidence.recaptures?.find((r) => r.of === 'played')?.line;
        const branchWorks = branchLine && evidence.reply && scoreFor(branchLine, mover) - scoreFor(evidence.reply, mover) >= THREAT_GAIN;
        const branch = branchWorks ? tactic(TacticalLine.play(previous.fen, [previous.uci, ...branchLine!.moves])) : null;
        if (decisive(branch, 2)) {
            ideas.push({ kind: 'tactic', by: mover, salience: 84, actors: tacticActors(branch!.line, branch!.theme), theme: branch!.theme, gain: branch!.gain, line: ideaLine(ply.fen, branchLine!.moves), branch: 'if' });
        } else if (decisive(played, 2)) {
            ideas.push({ kind: 'tactic', by: mover, salience: 82, actors: tacticActors(played!.line, played!.theme), theme: played!.theme, gain: played!.gain, line: ideaLine(ply.fen, [ply.uci, ...reply]) });
        }
    }

    if (capture) ideas.push(capture);

    // An exchange offered: the opponent's best answer takes the piece, and it is taken back.
    if (!move.captured && reply[0]?.slice(2, 4) === move.to && reply[1]?.slice(2, 4) === move.to && VALUE[moved.role] >= 3) {
        const taker = actor(after, reply[0].slice(0, 2));
        if (taker && VALUE[taker.role] === VALUE[moved.role]) ideas.push({ kind: 'trade', by: mover, salience: 40, actors: [moved, taker], detail: 'offer' });
    }
    // Trading when ahead: every exchange brings the win closer.
    const ahead = before.materialDiff(mover);
    for (const idea of ideas) {
        if (idea.kind === 'trade' && ahead >= 2) Object.assign(idea, { ahead, salience: idea.salience + 12 });
    }

    // The threat it makes.
    const threat = standingThreat(ply);
    if (threat) ideas.push(threat);

    // The opponent's threat it answers.
    const theirs = previous ? standingThreat(previous) : null;
    if (theirs && reply[0] !== theirs.line?.moves[0] && !ideas.some((i) => i.kind === 'tactic')) {
        ideas.push({ ...theirs, kind: 'parries', by: mover, salience: 60 });
    }

    // Pins: one on its own pieces undone, one on the opponent's made.
    const worth = (pinned: Actor | null, behind: Actor | null) => !!pinned && !!behind && pinned.role !== 'p' && (behind.role === 'k' || behind.role === 'q' || behind.role === 'r');
    for (const pin of before.pinsOn(mover)) {
        const pinned = actor(after, pin.pinned);
        const behind = actor(after, pin.behind) ?? actor(before, pin.behind);
        if (pin.pinned === move.from || !pinned || pinned.side !== mover || !worth(pinned, behind)) continue;
        if (after.pinsOn(mover).some((p) => p.pinned === pin.pinned)) continue;
        const pinner = actor(after, pin.pinner);
        if (!pinner || pinner.side === mover) continue;
        ideas.push({ kind: 'unpins', by: mover, salience: 56, actors: [moved, pinned, behind!, pinner] });
        break;
    }
    const newPin = after.pinsOn(opponent).find((p) => p.pinner === move.to && !before.pinsOn(opponent).some((q) => q.pinned === p.pinned && q.pinner === p.pinner));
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

/** The pieces a move attacks that matter: worth more than the attacker, or not defended. */
function attackedBy(fen: string, uci: Uci): Actor[] {
    const played = play(fen, uci);
    if (!played) return [];
    const after = Position.fromFen(played.after);
    const piece = after.at(played.to)!;
    return after
        .attackedEnemies(played.to)
        .filter(([s, p]) => p.role !== 'p' && p.role !== 'k' && (VALUE[p.role] > VALUE[piece.role] || after.isHanging(s)))
        .map(([s, p]) => ({ square: s, role: p.role, side: p.side }))
        .slice(0, 2);
}

/** A line's outcome, kept when it works for `side` and has something to tell. */
function told(outcome: LineOutcome | null, side: Side): LineOutcome | null {
    return outcome && outcome.side === side && outcome.nature !== 'unclear' ? outcome : null;
}

/** How much worse the engine's second choice may be, in winning chances, to be « nearly as good ». */
const SIMPLER_GAP = 4;
/** What makes a move simple to find: a principle, or a plain gain. */
const PLAIN: readonly IdeaKind[] = ['tactic', 'wins', 'castles', 'develops', 'center', 'recapture', 'trade', 'unpins', 'parries', 'passedPawn', 'kingActivity'];

/**
 * A move nearly as good as the engine's and easier to understand, when the engine's own is a matter of
 * position: its second choice, if it does something a player recognises (it develops, castles, takes
 * back, wins material…). A human move, in the sense that it follows the principles taught.
 */
function simplerMove(ply: PlyInput, previous: PlyInput | null, earlier: PlyInput | null): Idea | null {
    const { best, second } = ply.evidence ?? {};
    if (!best?.moves.length || !second?.moves.length || second.moves[0] === ply.uci || second.moves[0] === best.moves[0]) return null;
    const mover = sideOfFen(ply.fen);
    if (winFor(best, mover) - winFor(second, mover) > SIMPLER_GAP) return null;
    // The engine's move wins something concrete: that one is to learn.
    if (readLine(ply.fen, best.moves, best, previous?.fen ?? ply.fen)?.nature === 'tactic') return null;
    const own = reason({
        ply: { fen: ply.fen, uci: second.moves[0]!, class: 'good', phase: ply.phase, evidence: { reply: { ...second, moves: second.moves.slice(1) } } },
        previous,
        earlier,
    });
    const simple = own.find((idea) => PLAIN.includes(idea.kind) && idea.by === mover);
    if (!simple) return null;
    return { kind: 'simpler', by: mover, salience: 44, actors: simple.actors.slice(0, 1), line: ideaLine(ply.fen, second.moves, 1), simple };
}

/** The strongest first; one idea per kind. */
function finish(ideas: Idea[]): Idea[] {
    const seen = new Set<IdeaKind>();
    return ideas.sort((a, b) => b.salience - a.salience).filter((i) => (seen.has(i.kind) ? false : (seen.add(i.kind), true)));
}

/**
 * The punishment of a mistake as an idea: a tactic of the engine's answer, or of the line where the
 * player takes back the obvious way (when that one is worse for them, it is the one to show).
 */
function explainLine(afterFen: string, reply: ProbeLine, fen: string, uci: Uci, punisher: Side, branch: ProbeLine | undefined): Idea | null {
    const main = tactic(TacticalLine.play(fen, [uci, ...reply.moves]));
    const branchWorse = branch && scoreFor(branch, punisher) - scoreFor(reply, punisher) >= THREAT_GAIN;
    const alt = branchWorse ? tactic(TacticalLine.play(fen, [uci, ...branch!.moves])) : null;
    const chosen = decisive(alt, 2) ? { found: alt!, line: branch!, isBranch: true } : decisive(main, 1) ? { found: main!, line: reply, isBranch: false } : null;
    if (!chosen) return null;
    return {
        kind: 'tactic',
        by: punisher,
        salience: 86,
        actors: tacticActors(chosen.found.line, chosen.found.theme),
        theme: chosen.found.theme,
        gain: chosen.found.gain,
        line: ideaLine(afterFen, chosen.line.moves),
        answer: true,
        ...(chosen.isBranch ? { branch: 'if' as const } : {}),
    };
}

/**
 * A recapture that walks into the trap: the opponent's capture had a line « if he takes back », and this
 * move is that recapture.
 */
function closedTrap(previous: PlyInput, ply: PlyInput, earlier: PlyInput | null): Idea | null {
    const branch = previous.evidence?.recaptures?.find((r) => r.of === 'played')?.line;
    if (!earlier || !branch || branch.moves[0] !== previous.uci || branch.moves[1] !== ply.uci) return null;
    const found = tactic(TacticalLine.play(earlier.fen, [earlier.uci, ...branch.moves]));
    if (!decisive(found, 2)) return null;
    return {
        kind: 'tactic',
        by: sideOfFen(previous.fen),
        salience: 87,
        actors: tacticActors(found!.line, found!.theme),
        theme: found!.theme,
        gain: found!.gain,
        line: ideaLine(previous.fen, branch.moves),
        branch: 'fell',
    };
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
    const branch = evidence.recaptures?.find((r) => r.of === 'threat')?.line;
    const viaBranch = branch ? tactic(TacticalLine.afterPass(ply.fen, ply.uci, passed, branch.moves)) : null;
    const direct = tactic(TacticalLine.afterPass(ply.fen, ply.uci, passed, evidence.threat.moves));
    const chosen = decisive(viaBranch, 2) ? { found: viaBranch!, line: branch!, isBranch: true } : decisive(direct, 1) ? { found: direct!, line: evidence.threat, isBranch: false } : null;
    const first = evidence.threat.moves[0]!;
    const firstMove = play(passed, first);
    if (!chosen && !firstMove?.captured && !firstMove?.san.includes('+')) return null;
    const target = Position.fromFen(passed).at(first.slice(2, 4));
    return {
        kind: 'threat',
        by: mover,
        salience: 72,
        actors: chosen ? tacticActors(chosen.found.line, chosen.found.theme) : target ? [{ square: first.slice(2, 4), role: target.role, side: target.side }] : [],
        ...(chosen ? { theme: chosen.found.theme, gain: chosen.found.gain } : {}),
        line: ideaLine(passed, (chosen?.line ?? evidence.threat).moves),
        ...(chosen?.isBranch ? { branch: 'if' as const } : {}),
    };
}

/**
 * The pieces that tell a tactic: for the capture of a defender, the defender and the piece it guarded;
 * for a fork, the forking piece and its targets; for a pin, the pinning piece, the pinned one and what
 * stands behind; for a piece en prise, that piece.
 */
function tacticActors(line: TacticalLine, theme: Theme): Actor[] {
    const nodes = line.nodes;
    const pov = line.pov;
    if (theme === 'capturingDefender') {
        for (let i = 3; i < nodes.length; i += 2) {
            const take = nodes[i]!;
            const first = nodes[i - 2]!;
            if (!take.move.captured || !first.move.captured) continue;
            const defender = actor(first.before, first.move.to);
            const guarded = actor(take.before, take.move.to);
            if (defender && guarded) return [defender, guarded];
        }
    }
    if (theme === 'fork') {
        for (let i = 1; i < nodes.length; i += 2) {
            const node: LineNode = nodes[i]!;
            const targets = node.after.attackedEnemies(node.move.to).filter(([, p]) => p.role !== 'p').map(([s, p]) => ({ square: s, role: p.role, side: p.side }));
            if (targets.length >= 2) return [actor(node.after, node.move.to)!, ...targets.slice(0, 2)];
        }
    }
    if (theme === 'pin' || theme === 'skewer') {
        for (let i = 1; i < nodes.length; i += 2) {
            const board = nodes[i]!.after;
            const pin = board.pinsOn(other(pov)).find((p) => board.at(p.pinner)?.side === pov && board.at(p.pinned)?.role !== 'p');
            if (pin) return [actor(board, pin.pinner)!, actor(board, pin.pinned)!, actor(board, pin.behind)!];
        }
    }
    if (theme === 'promotion') {
        const pawn = nodes.slice(1).find((n, i) => i % 2 === 0 && n.move.piece === 'p');
        if (pawn) return [actor(pawn.after, pawn.move.to)!];
    }
    if (theme === 'hangingPiece' && nodes[1]?.move.captured) {
        const taken = actor(nodes[1].before, nodes[1].move.to);
        if (taken) return [taken];
    }
    return [];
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
