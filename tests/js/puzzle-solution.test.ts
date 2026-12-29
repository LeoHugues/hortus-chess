import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { readPuzzle } from '../../assets/chess/domain/coach/PuzzleCoach.ts';
import { COACHES } from '../../assets/chess/domain/coach/Voice.ts';
import { plain } from './answers.ts';
import { balance, follow, worth } from './beats.ts';
import { claimsOf } from './facts.ts';
import puzzles from './fixtures/puzzles.json';
import { LEVELS } from './journeys.ts';
import { told } from './vera.ts';

/** The solution of real puzzles (« Comprendre »), a word on each move, read back on the board; then what it is said to win. */
vi.mock('../../assets/chess/domain/coach/Reasoning.ts', async (original) => (await import('./again.ts')).once(await original()));

describe.each(COACHES)('the solution told by %s', (coach) => {
    let read = 0;

    it.each(Object.entries(puzzles))('%s', (_, { fen, moves: line }) => {
        const moves = line.split(' ');
        const reader = fen.split(' ')[1] === 'w' ? 'b' : 'w';
        const played = follow(fen, moves);
        const end = new Chess(played.at(-1)!.after);
        const won = balance(end.fen(), reader) - balance(played[0]!.after, reader);
        for (const level of LEVELS) {
            const { steps } = readPuzzle(fen, moves, [], level, coach);
            expect(steps).toHaveLength(moves.length + 1);
            steps.slice(1, -1).forEach(({ text }, i) => {
                const previous = i ? { fen: played[i - 1]!.before, uci: moves[i - 1]! } : null;
                const claims = claimsOf(told(plain(text)), { fen: played[i]!.before, uci: moves[i]!, previous, reader });
                read += claims.length;
                expect(claims.filter(({ holds }) => !holds).map((claim) => claim.text), `${level}, ${i} : ${plain(text)}`).toEqual([]);
            });
            const last = plain(steps.at(-1)!.text);
            const lots = last.match(/et tu gagnes ([^.]+)\./)?.[1];
            const [least, most] = lots ? worth(lots) : [-99, 1];
            expect(last.includes('et c’est mat.'), last).toBe(end.isCheckmate());
            if (!end.isCheckmate()) expect(won >= least && won <= most, `${last} (${won})`).toBe(true);
        }
    });

    it('is read, for the most part', () => expect(read).toBeGreaterThan(450));
});
