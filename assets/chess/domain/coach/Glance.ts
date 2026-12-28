import type { Move } from 'chess.js';
import { captureGain, exposure, isFreeToTake, see } from '../board/Exchange.ts';
import { legalMoves, mateIn } from '../board/Legal.ts';
import { between, fileOf, other, Position, squareAt, VALUE } from '../board/Position.ts';
import type { Square, Uci } from '../types.ts';
import { nullMoveFen } from './Evidence.ts';
import type { Idea } from './Reasoning.ts';
import { type Actor, actor, ideaLine, play, playAll } from './Scene.ts';

/**
 * What a move that was not played does, as far as one can see it at a glance. The review keeps no line for what such a move
 * threatens, or for what it parries (Evidence.ts): the captures there are to fear are counted on the board (Exchange.ts).
 */
export function glance(move: Move): Idea[] {
    const by = move.color;
    const before = Position.fromFen(move.before);
    const after = Position.fromFen(move.after);
    const moved = actor(after, move.to)!;
    const safe = exposure(after, move.to, true) <= 0;
    const ideas: Idea[] = [];

    const passed = safe ? nullMoveFen(move.after) : null;
    if (passed) {
        const mate = mateIn(passed);
        const prize = prizes(passed).find(({ take, gain }) => gain > captureGain(before, by, take.to, true));
        if (mate) ideas.push({ kind: 'threat', by, salience: 71, actors: [], line: ideaLine(passed, [mate.lan], 1) });
        else if (prize) ideas.push({ kind: 'threat', by, salience: prize.gain > 1 ? 58 : 25, actors: [actor(after, prize.take.to)!], line: ideaLine(passed, [prize.take.lan], 1) });
    }

    const facing = nullMoveFen(move.before);
    if (facing) {
        const mate = mateIn(facing);
        const there = (square: Square): Square => (square === move.from ? move.to : square);
        // A piece that is lost where it goes guards nothing.
        const danger = mate || !safe ? null : prizes(facing).find(({ take }) => exposure(after, there(take.to), true) <= 0);
        if (mate && !mateIn(move.after)) ideas.push({ kind: 'parries', by, salience: 90, actors: [], line: ideaLine(facing, [mate.lan], 1) });
        else if (danger) ideas.push({ kind: 'parries', by, salience: danger.gain > 1 ? 60 : 28, actors: [actor(before, danger.take.to)!], line: ideaLine(facing, [danger.take.lan], 1) });
    }

    const taken = move.captured ? actor(before, move.to) : null;
    if (taken && see(before, move.from, move.to, true) === 0) ideas.push({ kind: 'trade', by, salience: taken.role === 'p' ? 21 : 41, actors: [actor(before, move.from)!, taken] });
    // Two pieces of a kind that have just come to face each other.
    const facer = !taken && safe && VALUE[moved.role] >= 3 && after.attackers(by, move.to).length
        ? after.attackers(other(by), move.to).find((from) => after.at(from)!.role === moved.role && isFreeToTake(after, from, move.to) && !before.attackers(other(by), move.from).includes(from)) : undefined;
    if (facer) ideas.push({ kind: 'trade', by, salience: moved.role === 'q' ? 46 : 31, actors: [moved, actor(after, facer)!], detail: 'offer' });
    return ideas;
}

/** What a move that does nothing by itself is for. */
export type Service =
    /** Out of check. */
    | { does: 'evades' }
    /** The next move of its line, which would have lost something before it. */
    | { does: 'prepares'; next: Move }
    /** A way out for a bishop that had none, and that comes out next. */
    | { does: 'frees'; bishop: Actor }
    /** A rook on a file without pawns, and how far it sees ahead of it. */
    | { does: 'file'; end: Square }
    /** A pawn that comes to face another. */
    | { does: 'presses'; target: Actor }
    /** A pawn that bears on a square of the centre, before the endgame. */
    | { does: 'centre'; square: Square };

const CENTRE: readonly Square[] = ['d4', 'e4', 'd5', 'e5'];

/** @param line the engine's, from this move on */
export function serviceOf(move: Move, line: readonly Uci[], endgame = false): Service | null {
    const by = move.color;
    const before = Position.fromFen(move.before);
    const after = Position.fromFen(move.after);
    if (before.isCheck()) return { does: 'evades' };
    const own = playAll(move.before, line).filter(({ color }, i) => i > 0 && color === by);
    const [next] = own;
    if (next && !next.captured && next.from !== move.to && after.attacks(move.to).includes(next.to)) {
        const early = play(move.before, next.lan);
        if (early && exposure(Position.fromFen(early.after), next.to, true) > 0 && exposure(Position.fromFen(next.after), next.to, true) <= 0) return { does: 'prepares', next };
    }
    const shut = (board: Position, home: Square) => board.attacks(home).every((square) => board.at(square)?.side === by);
    const home = (by === 'w' ? ['c1', 'f1'] : ['c8', 'f8']).find((square) => before.at(square)?.role === 'b' && before.at(square)!.side === by && shut(before, square) && !shut(after, square) && own.some(({ from }) => from === square));
    if (home) return { does: 'frees', bishop: actor(after, home)! };
    const pawns = (square: Square) => after.all().some(([at, { role }]) => role === 'p' && fileOf(at) === fileOf(square));
    const end = move.piece === 'r' && fileOf(move.from) !== fileOf(move.to) && !pawns(move.to) ? sightOf(after, move.to) : null;
    if (end) return { does: 'file', end };
    if (move.piece !== 'p' || exposure(after, move.to, true) > 0) return null;
    const faced = after.attacks(move.to).find((square) => after.at(square)?.role === 'p' && after.at(square)!.side !== by);
    if (faced) return { does: 'presses', target: actor(after, faced)! };
    const square = endgame ? undefined : after.attacks(move.to).find((at) => CENTRE.includes(at));
    return square ? { does: 'centre', square } : null;
}

/** How far a rook sees ahead of it; nowhere if its own king, or a smaller piece of its own, stands in its way. */
function sightOf(board: Position, rook: Square): Square | null {
    const { side } = board.at(rook)!;
    const edge = squareAt(fileOf(rook), side === 'w' ? 7 : 0)!;
    if (edge === rook) return null;
    const end = [...between(rook, edge), edge].find((square) => board.at(square)) ?? edge;
    const met = board.at(end);
    return met?.side === side && VALUE[met.role] < VALUE.r ? null : end;
}

/** The captures that win something for the side to move, the most first. */
export function prizes(fen: string): Array<{ take: Move; gain: number }> {
    const board = Position.fromFen(fen);
    return legalMoves(fen)
        .flatMap((take) => (take.captured ? [{ take, gain: see(board, take.from, take.to, true) }] : []))
        .filter(({ gain }) => gain > 0)
        .sort((a, b) => b.gain - a.gain);
}
