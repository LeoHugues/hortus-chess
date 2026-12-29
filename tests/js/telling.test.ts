import { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Again } from '../../assets/chess/domain/coach/Again.ts';
import { better } from '../../assets/chess/domain/coach/Finding.ts';
import type { Quiz } from '../../assets/chess/domain/coach/Quiz.ts';
import type { Context } from '../../assets/chess/domain/coach/Reasoning.ts';
import type { CoachName } from '../../assets/chess/domain/coach/Voice.ts';
import { linesOf } from '../../assets/chess/domain/coaches.ts';
import type { Line } from '../../assets/chess/domain/Speech.ts';
import type { Engine } from '../../assets/chess/ports/Engine.ts';
import { QuizBoard } from '../../assets/chess/ui/QuizBoard.ts';
import { judged, manner, notThatOne, pagesOf, placeOn, playedOn, probing, refutation, staged } from '../../assets/chess/ui/Telling.ts';
import { servedOf } from './again.ts';
import { plain } from './answers.ts';
import moments from './fixtures/moments.json';

/** How a screen asks, and tells an answer: the review of a game, « Mes erreurs » and the puzzles share it. */
const page = vi.hoisted(() => ({ coach: 'michel', heard: [] as string[] }));
vi.mock('../../assets/chess/ui/page.ts', () => ({ playerSettings: () => ({ coach: page.coach }), feedback: () => ({ play: (cue: string) => page.heard.push(cue) }) }));

const OPERA = (moments as unknown as Record<string, Context>)['ecole-opera/6…Cf6']!;
const again = (coach: CoachName = 'michel') => Again.of(servedOf(OPERA), { viewer: 'black', level: 'intermediaire', coach });
const move = (fen: string, uci: string) => new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });

beforeEach(() => {
    page.coach = 'michel';
    page.heard = [];
});

describe('QuizBoard', () => {
    const quiz: Quiz = {
        does: 'touch', side: 'w', after: [], title: 'Une fourchette', text: 'Quelles pièces attaque-t-il ?', answers: ['e1', 'h1'], all: true, shown: null,
        hints: [{ text: 'Regarde autour de lui.', marks: ['f2'] }, { text: 'L’une des deux est ton roi e1.', marks: ['e1'] }],
        tell: (found) => ({ title: found ? 'Oui, les deux !' : 'Il attaquait deux pièces', text: 'Tu n’as qu’un coup pour répondre.', shapes: [] }), wrong: (square) => `Il n’attaque pas ${square}.`,
    };
    function asked(of: Quiz) {
        const marks: unknown[] = [];
        const words: Array<[string, string]> = [];
        const board = new QuizBoard(of, { mark: (squares) => void marks.push([...squares]), markWrong: (uci) => void marks.push(uci) }, ({ text }: Line, title) => void words.push([title, plain(text)]));
        return { board, marks, words };
    }

    it('asks for all the pieces, one after the other', () => {
        const { board, marks, words } = asked(quiz);
        board.ask();
        expect([board.touch('a7'), board.touch('h1'), board.touch('h1'), board.touch('e1')]).toEqual([false, false, false, true]);
        expect(marks).toEqual(['a7a7', ['h1'], ['h1']]);
        expect(words).toEqual([['Une fourchette', 'Quelles pièces attaque-t-il ?'], ['Pas celle-là', 'Il n’attaque pas a7.'], ...Array(2).fill([linesOf('michel').ONE_OF_TWO, plain(linesOf('michel').oneOfTwo().text)])]);
        expect(page.heard).toEqual(['error', 'select', 'select', 'success']);
    });

    it('gives its hints one at a time, and no more than there are', () => {
        const { board, marks, words } = asked(quiz);
        expect(board.hasHint).toBe(true);
        for (let i = 0; i < 3; i++) board.hint();
        expect(board.hasHint).toBe(false);
        expect(marks).toEqual([['f2'], ['e1']]);
        expect(words).toEqual([['Un indice', 'Regarde autour de lui.'], ['Un indice', 'L’une des deux est ton roi e1.']]);
    });

    it('takes a move for an answer, and says where to look for another', () => {
        const open = again().ask(false)!;
        const { board, words } = asked(open);
        board.ask('On reprend.');
        expect([board.play('b8c6'), board.play('d8f6')]).toEqual([false, true]);
        expect(words[0]![1]).toMatch(/^On reprend\. /);
        expect(words[1]).toEqual(['Cherche encore', plain(open.wrong('b8c6'))]);
    });

    it('holds on one page: what was played is left out when it does not', () => {
        const { board, words } = asked({ ...quiz, text: 'Il ouvre une ligne. Laquelle de tes pièces est en danger ? Touche-la.' });
        board.ask('Tu as joué <strong>g6</strong>.');
        board.ask('Tu as joué <strong>g6</strong>, et il a pris ton pion.');
        expect(words.map(([, text]) => text)).toEqual(['Tu as joué g6. Il ouvre une ligne. Laquelle de tes pièces est en danger ? Touche-la.', 'Il ouvre une ligne. Laquelle de tes pièces est en danger ? Touche-la.']);
    });

    it('draws the answer on its own board, found or given up', () => {
        const { board } = asked(quiz);
        const from = { fen: OPERA.ply.fen, last: null };
        const found = board.answer(from, ['g8f6', 'f3b3'], 'e1');
        expect([found.way.length, found.stops, found.page.line]).toMatchObject([3, [{ at: 2, shapes: [] }], { mood: 'cheer', tone: 'good' }]);
        expect(board.answer(from, [], null).page).toMatchObject({ titleHtml: expect.stringContaining('Il attaquait deux pièces'), line: { mood: 'happy', tone: null } });
        // A move found is played on.
        const open = asked(again().ask(false)!).board;
        expect(open.answer(from, [], null).way.at(-1)!.last).toBe('d8f6');
    });
});

