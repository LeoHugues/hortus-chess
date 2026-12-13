import { describe, expect, it } from 'vitest';
import { bestReply, goalReached, goodMoves, keepsGoal, outcomeOf, spoiledBecause, verdict, type TablebaseAnswer } from '../../assets/chess/domain/Endgame.ts';

/** The answer of Lichess's tablebase for « le roi en sixième » (4k3/8/4K3/4P3/8/8/8/8 w), trimmed. */
const SIXTH: TablebaseAnswer = {
    category: 'win',
    dtm: 21,
    moves: [
        { uci: 'e6d6', san: 'Kd6', category: 'loss', dtm: -20 },
        { uci: 'e6f6', san: 'Kf6', category: 'loss', dtm: -20 },
        { uci: 'e6d5', san: 'Kd5', category: 'draw', dtm: null },
        { uci: 'e6f5', san: 'Kf5', category: 'draw', dtm: null },
    ],
};

const position = (over: Partial<{ theirPieces: number; checkmate: boolean; deadDraw: boolean; promoted: boolean }> = {}) =>
    ({ theirPieces: 2, checkmate: false, deadDraw: false, promoted: false, ...over });

describe('the tablebase’s verdict', () => {
    it('counts a win the fifty-move rule takes away as a draw', () => {
        expect(outcomeOf('win')).toBe('win');
        expect(outcomeOf('maybe-loss')).toBe('loss');
        expect(outcomeOf('cursed-win')).toBe('draw');
        expect(outcomeOf('blessed-loss')).toBe('draw');
        expect(outcomeOf('unknown')).toBeNull();
    });

    it('is shown to the player as a mate in moves, or a draw', () => {
        expect(verdict(SIXTH)).toBe('Mat en 11');
        expect(verdict({ category: 'draw', dtm: null, moves: [] })).toBe('Nulle');
    });
});

describe('a move', () => {
    it('keeps a win when the opponent is lost', () => {
        expect(keepsGoal('promote', 'loss')).toBe(true);
        expect(keepsGoal('mate', 'draw')).toBe(false);
        expect(keepsGoal('mate', 'blessed-loss')).toBe(false);
    });

    it('keeps a draw unless the opponent wins', () => {
        expect(keepsGoal('draw', 'draw')).toBe(true);
        expect(keepsGoal('draw', 'loss')).toBe(true);
        expect(keepsGoal('draw', 'cursed-win')).toBe(true);
        expect(keepsGoal('draw', 'win')).toBe(false);
        expect(keepsGoal('draw', 'unknown')).toBe(false);
    });

    it('that keeps the goal is listed best first, for the hint', () => {
        expect(goodMoves('promote', SIXTH)).toEqual(['e6d6', 'e6f6']);
        expect(goodMoves('draw', SIXTH)).toEqual(['e6d6', 'e6f6', 'e6d5', 'e6f5']);
    });

    it('that spoils the goal is explained', () => {
        expect(spoiledBecause('mate', 'draw', true)).toContain('Pat');
        expect(spoiledBecause('mate', 'blessed-loss', false)).toContain('cinquante coups');
        expect(spoiledBecause('promote', 'draw', false)).toContain('laisse filer le gain');
        expect(spoiledBecause('draw', 'win', false)).toContain('perd');
    });
});

describe('the opponent', () => {
    it('plays the tablebase’s first move, the best', () => {
        expect(bestReply(SIXTH)).toBe('e6d6');
        expect(bestReply({ category: 'draw', dtm: null, moves: [] })).toBeNull();
    });
});

describe('the goal', () => {
    it('of a mate is the mate', () => {
        expect(goalReached('mate', position(), 5, 0)).toBe(false);
        expect(goalReached('mate', position({ checkmate: true }), 5, 0)).toBe(true);
    });

    it('of a pawn is its promotion, of a capture the opponent’s king alone', () => {
        expect(goalReached('promote', position({ promoted: true }), 3, 0)).toBe(true);
        expect(goalReached('capture', position({ theirPieces: 1 }), 3, 0)).toBe(true);
        expect(goalReached('capture', position(), 3, 0)).toBe(false);
    });

    it('of a draw is held after its moves, or as soon as it cannot be lost', () => {
        expect(goalReached('draw', position(), 7, 8)).toBe(false);
        expect(goalReached('draw', position(), 8, 8)).toBe(true);
        expect(goalReached('draw', position({ deadDraw: true }), 2, 8)).toBe(true);
    });
});
