import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
    accuracyOf, classCount, colorOfPly, estimateSeconds, formatDuration, keyMoments, phaseAt, phaseReport, phaseStarts, suggestedTheme,
    type ReportPly,
} from '../../assets/chess/domain/GameReport.ts';
import { reviewFailed, reviewOffer, reviewVariation } from '../../assets/chess/domain/Michel.ts';

const ply = (cls: ReportPly['class'], loss: number, extra: Partial<ReportPly> = {}): ReportPly => ({ san: 'e4', cp: 0, mate: null, best: 'e2e4', bestSan: 'e4', class: cls, loss, ...extra });

describe('GameReport', () => {
    it('tells whose move it is, Black first after a set-up position', () => {
        expect(colorOfPly(0)).toBe('white');
        expect(colorOfPly(1)).toBe('black');
        expect(colorOfPly(0, 'black')).toBe('black');
    });

    it('finds the phases of a game: the opening, then the middlegame and the endgame', () => {
        const start = new Chess().fen();
        expect(phaseStarts([start, start])).toEqual({ middlegame: null, endgame: null });
        const endgame = '8/5k2/8/3R4/8/8/5K2/8 w - - 0 50';
        const starts = phaseStarts([start, start, endgame]);
        expect(starts.endgame).toBe(2);
        expect(starts.middlegame).toBe(2);
        expect(phaseAt(0, starts)).toBe('opening');
        expect(phaseAt(2, starts)).toBe('endgame');
    });

    it('rates a series of moves: perfect without loss, lower with a blunder', () => {
        expect(accuracyOf([])).toBeNull();
        expect(accuracyOf([0, 0, 0])).toBe(100);
        expect(accuracyOf([0, 0, 40])!).toBeLessThan(70);
    });

    it('splits the accuracy by phase, for both sides', () => {
        const plies = [ply('best', 0), ply('good', 3), ply('blunder', 30), ply('best', 0)];
        const reports = phaseReport(plies, { middlegame: 2, endgame: null });
        expect(reports.map((r) => r.phase)).toEqual(['opening', 'middlegame']);
        expect(reports[1]!.accuracy.white!).toBeLessThan(reports[0]!.accuracy.white!);
    });

    it('keeps the key moments in order, the worst marked as the turning point', () => {
        const plies = [ply('best', 0), ply('mistake', 12), ply('blunder', 25), ply('blunder', 40), ply('inaccuracy', 6)];
        const moments = keyMoments(plies, (i) => i % 2 === 0);
        expect(moments.map((m) => m.index)).toEqual([2, 3]); // the opponent’s mistake (1) is not one of his blunders
        expect(moments.find((m) => m.turning)?.index).toBe(3);
        expect(moments.map((m) => m.mine)).toEqual([true, false]);
    });

    it('shows the inaccuracies when there is nothing worse, and nothing after a clean game', () => {
        expect(keyMoments([ply('inaccuracy', 6), ply('best', 0)], (i) => i === 0).map((m) => m.class)).toEqual(['inaccuracy']);
        expect(keyMoments([ply('best', 0), ply('excellent', 1)], () => true)).toEqual([]);
    });

    it('counts the moves of each class', () => {
        const counts = classCount([ply('best', 0), ply('blunder', 30), ply('best', 0)], 'white');
        expect(counts.best).toBe(2);
        expect(counts.blunder).toBe(0);
    });

    it('suggests the mates after a missed one, else the weakest phase', () => {
        const missed = [ply('best', 0, { mate: 3, cp: null }), ply('good', 2, { mate: 2, cp: null }), ply('blunder', 40, { cp: 50 })];
        expect(suggestedTheme(missed, 'white')).toBe('mate');
        const weak = [ply('best', 0), ply('best', 0), ply('best', 0), ply('best', 0), ply('best', 0), ply('best', 0), ply('blunder', 30), ply('best', 0), ply('mistake', 12), ply('best', 0), ply('mistake', 14)];
        expect(suggestedTheme(weak, 'white', 'white', { middlegame: 6, endgame: null })).toBe('middlegame');
        expect(suggestedTheme([ply('best', 0)], 'white', 'white', { middlegame: null, endgame: null })).toBeNull();
    });

    it('says how long the review takes', () => {
        expect(estimateSeconds(1)).toBe(3);
        expect(formatDuration(12)).toBe('12 s');
        expect(formatDuration(80)).toBe('1 min 20');
        expect(formatDuration(121)).toBe('2 min');
    });
});

describe('Michel in the review', () => {
    it('offers, apologises and comments a variation', () => {
        expect(reviewOffer('20 s').text).toContain('20 s');
        expect(reviewFailed().mood).toBe('oops');
        expect(reviewVariation('Cf3').text).toContain('<strong>Cf3</strong>');
    });
});
