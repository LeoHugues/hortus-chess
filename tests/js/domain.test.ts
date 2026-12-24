import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { Clock, describePace, formatClock, formatDelay } from '../../assets/chess/domain/Clock.ts';
import { PuzzleSession } from '../../assets/chess/domain/PuzzleSession.ts';
import { classify, gameAccuracy, moveAccuracy, review, type PositionEval } from '../../assets/chess/domain/Review.ts';
import { formatEvaluation, winPercentFromCp } from '../../assets/chess/domain/WinningChances.ts';
import { boardOutcome, describe as describeOutcome, timeout } from '../../assets/chess/domain/Outcome.ts';
import { OpeningTrainer } from '../../assets/chess/domain/OpeningTrainer.ts';
import { RushSession } from '../../assets/chess/domain/RushSession.ts';
import { BotPlayer } from '../../assets/chess/domain/BotPlayer.ts';
import type { Engine } from '../../assets/chess/ports/Engine.ts';

describe('Clock', () => {
    it('runs the side to move and adds the increment', () => {
        let now = 0;
        const clock = new Clock(60_000, 2_000, () => now);
        clock.start('white');
        now = 10_000;
        clock.press('white');
        expect(clock.timeLeft('white')).toBe(52_000);
        now = 15_000;
        expect(clock.timeLeft('black')).toBe(55_000);
        expect(clock.state().running).toBe('black');
    });

    it('tells who flagged', () => {
        let now = 0;
        const clock = new Clock(1_000, 0, () => now);
        clock.start('white');
        now = 1_500;
        expect(clock.flagged()).toBe('white');
    });

    it('formats like a clock', () => {
        expect(formatClock(299_000)).toBe('4:59');
        expect(formatClock(7_300)).toBe('0:07.3');
        expect(formatClock(3_720_000)).toBe('1:02:00');
    });

    it('writes the time left for a move in correspondence', () => {
        expect(formatDelay(190_000_000)).toBe('2 j 4 h');
        expect(formatDelay(259_200_000)).toBe('3 j');
        expect(formatDelay(18_720_000)).toBe('5 h 12');
        expect(formatDelay(18_000_000)).toBe('5 h');
        expect(formatDelay(2_580_000)).toBe('43 min');
        expect(formatDelay(-5)).toBe('1 min');
    });

    it('writes the pace of a game', () => {
        expect(describePace({ initial: 600_000, increment: 0 }, null)).toBe('10 + 0');
        expect(describePace({ initial: 30_000, increment: 2_000 }, null)).toBe('½ + 2');
        expect(describePace(null, 3)).toBe('3 jours par coup');
        expect(describePace(null, 1)).toBe('1 jour par coup');
        expect(describePace(null, null)).toBe('');
    });
});

describe('PuzzleSession', () => {
    it('plays the opening move and accepts the solution', () => {
        const puzzle = new PuzzleSession('6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1', ['h7h6', 'd1d8']);
        expect(puzzle.playerColor).toBe('white');
        puzzle.start();
        expect(puzzle.tryMove('d1d8')).toEqual({ kind: 'correct', reply: null, solved: true });
        expect(puzzle.isClean()).toBe(true);
    });

    it('fails on a wrong move and lets one retry', () => {
        const puzzle = new PuzzleSession('6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1', ['h7h6', 'd1d8']);
        puzzle.start();
        expect(puzzle.tryMove('d1d7').kind).toBe('wrong');
        expect(puzzle.status).toBe('failed');
        puzzle.retry();
        expect(puzzle.tryMove('d1d8').kind).toBe('correct');
        expect(puzzle.status).toBe('solved');
        expect(puzzle.isClean()).toBe(false);
        expect(puzzle.wasHelped()).toBe(true);
    });

    it('accepts another mating move than the written one', () => {
        // Two rooks: Ra8# and Rb8# both mate.
        const puzzle = new PuzzleSession('6k1/2p2ppp/8/8/8/8/R4PPP/1R4K1 b - - 0 1', ['c7c6', 'b1b8']);
        puzzle.start();
        expect(puzzle.tryMove('a2a8')).toEqual({ kind: 'correct', reply: null, solved: true });
    });

    it('answers with the opponent move in a longer puzzle', () => {
        const puzzle = new PuzzleSession('3qr1k1/5ppp/8/8/8/8/4QPPP/4R1K1 b - - 0 1', ['h7h6', 'e2e8', 'd8e8', 'e1e8']);
        puzzle.start();
        expect(puzzle.tryMove('e2e8')).toEqual({ kind: 'correct', reply: 'd8e8', solved: false });
        expect(puzzle.progress).toEqual({ found: 1, total: 2 });
        expect(puzzle.tryMove('e1e8').kind).toBe('correct');
        expect(puzzle.status).toBe('solved');
    });

    it('rejects illegal moves without failing', () => {
        const puzzle = new PuzzleSession('6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1', ['h7h6', 'd1d8']);
        puzzle.start();
        expect(puzzle.tryMove('d1a4').kind).toBe('illegal');
        expect(puzzle.status).toBe('playing');
    });
});

