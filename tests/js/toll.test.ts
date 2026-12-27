import { describe, expect, it } from 'vitest';
import { Position } from '../../assets/chess/domain/board/Position.ts';
import { evenOut, tollBetween } from '../../assets/chess/domain/coach/Toll.ts';
import type { LineOutcome } from '../../assets/chess/domain/coach/LineReading.ts';
import type { Idea } from '../../assets/chess/domain/coach/Reasoning.ts';
import { givenText, lossText, winText } from '../../assets/chess/domain/coach/Voice.ts';
import { lineOutcomeText } from '../../assets/chess/domain/coach/Words.ts';
import { commentLine } from '../../assets/chess/domain/Michel.ts';

/** What is won or lost, counted on the board and told in pieces. */
const reader = { viewer: 'white', level: 'debutant' } as const;
const plain = (html: string) => html.replace(/<[^>]+>/g, '');

describe('the pieces that change hands', () => {
    it('cancels out what is worth the same, a knight for a bishop too', () => {
        expect(evenOut(['q', 'n'], ['n'])).toEqual({ lost: ['q'], won: [] });
        expect(evenOut(['b'], ['n'])).toEqual({ lost: [], won: [] });
        expect(evenOut(['q'], ['r', 'p'])).toEqual({ lost: ['q'], won: ['r', 'p'] });
    });

    it('keeps the piece the words are about', () => {
        // A bishop and a knight for a knight: of the two, it is the bishop that has just been told.
        expect(evenOut(['n', 'b'], ['n'], 'b')).toEqual({ lost: ['b'], won: [] });
        expect(evenOut(['n', 'b'], ['n'], 'n')).toEqual({ lost: ['n'], won: [] });
    });

    it('counts everything taken between two positions, not one square only', () => {
        const before = Position.fromFen('4k3/8/3n4/8/8/8/3Q4/4K3 w - - 0 1');
        expect(tollBetween(before, Position.fromFen('4k3/8/3Q4/8/8/8/8/4K3 b - - 0 1'), 'b')).toEqual({ lost: ['n'], won: [] });
        expect(tollBetween(before, Position.fromFen('8/3k4/8/8/8/8/8/4K3 w - - 0 2'), 'w')).toEqual({ lost: ['q'], won: ['n'] });
    });

    it('does not count in pieces once a pawn has become something else', () => {
        expect(tollBetween(Position.fromFen('8/P3k3/8/8/8/8/8/4K3 w - - 0 1'), Position.fromFen('Q7/4k3/8/8/8/8/8/4K3 b - - 0 1'), 'b')).toBeNull();
    });
});

describe('a gain in words', () => {
    it('names the pieces, the most valuable first', () => {
        expect(winText({ lost: ['n'], won: ['q'] }, 6)).toBe('la dame contre un cavalier');
        expect(lossText({ lost: ['q'], won: ['n'] }, 6, 'w', reader)).toBe('ta dame contre un cavalier');
        expect(lossText({ lost: ['q'], won: ['n'] }, 6, 'b', reader)).toBe('sa dame contre un cavalier');
        expect(givenText(['n', 'b'], 'w', reader)).toBe('deux pièces');
    });

    it('goes by the value when there is too much to count, or no piece to name', () => {
        expect(winText({ lost: ['r', 'b'], won: ['q', 'n', 'p'] }, 5)).toBe('une tour');
        expect(winText(null, 9)).toBe('énormément de matériel');
    });
});

describe('what a line of Michel’s leads to', () => {
    const outcome: LineOutcome = { side: 'b', nature: 'tactic', mate: false, gain: 6, toll: { lost: ['n'], won: ['q'] }, exchange: false, facts: [], chances: null, plies: 3 };
    const told = (idea: Partial<Idea>): Idea[] => [{ kind: 'wins', by: 'b', salience: 50, actors: [], ...idea }];

    it('is told to the one it happens to', () => {
        expect(plain(lineOutcomeText(outcome, { first: true, last: false, ideas: [] }, reader))).toBe('À la fin, tu perds ta dame contre un cavalier.');
        expect(plain(lineOutcomeText(outcome, { first: true, last: false, ideas: [] }, { viewer: 'black', level: 'debutant' }))).toBe('À la fin, tu gagnes la dame contre un cavalier.');
    });

    it('is announced on the first move and recalled on the last, not in between', () => {
        expect(plain(lineOutcomeText(outcome, { first: false, last: true, ideas: [] }, reader))).toBe('À la fin, tu perds ta dame contre un cavalier.');
        expect(lineOutcomeText(outcome, { first: false, last: false, ideas: [] }, reader)).toBe('');
        expect(lineOutcomeText(null, { first: true, last: false, ideas: [] }, reader)).toBe('');
    });

    it('is not said twice when the first move has just told the same gain', () => {
        expect(lineOutcomeText(outcome, { first: true, last: false, ideas: told({ toll: { lost: ['n'], won: ['q'] } }) }, reader)).toBe('');
        expect(lineOutcomeText(outcome, { first: true, last: false, ideas: told({ toll: { lost: [], won: ['p'] } }) }, reader)).not.toBe('');
        // Recalled at the end all the same.
        expect(lineOutcomeText(outcome, { first: false, last: true, ideas: told({ toll: { lost: ['n'], won: ['q'] } }) }, reader)).not.toBe('');
    });

    it('comes after the reason on the first move, and first of all on the last', () => {
        expect(commentLine('explain', 'Cc6+', ['Ton roi est en échec.'], true, 'À la fin, tu perds ta dame.').text).toBe('Voilà pourquoi : <strong>Cc6+</strong> ! Ton roi est en échec. À la fin, tu perds ta dame.');
        expect(commentLine('explain', 'Rxd8', ['Ton roi reprend.'], false, 'À la fin, tu perds ta dame.').text).toBe('Puis <strong>Rxd8</strong>. À la fin, tu perds ta dame. Ton roi reprend.');
        expect(commentLine('chance', 'Cxc4', [], true).text).toBe('L’occasion : <strong>Cxc4</strong> !');
    });
});
