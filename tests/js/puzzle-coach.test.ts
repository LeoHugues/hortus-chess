import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { puzzleStart } from '../../assets/chess/domain/LichessPuzzle.ts';
import type { Level } from '../../assets/chess/domain/coach/Pedagogy.ts';
import { puzzleHints, readPuzzle } from '../../assets/chess/domain/coach/PuzzleCoach.ts';
import { faults } from './drawings.ts';

// Real puzzles of Lichess (/api/puzzle/next, with their themes; the daily one, with the theme our tagger finds).
const PUZZLES = {
    // The daily puzzle of 14 December 2026: Txd5 takes the bishop that guarded the rook b7.
    Kg8Cv: {
        pgn: 'd4 d5 Nf3 Nc6 c4 e6 g3 dxc4 Bg2 Bb4+ Bd2 Bxd2+ Qxd2 Nf6 O-O Ne4 Qd1 Nd6 Nc3 Nf5 e3 O-O Qc2 a6 Rad1 Nb4 Qb1 Nd3 Ne5 Nxe5 dxe5 Qg5 f4 Qh6 Rd2 Nxe3 Re1 Nxg2 Kxg2 b5 Red1 Bb7+ Kg1 Qh3 Ne4 h6 Nc5 Bd5 b3 Rfb8 bxc4 bxc4 Qc2 Rb5 Ne4 Rab8 Nc3 Rb2 Qa4 Rxd2 Rxd2 Rb6 Qe8+ Kh7 Qxf7 Rb7 Qd7 a5',
        initialPly: 67,
        solution: ['d2d5', 'c7c6', 'd7b7'],
        themes: ['capturingDefender', 'middlegame', 'short'],
    },
    wMo3A: {
        pgn: 'd4 c5 e3 e6 Nf3 Nf6 c4 d5 Nc3 cxd4 exd4 Nc6 Be3 Be7 Be2 O-O O-O a6 Rc1 dxc4 Bxc4 Nd5 Qe2 Nxe3 fxe3 Bf6 Rcd1 Qc7 e4 e5 d5 Nd4 Nxd4 exd4 Nb1 b5 Bd3 Bb7 Rxf6 gxf6 Rf1 Rfe8 Rxf6 Bxd5 Qg4+ Kh8 exd5 Qc1+ Rf1',
        initialPly: 48,
        solution: ['c1e3', 'g1h1', 'e3d3'],
        themes: ['middlegame', 'short', 'advantage', 'fork'],
    },
    URZQ5: {
        pgn: 'e4 d6 c4 Nf6 Nc3 g6 g3 c5 Bg2 Bg7 Nge2 Nc6 O-O h5 h3 h4 g4 Nxg4 hxg4 Bxg4 f3 Be6 d3 h3 Bh1 h2+ Kf2 Bh3 Bg2 Qd7 Be3 O-O-O Nf4 Bxg2 Nxg2 Rdg8 Ne2 g5 Rb1 Be5 b4 g4 f4 g3+ Nxg3 Qh3 Qf3 Nd4 Bxd4 Bxd4+ Ne3 Rh4 Nf5 Rxf4 Qxf4 Qg2+ Ke1',
        initialPly: 56,
        solution: ['d4c3', 'e1d1', 'g2d2'],
        themes: ['mateIn2', 'short', 'master', 'middlegame'],
    },
    '9zUn0': {
        pgn: 'e4 e5 Nf3 Nc6 Bb5 Bd6 O-O Nge7 c3 h6 d4 Ng6 d5 Nce7 Bd3 O-O h3 f5 exf5 Nxf5 Qc2 Qf6 Nbd2 c6 Ne4 Qe7 Nxd6 Nxd6 Bxg6 e4 Nd4 cxd5 Be3 Nc4 Qb3 d6 Rae1 Be6 Bh5 Qh4 Be2 Bxh3 Bxc4 dxc4 Qxc4+ Kh8 gxh3 Qxh3 Qe6 Qh4 Nf5',
        initialPly: 50,
        solution: ['h4g4', 'g1h2', 'f8f5', 'e6f5', 'g4f5'],
        themes: ['long', 'advantage', 'middlegame'],
    },
};

function read(id: keyof typeof PUZZLES) {
    const puzzle = PUZZLES[id];
    const start = puzzleStart(puzzle);
    return readPuzzle(start.fen, start.moves, puzzle.themes, 'intermediaire');
}

/** The hints at a move to find: what is said, and the squares it lights. */
function hints(id: keyof typeof PUZZLES, at: number, level: Level = 'intermediaire') {
    const start = puzzleStart(PUZZLES[id]);
    return puzzleHints(start, at, PUZZLES[id].themes, { viewer: start.fen.split(' ')[1] === 'w' ? 'black' : 'white', level }).map(({ text, marks }) => [plain(text), ...marks]);
}

const plain = (html: string) => html.replace(/<[^>]+>/g, '');