describe('Review', () => {
    it('converts centipawns to winning chances as Lichess does', () => {
        expect(winPercentFromCp(0)).toBeCloseTo(50);
        expect(winPercentFromCp(100)).toBeCloseTo(59.1, 1);
        expect(winPercentFromCp(-300)).toBeCloseTo(24.9, 1);
    });

    it('classifies by winning chances lost', () => {
        expect(classify(20, false, false)).toBe('blunder');
        expect(classify(12, false, false)).toBe('mistake');
        expect(classify(6, false, false)).toBe('inaccuracy');
        expect(classify(3, false, false)).toBe('good');
        expect(classify(1, false, false)).toBe('excellent');
        expect(classify(0, true, false)).toBe('best');
        expect(classify(40, false, true)).toBe('forced');
    });

    it('gives 100 to a move that loses nothing and less to one that does', () => {
        expect(moveAccuracy(50, 55)).toBe(100);
        expect(moveAccuracy(60, 30)).toBeLessThan(30);
    });

    it('reviews a game where Black blunders the queen', () => {
        const chess = new Chess();
        const sans = ['e4', 'e5', 'Qh5', 'Qg5', 'Qxg5'];
        const plies = sans.map((san) => {
            const fen = chess.fen();
            const legalMoves = chess.moves().length;
            const move = chess.move(san);
            return { san, uci: move.from + move.to, fen, legalMoves };
        });
        const evals: PositionEval[] = [
            { cp: 20, mate: null, best: 'e2e4' },
            { cp: 30, mate: null, best: 'e7e5' },
            { cp: 25, mate: null, best: 'd1h5' },
            { cp: 0, mate: null, best: 'b8c6' },
            { cp: 900, mate: null, best: 'h5g5' },
            { cp: 900, mate: null, best: null },
        ];
        const reviewed = review(plies, evals);
        expect(reviewed[3]!.class).toBe('blunder');
        expect(reviewed[3]!.color).toBe('black');
        expect(reviewed[4]!.class).toBe('best');
        expect(gameAccuracy(reviewed, evals, 'white')!).toBeGreaterThan(gameAccuracy(reviewed, evals, 'black')!);
    });

    it('tells theory, the only good move and the missed chance', () => {
        const chess = new Chess();
        const sans = ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7+', 'Kxf7'];
        const plies = sans.map((san, i) => {
            const fen = chess.fen();
            const legalMoves = chess.moves().length;
            const move = chess.move(san);
            return { san, uci: move.from + move.to, fen, legalMoves, book: i < 2 };
        });
        const evals: PositionEval[] = [
            { cp: 20, mate: null, best: 'e2e4' },
            { cp: 30, mate: null, best: 'e7e5' },
            { cp: 25, mate: null, best: 'd1h5' },
            // 2… Cc6 is the only good move: the engine's second choice loses a lot.
            { cp: 30, mate: null, best: 'b8c6', second: { cp: 400, mate: null } },
            { cp: 30, mate: null, best: 'f1c4' },
            { cp: -900, mate: null, best: 'e8f7' },
            { cp: -900, mate: null, best: null },
        ];
        const reviewed = review(plies, evals);
        expect(reviewed[0]!.class).toBe('book');
        expect(reviewed[1]!.class).toBe('book');
        expect(reviewed[3]!.class).toBe('great');
    });

    it('calls a mistake after a gift a missed chance', () => {
        const chess = new Chess();
        const sans = ['e4', 'e5', 'Nf3', 'Qh4', 'Nc3'];
        const plies = sans.map((san) => {
            const fen = chess.fen();
            const legalMoves = chess.moves().length;
            const move = chess.move(san);
            return { san, uci: move.from + move.to, fen, legalMoves };
        });
        const evals: PositionEval[] = [
            { cp: 20, mate: null, best: 'e2e4' },
            { cp: 30, mate: null, best: 'e7e5' },
            { cp: 30, mate: null, best: 'g1f3' },
            // 2… Dh4 hangs the queen: White could win it…
            { cp: 30, mate: null, best: 'b8c6' },
            { cp: 800, mate: null, best: 'f3h4' },
            // …but 3. Cc3 lets it go, and White is back where it stood.
            { cp: 40, mate: null, best: null },
        ];
        const reviewed = review(plies, evals);
        expect(reviewed[3]!.class).toBe('blunder');
        expect(reviewed[4]!.class).toBe('miss');
    });

    it('writes evaluations as on a board', () => {
        expect(formatEvaluation({ cp: 140, mate: null })).toBe('+1.4');
        expect(formatEvaluation({ cp: -30, mate: null })).toBe('−0.3');
        expect(formatEvaluation({ cp: null, mate: -2 })).toBe('#−2');
    });
});

