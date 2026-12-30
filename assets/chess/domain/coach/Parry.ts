import type { Move } from 'chess.js';
import { exposure, see } from '../board/Exchange.ts';
import { legalMoves } from '../board/Legal.ts';
import { between, Position, VALUE } from '../board/Position.ts';
import type { Square } from '../types.ts';
import { retaking, strikeIn } from './Mistake.ts';
import { type Actor, actor, type IdeaLine, play, playAll } from './Scene.ts';
import { WORTH } from './Toll.ts';

/** How a move answers a threat. */
export type Parry =
    /** It takes the piece that threatens. */
    | { how: 'takes' }
    /** The piece attacked gets away; taken where it goes, it has been traded. */
    | { how: 'leaves'; traded: boolean }
    /** It gets away to a square where it can be taken, and is taken back. */
    | { how: 'offers'; on: Move; by: Move }
    /** Castling takes the rook along. */
    | { how: 'castles' }
    /** It stands in the way. */
    | { how: 'covers' }
    /** It guards a piece the threat was to take. */
    | { how: 'guards'; piece: Actor }
    /** There is a check to answer first. */
    | { how: 'checks' }
    /** The mate is one no more: the king has a way out. */
    | { how: 'flight'; on: Move; to: Square }
    /** The check is one no more. */
    | { how: 'quiet'; on: Move }
    /** Carried out all the same, it is taken back, or something as good is taken elsewhere. */
    | { how: 'retakes' | 'counters'; on: Move; by: Move }
    /** It takes as much as it leaves to be taken. */
    | { how: 'settles'; on: Move }
    /** It cannot be played any more. */
    | { how: 'stops' }
    /** None of this can be seen on the board; carried out all the same, it comes to nothing. */
    | { how: 'plain'; on: Move };

/** The moves a threat takes: one, or as far as the second capture when the first gives a piece up; it is that one that hurts. */
export function menaceIn({ fen, moves }: IdeaLine): Move[] {
    const [passed, reply, then] = playAll(fen, moves.slice(0, 3)) as [Move, Move?, Move?];
    const given = !!passed.captured && WORTH[passed.captured] < WORTH[passed.piece] && !!retaking(passed.after, passed.to);
    return given && reply && then?.captured && then.to !== passed.to ? [passed, reply, then] : [passed];
}

/**
 * Read on the board: the threat is carried out all the same, and what stops it is looked for. Nothing when it still wins as
 * much, whatever the engine thinks of it: a threat parried is one that a player sees fail.
 *
 * @param threat the moves it takes, played as if the other side did nothing (menaceIn)
 */
export function parryOf(move: Move, threat: readonly Move[]): Parry | null {
    const passed = threat[0]!;
    const last = threat.at(-1)!;
    const after = Position.fromFen(move.after);
    const mates = passed.san.includes('#');
    if (move.captured && move.to === passed.from) return { how: 'takes' };
    // Taken where it goes, the pawn that was to fall takes the fork with it all the same.
    if (move.from === last.to) return leaving(move) ?? (threat.length === 1 && (strikeIn(passed.before, [passed.lan], 0)?.targets.length ?? 0) > 1 && !play(move.after, passed.lan) ? { how: 'stops' } : null);
    if (/[kq]/.test(move.flags) && !after.at(passed.to)) return { how: 'castles' };
    const inTheWay = between(passed.from, passed.to).includes(move.to) || (!!passed.promotion && !passed.captured && move.to === passed.to);
    if (inTheWay && (mates || exposure(after, move.to, true) <= 0)) return { how: 'covers' };

    const played = playAll(move.after, threat.map(({ lan }) => lan));
    const [first] = played;
    const on = played.length === threat.length ? played.at(-1)! : null;
    /** What it wins all the same, in pawns. */
    const left = on ? yields(after, on) : first ? yields(after, first) : 0;
    const guarded = left <= 0 ? threat.find(({ captured, color, to }) => captured && color !== move.color && after.at(to)?.side === move.color && after.attacks(move.to).includes(to)) : undefined;
    if (guarded) return { how: 'guards', piece: actor(after, guarded.to)! };
    if (after.isCheck()) return { how: 'checks' };
    if (!first) return { how: 'stops' };
    if (mates && first.san.includes('#')) return null;

    const back = on && left <= 0 && !taking(last) ? taking(on) : null;
    if (back) return { how: 'retakes', on: on!, by: back };
    // A queen that nothing takes is no threat parried.
    if (passed.promotion) return null;
    const reached = Position.fromFen(first.after);
    const flight = mates ? legalMoves(first.after).find(({ piece, captured }) => piece === 'k' && !captured) : null;
    if (flight) return { how: 'flight', on: first, to: flight.to };
    if (/[+#]/.test(passed.san) && !reached.isCheck()) return { how: 'quiet', on: first };
    const by = counter(first);
    if (by && passed.captured && see(reached, by.from, by.to, true) >= see(Position.fromFen(passed.before), passed.from, passed.to, true)) return { how: 'counters', on: first, by };
    if (left <= 0) return strikesStill(passed, first) ? null : { how: 'plain', on: first };
    // A pawn more or less: beyond that, what it takes is another matter.
    const settled = move.captured ? VALUE[move.captured] - left : -1;
    return settled >= 0 && settled <= 1 ? { how: 'settles', on: first } : null;
}

/** What takes the piece that has just moved: for a gain, or for as much when it came to strike, since it does not any more. */
function taking({ after, to, captured }: Move): Move | null {
    const back = retaking(after, to)?.move;
    if (back || captured) return back ?? null;
    const board = Position.fromFen(after);
    return legalMoves(after).find((move) => move.to === to && see(board, move.from, to, true) >= 0) ?? null;
}

/** Where it goes, nothing takes it for good; or what does is taken back, for as much. */
function leaving(move: Move): Parry | null {
    const taker = retaking(move.after, move.to)?.move;
    if (!taker || move.captured) return { how: 'leaves', traded: !!taker };
    const back = WORTH[move.piece] - WORTH[taker.piece] < 1 ? retaking(taker.after, move.to) : null;
    return back ? { how: 'offers', on: taker, by: back.move } : null;
}

/** What a threat wins once it is carried out, all having taken back what they should: in pawns, for the side that threatens. */
function yields(start: Position, on: Move): number {
    const board = Position.fromFen(on.before);
    return board.materialDiff(on.color) - start.materialDiff(on.color) + see(board, on.from, on.to, true);
}

/** Whether a quiet move that threatened to strike still does, as many pieces as before. */
function strikesStill(passed: Move, first: Move): boolean {
    if (passed.captured) return false;
    const [then, now] = [passed, first].map(({ before, lan }) => strikeIn(before, [lan], 0));
    return !!then && !!now && now.motif === then.motif && now.targets.length >= then.targets.length;
}

/** The capture that wins the most elsewhere. */
function counter({ after, to }: Move): Move | null {
    const board = Position.fromFen(after);
    let best: Move | null = null;
    let gain = 0;
    for (const move of legalMoves(after)) {
        const won = move.captured && move.to !== to ? see(board, move.from, move.to, true) : 0;
        if (won > gain) [best, gain] = [move, won];
    }
    return best;
}
