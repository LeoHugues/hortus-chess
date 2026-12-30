import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { Chess } from 'chess.js';
import { lessonDrawing } from '../../assets/chess/domain/coach/Sketch.ts';

/** Every position and move of the lessons and openings (content/*.yaml) is legal. */
const lessons = parse(readFileSync(new URL('../../content/lessons.yaml', import.meta.url), 'utf8')) as Array<Record<string, any>>;
const endgames = (parse(readFileSync(new URL('../../content/endgames.yaml', import.meta.url), 'utf8')) as Array<Record<string, any>>)
    .flatMap((chapter) => chapter.endgames.map((e: Record<string, any>) => ({ ...e, theme: chapter.theme })));
const openings = parse(readFileSync(new URL('../../content/openings.yaml', import.meta.url), 'utf8')) as Array<Record<string, any>>;

describe('lessons', () => {
    it.each(lessons.map((l) => [l.slug, l]))('%s is playable', (_slug, lesson) => {
        expect(lesson.title).toBeTruthy();
        expect(['K', 'Q', 'R', 'B', 'N', 'P']).toContain(lesson.piece);
        for (const step of lesson.steps) {
            const chess = new Chess(step.fen);
            if (step.type === 'move') {
                for (const uci of step.solution) {
                    expect(() => chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }), `${lesson.slug}: ${uci}`).not.toThrow();
                }
            }
            // What a lesson shows is drawn whole: every line where its piece goes, every square ringed.
            const shapes = lessonDrawing(step.fen, step.arrows, step.highlights);
            const lines = step.arrows ?? [];
            expect(shapes.filter((shape) => shape.kind === 'line').map((shape) => `${shape.from}${shape.to}`)).toEqual(lines);
            expect(shapes.filter((shape) => shape.kind === 'ring').map((shape) => shape.square)).toEqual(step.highlights ?? [...new Set(lines.map((line: string) => line.slice(2)))]);
            if (step.type === 'practice') {
                expect(step.goal).toBe('mate');
                expect(step.moves).toBeGreaterThan(0);
            }
        }
    });
});

describe('openings', () => {
    it.each(openings.map((o) => [o.slug, o]))('%s is a legal line', (_slug, opening) => {
        const chess = new Chess();
        for (const san of opening.moves) {
            expect(() => chess.move(san), `${opening.slug}: ${san}`).not.toThrow();
        }
        expect(['white', 'black']).toContain(opening.color);
    });

    it.each(openings.map((o) => [o.slug, o]))('%s says what each move is for', (_slug, opening) => {
        expect(opening.reasons).toHaveLength(opening.moves.length);
        // Two of them hold in Michel's bubble.
        for (const reason of opening.reasons) expect(reason.length, reason).toBeLessThanOrEqual(90);
    });

    it.each(openings.map((o) => [o.slug, o]))('%s knows other good moves, of the learner’s side', (_slug, opening) => {
        for (const [rank, others] of Object.entries(opening.others as Record<string, Record<string, string>>)) {
            const chess = new Chess();
            for (const san of opening.moves.slice(0, Number(rank))) chess.move(san);
            expect(chess.turn() === 'w' ? 'white' : 'black', `${opening.slug} ${rank}`).toBe(opening.color);
            for (const [san, what] of Object.entries(others)) {
                expect(() => new Chess(chess.fen()).move(san), `${opening.slug} ${rank}: ${san}`).not.toThrow();
                expect(san).not.toBe(opening.moves[Number(rank)]);
                expect(what).toBeTruthy();
            }
        }
    });
});

describe('endgames', () => {
    it.each(endgames.map((e) => [e.slug, e]))('%s can be played against the tablebase', (_slug, endgame) => {
        const chess = new Chess(endgame.fen);
        expect(chess.isGameOver()).toBe(false);
        // The tablebase knows positions of seven pieces or fewer.
        expect(endgame.fen.split(' ')[0].match(/[pnbrqk]/gi).length).toBeLessThanOrEqual(7);
        expect(['mate', 'promote', 'capture', 'draw']).toContain(endgame.goal);
        if (endgame.goal === 'draw') expect(endgame.moves).toBeGreaterThan(0);
        if (endgame.goal === 'promote') expect(chess.board().flat().some((s) => s?.type === 'p' && s.color === chess.turn())).toBe(true);
        expect(['K', 'Q', 'R', 'B', 'N', 'P']).toContain(endgame.piece);
        for (const key of ['title', 'summary', 'body', 'hint', 'success', 'theme']) expect(endgame[key], key).toBeTruthy();
    });

    it('has a slug of its own for each endgame', () => {
        expect(new Set(endgames.map((e) => e.slug)).size).toBe(endgames.length);
    });
});