describe('Outcome', () => {
    it('sees the mate', () => {
        const chess = new Chess();
        ['f3', 'e5', 'g4', 'Qh4#'].forEach((m) => chess.move(m));
        expect(boardOutcome(chess)).toEqual({ result: '0-1', winner: 'black', termination: 'mate' });
        expect(describeOutcome(boardOutcome(chess)!, 'white')).toBe('Défaite par mat');
    });

    it('draws on time when the opponent cannot mate', () => {
        const chess = new Chess('8/8/8/4k3/8/8/2N5/4K3 w - - 0 1');
        expect(timeout('black', chess).result).toBe('1/2-1/2');
        const rookUp = new Chess('8/8/8/4k3/8/8/2r5/4K3 w - - 0 1');
        expect(timeout('white', rookUp).result).toBe('0-1');
    });
});

describe('OpeningTrainer', () => {
    it('plays the other side and counts mistakes', () => {
        const trainer = new OpeningTrainer(['e4', 'c5', 'Nf3', 'd6'], 'black');
        expect(trainer.advance()).toEqual(['e2e4']);
        expect(trainer.tryMove('e7e5')).toEqual({ kind: 'wrong', expectedSan: 'c5' });
        expect(trainer.tryMove('c7c5')).toEqual({ kind: 'correct', reply: 'g1f3', done: false });
        expect(trainer.tryMove('d7d6')).toEqual({ kind: 'correct', reply: null, done: true });
        expect(trainer.mistakes).toBe(1);
    });
});

describe('RushSession', () => {
    it('ends after three mistakes', () => {
        const rush = new RushSession(180_000, () => 0);
        rush.record('a', true);
        rush.record('b', false);
        rush.record('c', false);
        expect(rush.isOver()).toBe(false);
        rush.record('d', false);
        expect(rush.isOver()).toBe(true);
        expect(rush.score).toBe(1);
    });
});

describe('BotPlayer', () => {
    const engine: Engine = {
        search: async () => ({ best: 'e7e5', lines: [] }),
        stop: () => {},
        terminate: () => {},
    };
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

    it('plays the engine move when it does not err', async () => {
        const bot = new BotPlayer(engine, { skill: 5, depth: 5, movetime: 100, uciElo: null, randomness: 0 }, () => 0.9);
        expect(await bot.choose(fen)).toBe('e7e5');
    });

    it('plays a random legal move when it errs', async () => {
        const bot = new BotPlayer(engine, { skill: 0, depth: 1, movetime: 100, uciElo: null, randomness: 1 }, () => 0.99);
        const move = await bot.choose(fen);
        const chess = new Chess(fen);
        expect(() => chess.move({ from: move.slice(0, 2), to: move.slice(2, 4) })).not.toThrow();
    });
});

