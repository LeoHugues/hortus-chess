import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Uci } from '../../assets/chess/domain/types.ts';
import { PuzzleBoard, type PuzzleEvents } from '../../assets/chess/ui/PuzzleBoard.ts';

/** The board of a puzzle, without a page: what the screen is told of a move, and when. */
const board = vi.hoisted(() => ({ onMove: (_: string): void => undefined, wrong: [] as string[] }));
vi.mock('../../assets/chess/ui/BoardView.ts', () => ({
    BoardView: class {
        constructor(_: unknown, { onMove }: { onMove(uci: string): void }) {
            board.onMove = onMove;
        }

        markWrong = (uci: string) => void board.wrong.push(uci);
        setShapes = () => undefined;
        setMovable = () => undefined;
        setPosition = () => undefined;
        play = () => undefined;
        bounce = async () => undefined;
    },
}));
vi.mock('../../assets/chess/ui/page.ts', () => ({ playerSettings: () => ({}), feedback: () => ({ play: () => undefined }), moveCue: () => 'move' }));

/** 1. e4 e5 2. Fc4 Cc6 3. Dh5 Cf6: White mates on f7. */
const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
const puzzle = (events: PuzzleEvents, bounceWrong = false) => new PuzzleBoard({} as HTMLElement, FEN, ['g8f6', 'h5f7'], events, { delay: 0, bounceWrong });

describe('a wrong move in a puzzle', () => {
    beforeEach(() => {
        board.wrong = [];
        vi.stubGlobal('window', { setTimeout: (run: () => void) => run() });
    });

    it('is on the board, and known, when the screen is told: what it allows is looked for at once', () => {
        const known: Array<[Uci, Uci | null, readonly Uci[]]> = [];
        const shown = puzzle({ onWrong: (uci) => void known.push([uci, shown.wrongMove, shown.line]) });
        board.onMove('h5h4');
        expect(known).toEqual([['h5h4', 'h5h4', ['g8f6', 'h5h4']]]);
        expect(board.wrong).toEqual(['h5h4']);
        // The moves of the solution are counted without it.
        expect(shown.played).toBe(1);
        shown.retry();
        expect(shown.wrongMove).toBeNull();
    });

    it('goes back by itself in a race', () => {
        const known: Array<Uci | null> = [];
        const shown = puzzle({ onWrong: () => void known.push(shown.wrongMove) }, true);
        board.onMove('h5h4');
        expect([known, board.wrong]).toEqual([[null], []]);
    });
});
