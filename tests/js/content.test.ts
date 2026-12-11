import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { Chess } from 'chess.js';

/** Every position and move of the lessons and openings (content/*.yaml) is legal. */
const lessons = parse(readFileSync(new URL('../../content/lessons.yaml', import.meta.url), 'utf8')) as Array<Record<string, any>>;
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
            for (const arrow of step.arrows ?? []) {
                expect(arrow).toMatch(/^[a-h][1-8][a-h][1-8]$/);
            }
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
});