describe('PuzzleSession for a lesson', () => {
    it('lets the player start when there is no opponent move', () => {
        const puzzle = new PuzzleSession('3qr1k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1', ['e2e8', 'd8e8', 'e1e8'], false);
        expect(puzzle.playerColor).toBe('white');
        expect(puzzle.start()).toBeNull();
        expect(puzzle.progress).toEqual({ found: 0, total: 2 });
        expect(puzzle.tryMove('e2e8')).toEqual({ kind: 'correct', reply: 'd8e8', solved: false });
        expect(puzzle.progress).toEqual({ found: 1, total: 2 });
        expect(puzzle.tryMove('e1e8').kind).toBe('correct');
        expect(puzzle.isClean()).toBe(true);
    });
});

describe('A bot in character', () => {
    const settings = { skill: 5, depth: 5, movetime: 100, uciElo: null, randomness: 0 };
    /** An engine that finds these lines, the first the best. */
    const finding = (...lines: Array<[string, number]>): Engine => ({
        search: async () => ({ best: lines[0]![0], lines: lines.map(([move, cp]) => ({ cp, mate: null, depth: 5, pv: [move] })) }),
        stop: () => {},
        terminate: () => {},
    });
    const start = new Chess().fen();

    it('plays the openings it knows, whatever the order of the moves', async () => {
        const bot = new BotPlayer(finding(['a2a3', 0]), { ...settings, repertoire: ['d4 d5 c4 e6 Nc3'] }, () => 0.5);
        expect(await bot.choose(start)).toBe('d2d4');
        const other = new Chess();
        for (const san of ['c4', 'e6', 'd4', 'd5']) other.move(san);
        expect(await bot.choose(other.fen())).toBe('b1c3');
        other.move('Nf3');
        expect(await bot.choose(other.fen())).toBe('a2a3');
    });

    it('prefers a move to its liking, when it is about as good', async () => {
        const lines: Array<[string, number]> = [['e2e4', 40], ['g1f3', 20]];
        expect(await new BotPlayer(finding(...lines), { ...settings, taste: 'knights' }).choose(start)).toBe('g1f3');
        expect(await new BotPlayer(finding(...lines), settings).choose(start)).toBe('e2e4');
        // Not at any price.
        expect(await new BotPlayer(finding(['e2e4', 400], ['g1f3', 20]), { ...settings, taste: 'knights' }).choose(start)).toBe('e2e4');
    });

    it('takes a piece left alone even when it slips, if it likes tactics', async () => {
        const hanging = '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1';
        const bot = new BotPlayer(finding(['e1e2', 0]), { ...settings, randomness: 1, endgameRandomness: 1, taste: 'tactics' }, () => 0.99);
        expect(await bot.choose(hanging)).toBe('d1d5');
    });

    it('is more fragile in the endgame than before, when told so', async () => {
        const fragile = { ...settings, randomness: 0, endgameRandomness: 1 };
        const middlegame = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
        expect(await new BotPlayer(finding(['d2d4', 0]), fragile, () => 0).choose(middlegame)).toBe('d2d4');
        const endgame = '4k3/pp6/8/8/8/8/PP6/3RK3 w - - 0 1';
        expect(await new BotPlayer(finding(['d1d7', 0]), fragile, () => 0).choose(endgame)).not.toBe('d1d7');
    });
});

describe('An opening learnt', () => {
    const line = ['e4', 'e5', 'Nf3', 'Nc6'];

    it('lets another good move go, but comes back to the line', () => {
        const trainer = new OpeningTrainer(line, 'white', { 2: { Nc3: 'la partie viennoise' } });
        trainer.tryMove('e2e4');
        expect(trainer.tryMove('b1c3')).toEqual({ kind: 'other', expectedSan: 'Nf3', san: 'Nc3', what: 'la partie viennoise' });
        expect(trainer.mistakes).toBe(0);
        expect(trainer.tryMove('a2a3')).toEqual({ kind: 'wrong', expectedSan: 'Nf3' });
        expect(trainer.mistakes).toBe(1);
        expect(trainer.tryMove('g1f3')).toEqual({ kind: 'correct', reply: 'b8c6', done: true });
    });
});
