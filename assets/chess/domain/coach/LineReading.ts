import { Position, type Side } from '../board/Position.ts';
import type { Uci } from '../types.ts';
import { winPercent } from '../WinningChances.ts';
import { playAll } from './Scene.ts';

/**
 * Whether a line ends in something concrete, a mate or material won, for the side it works for: what a player can see, and
 * learns from. The rest of the engine's advantage is a matter of position, which often shows only a few moves later.
 *
 * @param end the engine's evaluation at the end of the line (White's point of view)
 * @param baseline the position the material is counted from, when the line answers a move just played
 *   (the position before it: taking back what it took wins nothing)
 */
export function winsSomething(fen: string, moves: readonly Uci[], end: { cp: number | null; mate: number | null }, baseline: string = fen): boolean {
    const line = playAll(fen, moves);
    if (!line.length) return false;
    const fens = [fen, ...line.map(({ after }) => after)];
    const base = Position.fromFen(baseline).materialDiff('w');
    const won = (side: Side) => (settled(fens, side).materialDiff('w') - base) * (side === 'w' ? 1 : -1);
    // The side the line works for: the engine's, else the material's, else the side that starts it.
    const white = winPercent(end);
    const side: Side = Math.abs(white - 50) >= 5 ? (white > 50 ? 'w' : 'b') : won('w') ? (won('w') > 0 ? 'w' : 'b') : line[0]!.color;
    const mated = line.at(-1)!.san.includes('#') || (end.mate !== null && end.mate > 0 === (side === 'w'));
    return mated || won(side) >= 1;
}

/** The position the material of a side is counted in at the end of a line: the last exchange played out (the worse of the last two). */
function settled(fens: readonly string[], side: Side): Position {
    const last = Position.fromFen(fens.at(-1)!);
    if (fens.length < 3) return last;
    const before = Position.fromFen(fens.at(-2)!);
    return before.materialDiff(side) < last.materialDiff(side) ? before : last;
}
