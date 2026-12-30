import { describe, expect, it } from 'vitest';
import { puzzleHints } from '../../assets/chess/domain/coach/PuzzleCoach.ts';
import { COACHES } from '../../assets/chess/domain/coach/Voice.ts';
import puzzles from './fixtures/puzzles.json';
import { LEVELS } from './journeys.ts';
import { judgeHints } from './stops.ts';

/**
 * The hints of real puzzles, read back on the board: those of Lichess's tagger (tagger.test.ts says where they come from), at
 * every move there is to find.
 */
describe.each(COACHES)('the hints of %s', (coach) => {
    let read = 0;

    it.each(Object.entries(puzzles))('%s', (_, { fen, moves: line }) => {
        const moves = line.split(' ');
        const viewer = fen.split(' ')[1] === 'w' ? 'black' : 'white';
        for (let at = 1; at < moves.length; at += 2) for (const level of LEVELS) {
            const hints = puzzleHints({ fen, moves }, at, [], { viewer, level, coach });
            const { faults, unread, read: claims } = judgeHints(hints, fen, moves, at);
            // What there is to find, its target when it can be shown, and the piece that plays; there alone is it named.
            expect([2, 3], `${at}, ${level}`).toContain(hints.length);
            expect(hints.at(-1)!.marks, `${at}, ${level}`).toEqual([moves[at]!.slice(0, 2)]);
            expect([...faults, ...unread], `${at}, ${level} : ${hints.map(({ text }) => text).join(' / ')}`).toEqual([]);
            read += claims;
        }
    });

    it('are read, for the most part', () => expect(read).toBeGreaterThan(1500));
});
