import { describe, expect, it } from 'vitest';
import { puzzleStart } from '../../assets/chess/domain/LichessPuzzle.ts';

describe('puzzleStart', () => {
    // A real puzzle of /api/puzzle/next (jmoKJ): Lichess gave the position faced, "3k4/7R/3K3P/p4P2/P7/2P1p3/8/7r b".
    const pgn = 'e4 g6 d4 Bg7 Nc3 d6 Bf4 a6 a4 Nc6 Nf3 Bg4 Be3 Bxf3 gxf3 e5 d5 Nd4 Bg2 Ne7 Ne2 c5 dxc6 bxc6 Nxd4 exd4 Bxd4 Qa5+ c3 Bxd4 Qxd4 Qe5 Qxe5 dxe5 Bf1 a5 Bc4 O-O h4 Rfb8 O-O-O Rd8 h5 g5 h6 Kf8 Rh5 f6 Rhh1 Ng6 Be6 Nh4 Bg4 c5 Kc2 Ke7 Kb3 Rab8+ Kc4 Rxb2 Rxd8 Kxd8 Rd1+ Ke7 Rd7+ Kf8 Rxh7 Rxf2 Be6 Rxf3 Rc7 Ng6 Rg7 Nf4 Bf5 Rf1 Kxc5 Rh1 Rh7 g4 Bxg4 Ng6 Bf5 Ne7 Kd6 Nxf5+ exf5 e4 Ke6 e3 Kxf6 Ke8 Ke6 Kd8 Kd6';

    it('replays the game up to the opponent’s move, which opens the solution', () => {
        const start = puzzleStart({ pgn, initialPly: 94, solution: ['h1d1', 'd6c6', 'e3e2', 'f5f6', 'e2e1q'] });
        expect(start.moves).toEqual(['e6d6', 'h1d1', 'd6c6', 'e3e2', 'f5f6', 'e2e1q']);
        expect(start.faced.startsWith('3k4/7R/3K3P/p4P2/P7/2P1p3/8/7r b')).toBe(true);
        expect(start.fen.split(' ')[1]).toBe('w');
    });
});
