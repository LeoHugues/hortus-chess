import { describe, expect, it } from 'vitest';
import { material } from '../../assets/chess/domain/Material.ts';
import {
    puzzleStreakLine,
    gameOver,
    advice,
    commentMove,
    journeyLeft,
    journeyOver,
    mistakeStart,
    puzzleCorrect,
    reviewStart,
    reviewSummary,
    rushEnd,
    rushSolved,
    rushWrong,
    tip,
    TIPS,
} from '../../assets/chess/domain/Michel.ts';
import { escapeHtml, moveHeadline, moveScenes, puzzleTrait } from '../../assets/chess/domain/Speech.ts';

const first = () => 0;

describe('Material', () => {
    it('finds nothing taken at the start', () => {
        const start = material('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
        expect(start.captured).toEqual({ white: [], black: [] });
        expect(start.balance).toBe(0);
    });

    it('lists the taken pieces, weakest first, and the balance for White', () => {
        // White took a black knight and a pawn; Black took a white pawn.
        const { captured, balance } = material('r1bqkbnr/ppp2ppp/8/4p3/8/8/PPP2PPP/RNBQKBNR w KQkq - 0 5');
        expect(captured.white).toEqual(['p', 'n']);
        expect(captured.black).toEqual(['P', 'P']);
        expect(balance).toBe(2);
    });

    it('never counts below zero after a promotion', () => {
        const { captured } = material('QQ2k3/8/8/8/8/8/8/4K3 w - - 0 1');
        expect(captured.black).not.toContain('Q');
    });
});

describe('Michel', () => {
    it('greets the player for the time of day, by name', () => {
        expect(advice('On joue ?', 'happy', { hour: 8, name: 'Léa' }).text).toBe('Bonjour, Léa ! On joue ?');
        expect(advice('On joue ?', 'happy', { hour: 21, name: 'Léa' }).text).toContain('Bonsoir, Léa');
        // Hello once: what comes later goes straight to the point.
        expect(advice('Tim a joué : c’est à toi !', 'wow', null)).toEqual({ text: 'Tim a joué : c’est à toi !', mood: 'wow' });
    });

    it('escapes the names: his lines are shown as HTML', () => {
        expect(escapeHtml('<b>"x" & \'y\'</b>')).toBe('&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;');
        expect(advice('<img src=x>', 'happy', { hour: 10, name: '<img src=x>' }).text).not.toContain('<img');
        expect(mistakeStart('<script>', 'Cf3', first).text).not.toContain('<script>');
    });

    it('tells which side plays in a puzzle', () => {
        expect(puzzleTrait('black')).toBe('Trait aux Noirs');
        expect(puzzleTrait('white')).toBe('Trait aux Blancs');
        // How many moves are left would be a hint: never said.
        expect(puzzleCorrect(first).text).not.toMatch(/\d\/\d/);
    });

    it('cheers a win and comforts a loss', () => {
        expect(gameOver('win', first).mood).toBe('cheer');
        expect(gameOver('loss', first).tone).toBe('bad');
        expect(gameOver('draw', first).mood).toBe('neutral');
    });

    it('sums up a review from the accuracy', () => {
        expect(reviewSummary(null, 0, 0, null).mood).toBe('neutral');
        expect(reviewSummary(93, 0, 0, 'win', first).mood).toBe('cheer');
        expect(reviewSummary(80, 1, 0, 'win', first).text).toContain('une gaffe');
        expect(reviewSummary(40, 3, 2, 'loss', first).mood).toBe('oops');
    });

    it('promises nothing in the summary: where the review leads is said below it', () => {
        const said = [reviewSummary(93, 0, 0, 'win', first), reviewSummary(80, 1, 0, 'win', first), reviewSummary(60, 1, 2, 'loss', first), reviewSummary(40, 3, 2, 'loss', first), reviewSummary(40, 3, 2, 'win', first)];
        for (const { text } of said) expect(text).not.toMatch(/regard|bouton|clique/i);
        expect(reviewSummary(60, 0, 2, 'loss', first).text).toBe('60,0 % de précision. La partie a basculé 2 fois.');
    });

    it('leads the way through a review: at its start, before its end, when all has been seen', () => {
        expect(reviewStart(true).text).toBe('« Suivant » déroule la partie jusqu’au premier moment à voir.');
        expect(reviewStart(false).text).toBe('Avance avec « Suivant » : je commente chaque coup.');
        expect(journeyLeft(1).text).toBe('Il te reste un moment à voir. Au bout, ce qu’il faut retenir de cette partie.');
        expect(journeyLeft(3).text).toBe('Il te reste trois moments à voir. Au bout, ce qu’il faut retenir de cette partie.');
        expect(journeyOver(2, false)).toMatchObject({ text: 'Tu as tout revu, bravo. Voici les deux choses à retenir de cette partie.', mood: 'cheer' });
        expect(journeyOver(1, false).text).toBe('Tu as tout revu, bravo. Voici ce qu’il faut retenir de cette partie.');
        // Another day: no cheers for what was done then.
        expect(journeyOver(2, true)).toMatchObject({ text: 'On l’a déjà revue ensemble. Voici les deux choses à retenir.', mood: 'happy' });
    });

    it('has a word of his own for a move he finds nothing to say about', () => {
        const [alone, ...others] = moveScenes(commentMove('blunder', 'Dh5', true, first), []);
        expect(others).toEqual([]);
        expect(alone).toMatchObject({ mood: 'oops', shapes: [] });
        expect(alone!.text).toContain('<strong>Dh5</strong>');
        expect(moveScenes(commentMove('blunder', 'Dh5', false, first), [])).toHaveLength(1);
    });

    it('keeps the same face from one scene of a move to the next', () => {
        const ring = { kind: 'ring', square: 'f4', tone: 'threat' } as const;
        const shown = moveScenes(commentMove('blunder', 'Dh5', true, first), [{ phrases: ['Il reprend.', 'Ton fou est attaqué.'], shapes: [ring] }, { phrases: ['Et ta tour aussi.'], shapes: [] }]);
        expect(shown.map(({ text, mood, shapes }) => [text, mood, shapes.length])).toEqual([['Il reprend. Ton fou est attaqué.', 'oops', 1], ['Et ta tour aussi.', 'oops', 0]]);
    });

    it('gives a headline that holds in the bubble', () => {
        expect(moveHeadline('blunder', 'dxe5')).toBe('dxe5 est une gaffe');
        expect(moveHeadline('miss', 'Cc3')).toBe('Occasion manquée');
    });

    it('counts the rush', () => {
        expect(rushSolved(10, 5, first).mood).toBe('cheer');
        expect(rushWrong(2, 3).text).toContain('Plus qu’une vie');
        expect(rushWrong(3, 3).text).toContain('fini');
        expect(rushEnd(25, true).text).toContain('record');
    });

    it('has tips to give', () => {
        expect(TIPS.length).toBeGreaterThan(5);
        expect(TIPS).toContain(tip(first).text);
    });
});

describe('the puzzles solved in a row', () => {
    const streak = { current: 0, best: 0, record: false, milestone: false, broken: 0, counted: true };

    it('says a milestone, a record, a streak that ends', () => {
        expect(puzzleStreakLine({ ...streak, current: 5, best: 5, milestone: true, record: true })?.text).toContain('ton record');
        expect(puzzleStreakLine({ ...streak, current: 10, best: 14, milestone: true })?.text).toContain('<strong>10</strong> problèmes d’affilée');
        expect(puzzleStreakLine({ ...streak, current: 7, best: 7, record: true })?.text).toContain('Nouveau record');
        expect(puzzleStreakLine({ ...streak, broken: 6 })?.text).toContain('Ta série de 6');
    });

    it('keeps quiet otherwise', () => {
        expect(puzzleStreakLine({ ...streak, current: 2, best: 9 })).toBeNull();
        expect(puzzleStreakLine({ ...streak, broken: 2 })).toBeNull();
        expect(puzzleStreakLine({ ...streak, current: 5, best: 5, milestone: true, record: true, counted: false }), 'a puzzle seen before').toBeNull();
    });
});
