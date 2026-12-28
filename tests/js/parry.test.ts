import { describe, expect, it } from 'vitest';
import { type Parry, parryOf } from '../../assets/chess/domain/coach/Parry.ts';
import { play } from '../../assets/chess/domain/coach/Scene.ts';

/** How a move answers a threat, read on the board alone: one position for each way, White to play. */
const parried = (fen: string, move: string, threat: string): string | null => {
    // The same position, as if White did nothing.
    const idle = fen.replace(/ w (\S+) - (\d+) (\d+)$/, ' b - - $2 $3');
    const parry = parryOf(play(fen, move)!, [play(idle, threat)!]);
    return parry && [parry.how, ...details(parry)].join(' ');
};
const details = (parry: Parry): string[] => [
    ...('on' in parry ? [parry.on.san] : []), ...('by' in parry ? [parry.by.san] : []), ...('to' in parry ? [parry.to] : []),
    ...('piece' in parry ? [parry.piece.square] : []), ...('traded' in parry && parry.traded ? ['traded'] : []),
];

/** The knight f3, attacked by the bishop d5. */
const KNIGHT = '6k1/8/8/3b4/8/5N2/7P/R5K1 w - - 0 1';
/** A pawn a move away from the queen. */
const PAWN = '6K1/8/8/8/8/1R6/p5kP/8 w - - 0 1';

describe('how a move parries a threat', () => {
    it.each([
        ['takes the piece that threatens', '4k3/8/8/8/1p6/P1N5/8/4K3 w - - 0 1', 'a3b4', 'b4c3', 'takes'],
        ['gets away', '4k3/8/8/8/1p6/2N5/P7/4K3 w - - 0 1', 'c3e4', 'b4c3', 'leaves'],
        ['castles, and takes the rook along', '4k3/1b6/8/8/8/8/5P1P/4K2R w K - 0 1', 'e1g1', 'b7h1', 'castles'],
        ['stands in the way', '4k3/1b6/8/8/8/8/4PP1P/4K2R w K - 0 1', 'f2f3', 'b7h1', 'covers'],
        ['guards the piece', KNIGHT, 'a1f1', 'd5f3', 'guards f3'],
        ['gives a check to answer first', '4k3/8/8/3b4/8/5N2/7P/R5K1 w - - 0 1', 'a1e1', 'd5f3', 'checks'],
        ['gives the king a way out of the mate', '6k1/5ppp/8/8/8/8/r4PPP/6K1 w - - 0 1', 'h2h3', 'a2a1', 'flight Ra1+ h2'],
        ['steps out of the check', '3qk3/8/8/8/8/8/8/R3K3 w - - 0 1', 'e1f1', 'd8h4', 'quiet Qh4'],
        ['lets another piece take back', '4k3/8/8/3b4/8/5N2/5B1P/5RK1 w - - 0 1', 'f2c5', 'd5f3', 'retakes Bxf3 Rxf3'],
        ['takes as much elsewhere, after it', '6k1/3n4/8/3b4/8/5N2/8/R5K1 w - - 0 1', 'a1d1', 'd5f3', 'counters Bxf3 Rxd7'],
        ['takes as much elsewhere, before it', '7k/n7/8/3b4/8/5N2/8/R5K1 w - - 0 1', 'a1a7', 'd5f3', 'settles Bxf3'],
        ['pins the piece that threatens', '3k4/8/8/3b4/8/5N2/8/R5K1 w - - 0 1', 'a1d1', 'd5f3', 'stops'],
        ['leaves nothing to fork', '6k1/8/8/8/3n4/8/8/R3K3 w - - 0 1', 'a1b1', 'd4c2', 'plain Nc2+'],
        ['stands where a pawn would promote', '6K1/8/8/8/8/8/p5kP/3R4 w - - 0 1', 'd1a1', 'a2a1q', 'covers'],
        ['takes the new queen, from the side', PAWN, 'b3b1', 'a2a1q', 'retakes a1=Q Rxa1'],
        ['takes the new queen, from behind', PAWN, 'b3a3', 'a2a1q', 'retakes a1=Q Rxa1'],
    ])('it %s', (_, fen, move, threat, how) => {
        expect(parried(fen, move, threat)).toBe(how);
    });

    it('finds nothing when the threat wins as much all the same', () => {
        expect(parried(KNIGHT, 'a1a2', 'd5f3')).toBeNull();
        // A queen that nothing takes.
        expect(parried(PAWN, 'h2h4', 'a2a1q')).toBeNull();
        // The mate is still there.
        expect(parried('6k1/5ppp/8/8/8/8/r4PPP/6K1 w - - 0 1', 'g1h1', 'a2a1')).toBeNull();
    });
});