describe('how an answer is told', () => {
    it.each(['michel', 'vera'] as const)('has the title of its stop, and a face for each case: %s', (coach) => {
        page.coach = coach;
        const stop = { lesson: 'Il menace', remedy: 'Pare d’abord' };
        const { FOUND, foundTitle } = linesOf(coach);
        expect(manner(stop, 'why')).toEqual({ title: 'Il menace', mood: 'think', tone: null, first: '' });
        expect(manner(stop, 'play')).toEqual({ title: 'Pare d’abord', mood: 'happy', tone: 'good', first: '' });
        expect(manner({ ...stop, remedy: null }, 'play').title).toBe('Il menace');
        expect(manner(stop, 'play', 'Df6')).toEqual({ title: foundTitle('Df6'), mood: 'cheer', tone: 'good', first: FOUND });
    });

    it('goes through its boards, a page for each step', () => {
        const shown = again().demonstrate('why')!;
        const from = { fen: move(OPERA.ply.fen, 'g8f6').after, last: 'g8f6' };
        const { way, stops } = staged(from, shown);
        expect(way).toHaveLength(1 + shown.beats.reduce((sum, { boards }) => sum + boards.length, 0));
        expect(stops.map(({ at }) => at)).toEqual(shown.beats.map((_, i) => shown.beats.slice(0, i + 1).reduce((sum, { boards }) => sum + boards.length, 0)));
        const pages = pagesOf(shown, 'titre', { mood: 'think' }, 'D’abord.');
        expect(pages.map(({ line }) => line.text.startsWith('D’abord. '))).toEqual(pages.map((_, i) => i === 0));
    });

    it('finds a board on the way', () => {
        const way = playedOn({ fen: OPERA.ply.fen, last: null }, ['g8f6', 'f3b3']);
        expect(way.map(({ last }) => last)).toEqual([null, 'g8f6', 'f3b3']);
        expect([placeOn(way, way[2]!.fen), placeOn(way, 'ailleurs')]).toEqual([2, -1]);
    });

    it('plays a wrong move on: its own board first, its name first', () => {
        const wrong = move(OPERA.ply.fen, 'g8f6');
        const position = again();
        const { way, stops, pages } = refutation(wrong, position.demonstrate('why')!, position.moment!);
        expect(way[0]).toMatchObject({ fen: wrong.after, last: 'g8f6' });
        expect(stops).toHaveLength(pages.length);
        expect(plain(pages[0]!.line.text)).toMatch(/^Cf6 \? /);
        expect(pages[0]).toMatchObject({ titleHtml: expect.stringContaining(position.moment!.lesson), line: { mood: 'oops', tone: 'bad' } });
    });

    it('says where to look when there is nothing to show', () => {
        const position = again();
        const quiz = better(OPERA, { cause: 'threat' }, { viewer: 'black', level: 'intermediaire' })!;
        const other = move(OPERA.ply.fen, 'b8c6');
        expect(notThatOne(other, position, quiz).text).toBe(quiz.wrong('b8c6'));
        expect(notThatOne(other, position, null)).toEqual(linesOf('michel').retryWrong('Cc6'));
        expect(notThatOne(move(OPERA.ply.fen, 'g8f6'), position, quiz)).toEqual(linesOf('michel').retrySame('Cf6'));
    });
});

describe('the engine, asked by a screen', () => {
    afterEach(() => vi.useRealTimers());

    it('is left alone once the position is gone', async () => {
        const search = vi.fn(async () => ({ lines: [{ pv: ['e2e4'], cp: 20, mate: null }] }));
        const engine = () => ({ search }) as unknown as Engine;
        expect(await probing(engine, () => true)('fen', { depth: 1, movetime: 1 })).toEqual({ pv: ['e2e4'], cp: 20, mate: null });
        await expect(probing(engine, () => false)('fen', { depth: 1, movetime: 1 })).rejects.toThrow('gone');
        expect(search).toHaveBeenCalledTimes(1);
    });

    it('calls no move right when it fails', async () => {
        const broken = async () => { throw new Error('gone'); };
        expect(await judged(again(), 'b8c6', broken)).toEqual({ holds: false, shown: null, moment: null });
    });

    it('is waited for in silence, unless it takes a while', async () => {
        vi.useFakeTimers();
        const wait = vi.fn();
        await judged(again(), 'd8f6', async () => null, wait);
        expect(wait).not.toHaveBeenCalled();
        const slow = judged(again(), 'b8c6', () => new Promise((resolve) => setTimeout(() => resolve(null), 400)), wait);
        await vi.advanceTimersByTimeAsync(200);
        expect(wait).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(400);
        expect((await slow).holds).toBe(false);
    });
});