describe('readPuzzle', () => {
    it('says a word on each position of the line, the idea last', () => {
        const reading = read('Kg8Cv');
        expect(reading.theme).toBe('capturingDefender');
        expect(reading.steps).toHaveLength(5);
        expect(plain(reading.steps[1]!.text)).toBe('Tout part de là : ton adversaire joue a5.');
        expect(plain(reading.steps[2]!.text)).toContain('Le coup clé : Txd5 !');
        expect(plain(reading.steps[2]!.text)).toContain('son fou d5 protégeait sa tour b7');
        expect(reading.steps[2]!.shapes.length).toBeGreaterThan(0);
        expect(plain(reading.steps[3]!.text)).toBe('Il répond c6.');
        expect(plain(reading.steps[4]!.text)).toBe('Élimination du défenseur. Tout part de Txd5, et tu gagnes une tour et un fou. À retenir : repère l’unique défenseur, puis élimine-le.');
        expect(reading.steps[4]!.mood).toBe('cheer');
    });

    it.each(Object.keys(PUZZLES) as Array<keyof typeof PUZZLES>)('draws what it says, on the board it says it of (%s)', (id) => {
        const { fen, moves } = puzzleStart(PUZZLES[id]);
        const chess = new Chess(fen);
        const { steps } = read(id);
        steps.slice(0, -1).forEach((step, i) => {
            expect(faults(step, chess.fen()), step.text).toEqual([]);
            const uci = moves[i]!;
            chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        });
        // The whole puzzle at the end: its words are not those of the last move, whose drawing would tell something else.
        expect(steps.at(-1)!.shapes.length > 0).toBe(chess.isCheckmate());
        expect(chess.isCheckmate() ? faults(steps.at(-1)!, chess.fen()) : []).toEqual([]);
    });

    it('ends with the rule the review has for the same idea', () => {
        expect(Object.keys(PUZZLES).map((id) => read(id as keyof typeof PUZZLES).rule)).toEqual([
            'Repère l’unique défenseur, puis élimine-le.', 'Cherche le coup qui attaque deux pièces à la fois.', 'Échecs, prises, attaques : toujours dans cet ordre.', 'Cherche le coup qui attaque deux pièces à la fois.',
        ]);
    });

    it('names the tactic at the key move, with its pieces: the last capture of the solution is won', () => {
        const key = read('wMo3A').steps[2]!;
        expect(plain(key.text)).toBe('Le coup clé : De3+ ! Fourchette : ta dame attaque son roi et son fou d3. Tu gagnes un fou.');
        expect(key.shapes.map((shape) => (shape.kind === 'line' ? `${shape.from}-${shape.to}` : shape.kind))).toEqual(['e3-g1', 'ring', 'e3-d3', 'ring']);
    });

    it('tells a forced reply, and a mate at the end', () => {
        const reading = read('URZQ5');
        expect(reading.theme).toBe('mateIn2');
        expect(plain(reading.steps[3]!.text)).toContain('Il doit parer l’échec : Rd1.');
        expect(plain(reading.steps.at(-1)!.text)).toBe('Mat en 2. Tout part de Fc3+, et c’est mat. À retenir. Échecs, prises, attaques : toujours dans cet ordre.');
    });

    it('tells what is won with its pieces, against what is given', () => {
        const reading = read('9zUn0');
        expect(reading.theme).toBeNull();
        expect(plain(reading.steps.at(-1)!.text)).toBe('Tout part de Dg4+, et tu gagnes la dame et un cavalier contre une tour. À retenir : cherche le coup qui attaque deux pièces à la fois.');
    });
});

describe('puzzleHints', () => {
    it('goes one step at a time: what there is to find, its target, the piece that plays; never the move', () => {
        expect(hints('wMo3A', 1)).toEqual([['Il y a une fourchette. Trouve-la.'], ['La cible est son fou d3.', 'd3'], ['C’est ta dame qui joue.', 'c1']]);
        expect(hints('Kg8Cv', 1)).toEqual([['Une de ses pièces n’a qu’un défenseur.'], ['La cible est sa tour b7.', 'b7'], ['C’est ta tour d2 qui joue.', 'd2']]);
        // A beginner is shown the target as well.
        expect(hints('Kg8Cv', 1, 'debutant')).toEqual(hints('Kg8Cv', 1));
    });

    it('is there at every move of the solution', () => {
        expect(hints('URZQ5', 1)).toEqual([['Tu peux mater en deux coups. Trouve le premier.'], ['Regarde tous tes échecs.'], ['C’est ton fou d4 qui joue.', 'd4']]);
        expect(hints('URZQ5', 3)[0]).toEqual(['Tu peux mater tout de suite. Trouve comment.']);
        expect([1, 3, 5].map((at) => hints('9zUn0', at)[0])).toEqual([['Il y a une fourchette. Trouve-la.'], ['Une de ses pièces est en prise. Prends-la.'], ['Il vient de prendre. Trouve la bonne reprise.']]);
        // Nothing left to find.
        expect(hints('URZQ5', 5)).toEqual([]);
    });
});
