import { describe, expect, it } from 'vitest';
import { Position } from '../../assets/chess/domain/board/Position.ts';
import type { Demonstration } from '../../assets/chess/domain/coach/Demonstration.ts';
import type { LineOutcome } from '../../assets/chess/domain/coach/LineReading.ts';
import type { Idea } from '../../assets/chess/domain/coach/Reasoning.ts';
import { evenOut, type Toll, tollBetween } from '../../assets/chess/domain/coach/Toll.ts';
import { readMistake } from '../../assets/chess/domain/coach/Mistake.ts';
import { givenText, lossText, type Voice, winText } from '../../assets/chess/domain/coach/Voice.ts';
import { betterReason, lineSentences } from '../../assets/chess/domain/coach/Words.ts';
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

describe('the words on a line Michel plays out', () => {
    const outcome: LineOutcome = { side: 'b', nature: 'tactic', mate: false, gain: 6, toll: { lost: ['n'], won: ['q'] }, exchange: false, facts: [], chances: null, plies: 3 };
    const line: Demonstration = { kind: 'explain', from: 7, moves: ['d4c6', 'd8e7', 'c6d8'], outcome };
    const wins = (toll: Toll): Idea => ({ kind: 'wins', by: 'b', salience: 50, actors: [{ square: 'c6', role: 'n', side: 'b' }, { square: 'd8', role: 'q', side: 'w' }], gain: 6, toll });
    const check: Idea = { kind: 'check', by: 'b', salience: 20, actors: [{ square: 'c6', role: 'n', side: 'b' }] };
    const said = (step: number, ideas: Idea[] = [], shown = line, voice: Voice = reader) => lineSentences(shown, step, ideas, voice).map(plain);

    it('tell what it leads to, to the one it happens to', () => {
        expect(said(0)).toEqual(['À la fin, tu perds ta dame contre un cavalier.']);
        expect(said(0, [], line, { viewer: 'black', level: 'debutant' })).toEqual(['À la fin, tu gagnes la dame contre un cavalier.']);
        expect(said(0, [], { ...line, outcome: null })).toEqual([]);
    });

    it('announce it on the first move, after the reason, and recall it on the last, before the rest', () => {
        expect(said(0, [check])).toEqual(['Son cavalier donne échec.', 'À la fin, tu perds ta dame contre un cavalier.']);
        expect(said(1, [check])).toEqual(['Son cavalier donne échec.']);
        expect(said(2, [check])).toEqual(['À la fin, tu perds ta dame contre un cavalier.', 'Son cavalier donne échec.']);
    });

    it('do not say the gain twice when the first move has just told the same', () => {
        expect(said(0, [wins({ lost: ['n'], won: ['q'] })])).toHaveLength(1);
        expect(said(0, [wins({ lost: [], won: ['p'] })])).toHaveLength(2);
        // « Un fou contre un pion » when he may take back, « un fou » when he does not: the same gain.
        const bishop = { ...line, outcome: { ...outcome, gain: 3, toll: { lost: [], won: ['b'] } } } satisfies Demonstration;
        expect(said(0, [wins({ lost: ['p'], won: ['b'] })], bishop)).toHaveLength(1);
        expect(said(0, [wins({ lost: [], won: ['q'] })])).toHaveLength(2);
        // Recalled at the end all the same.
        expect(said(2, [wins({ lost: ['n'], won: ['q'] })])).toHaveLength(2);
    });

    it('say so when nothing is won, and send back to the idea of the move when one has been given', () => {
        const far: Demonstration = { ...line, outcome: { ...outcome, nature: 'unclear', gain: 0, toll: null } };
        expect(said(0, [], far)).toEqual(['Rien de gagné tout de suite : l’avantage ne se voit que bien plus loin.']);
        expect(said(0, [check], far)).toEqual(['Son cavalier donne échec.', 'Rien de gagné tout de suite : l’avantage ne se voit que bien plus loin.', 'Retiens surtout l’idée de ce coup.']);
        // The last capture evens things out: no gain to announce, nor to deny again.
        expect(said(2, [wins({ lost: ['r'], won: ['q'] })], far)).toEqual([]);
    });

    it('start with the reason the bubble has given for the better move, and nothing that says it again', () => {
        // 1.Db1 ?? leaves the knight to the queen; 1.Cf3 saves it.
        const evidence = { best: { moves: ['d4f3'], cp: 0, mate: null }, reply: { moves: ['d5d4'], cp: -500, mate: null } };
        const mistake = readMistake({ ply: { fen: '4k3/8/8/3q4/3N4/8/8/3QK3 w - - 0 1', uci: 'd1b1', class: 'blunder', phase: 'middlegame', evidence }, previous: null })!;
        const better: Idea = { kind: 'better', by: 'w', salience: 40, actors: [], mistake };
        const best: Demonstration = { kind: 'best', from: 0, moves: ['d4f3'], outcome: null, better };
        const develops: Idea = { kind: 'develops', by: 'w', salience: 25, actors: [{ square: 'f3', role: 'n', side: 'w' }] };
        expect(commentLine('best', 'Cf3', [], true, betterReason(better, reader)).text).toBe('Le meilleur coup : <strong>Cf3</strong>, qui met ton cavalier à l’abri.');
        expect(said(0, [develops], best)).toEqual([]);
        expect(said(0, [develops], { kind: 'best', from: 0, moves: ['d4f3'], outcome: null })).toEqual(['Ton cavalier f3 entre en jeu.']);
    });

    it('do not say after the mate that it is mate', () => {
        const mate: Demonstration = { kind: 'explain', from: 0, moves: ['h5f7'], outcome: { ...outcome, mate: true, gain: 0, toll: null, plies: 1 } };
        const mated: Idea = { kind: 'mate', by: 'b', salience: 100, actors: [] };
        expect(said(0, [mated], mate)).toEqual(['Échec et mat !']);
        expect(said(0, [check], { ...mate, moves: ['h5f7', 'e8e7', 'f7e7'] })).toEqual(['Son cavalier donne échec.', 'La suite mène au mat.']);
    });

    it('take the sentences of an older review as they are', () => {
        expect(lineSentences(line, 0, ['<strong>Fourchette</strong> : ton cavalier attaque sa dame et sa tour.'], reader).map(plain)).toEqual(['Fourchette : ton cavalier attaque sa dame et sa tour.', 'À la fin, tu perds ta dame contre un cavalier.']);
    });

    it('name each move', () => {
        expect(commentLine('explain', 'Cc6+', ['Ton roi est en échec.'], true).text).toBe('Voilà pourquoi : <strong>Cc6+</strong> ! Ton roi est en échec.');
        expect(commentLine('explain', 'Rxd8', ['À la fin, tu perds ta dame.'], false).text).toBe('Puis <strong>Rxd8</strong>. À la fin, tu perds ta dame.');
        expect(commentLine('chance', 'Cxc4', [], true).text).toBe('L’occasion : <strong>Cxc4</strong> !');
    });
});
