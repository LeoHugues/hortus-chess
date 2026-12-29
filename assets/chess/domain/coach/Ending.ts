import type { Move } from 'chess.js';
import { ALL_SQUARES, between, distance, Position, type Side } from '../board/Position.ts';
import { comingTo, leadingTo, sentenceOf, Telling } from './BeatWords.ts';
import type { Mistake } from './Mistake.ts';
import type { Context } from './Reasoning.ts';
import { type Actor, actor, play } from './Scene.ts';
import type { Step } from './Unfolding.ts';
import { toneFor, type Voice } from './Voice.ts';

/** A game drawn when it was won: what the king can no longer do, or where the other king gets in time. */
export function ending({ ply }: Context, mistake: Mistake | undefined, voice: Voice): Step[] {
    const own = play(ply.fen, ply.uci)!;
    const board = Position.fromFen(own.after);
    const { reply } = ply.evidence ?? {};
    const tell = new Telling(own.color, voice);
    const tone = toneFor(own.color, voice);
    if (mistake?.drawn === 'material') return [{ moves: [], phrases: [tell.runsOut()] }];
    if (mistake?.drawn === 'stalemate') {
        const king = board.king(board.turn)!;
        const free = ALL_SQUARES.filter((square) => distance(square, king) === 1 && board.at(square)?.side !== board.turn);
        // Not the king: it is the other piece that has gone too far.
        const guard = board.all(own.color).find(([from, { role }]) => role !== 'k' && free.every((square) => board.attacks(from).includes(square)))?.[0];
        const guards = guard ? free.filter((square) => !free.some((far) => between(guard, far).includes(square))).map((square) => [guard, square] as const)
            : free.flatMap((square) => board.attackers(own.color, square).slice(0, 1).map((from) => [from, square] as const));
        // A piece that could still play, if its king were not right behind it.
        const pin = board.pinsOn(board.turn).find(({ pinned, absolute }) => absolute && board.pseudoTargets(pinned).length > 0);
        return [{ moves: [], phrases: tell.stalemates(actor(board, king)!, free, guard ? actor(board, guard) : null, pin ? actor(board, pin.pinned) : null), draw: (sketch) => {
            if (pin) sketch.line(pin.pinner, king, tone);
            if (free.length > 3) return sketch.ring(king, tone);
            for (const square of free) sketch.spot(square, tone);
            for (const [from, square] of guards) sketch.line(from, square, tone);
        } }];
    }
    const answer = reply?.moves[0] ? play(own.after, reply.moves[0]) : null;
    const pawn = answer && mistake?.cause === 'endgame' ? pawnFaced(answer, own.color) : null;
    if (!answer || !pawn) return [];
    const danger = toneFor(answer.color, voice);
    return [{ moves: [answer], phrases: [new Telling(answer.color, voice).blocks(answer, pawn), ...(Math.abs(reply!.cp ?? 0) < 50 ? [tell.isDrawn()] : [])], draw: (sketch) => { sketch.line(pawn.square, answer.to, 'reply'); sketch.ring(answer.to, danger); } }];
}

/** The king that goes ahead of its own pawn, and opens the way. */
export function leading(move: Move, voice: Voice): Step[] {
    const pawn = move.piece === 'k' ? Position.fromFen(move.after).all(move.color).find(([square, { role }]) => role === 'p' && ahead(move.to, square, move.color)) : null;
    return pawn ? [{ moves: [move], phrases: [new Telling(move.color, voice).leads(move, { square: pawn[0], ...pawn[1] })], draw: (sketch) => sketch.ring(pawn[0], 'idea') }] : [];
}

/** A pawn that promotes, and what becomes of its queen: she is there to stay, or she has cost what took her. @param lead « si tu ne fais rien, … » */
export function crowning([move, reply, back]: readonly Move[], tell: Telling, voice: Voice, lead = (clause: string): string => clause): Step[] {
    const taken = reply?.to === move!.to;
    const crowned: Step = { moves: [move!], phrases: [sentenceOf(lead(taken && back?.to !== move!.to ? tell.losesQueen(move!, reply!) : tell.queens(move!)))] };
    return taken && back?.to === move!.to ? [crowned, { moves: [reply!, back], phrases: [sentenceOf(comingTo(leadingTo(tell.answers(reply!, move!), tell.takesBack(back), voice), tell.tally({ lost: [reply!.piece], won: ['p'] })))] }] : [crowned];
}

/** The pawn a king has just come in front of, on its file. */
function pawnFaced(move: Move, side: Side): Actor | null {
    const found = move.piece === 'k' ? Position.fromFen(move.after).all(side).find(([square, { role }]) => role === 'p' && square[0] === move.to[0] && ahead(move.to, square, side)) : null;
    return found ? { square: found[0], ...found[1] } : null;
}

const ahead = (square: string, pawn: string, side: Side): boolean => (side === 'w' ? square[1]! > pawn[1]! : square[1]! < pawn[1]!);
