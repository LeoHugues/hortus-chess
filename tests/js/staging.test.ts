import { describe, expect, it } from 'vitest';
import type { InsightShape, InsightTone } from '../../assets/chess/domain/coach/Shapes.ts';
import { type Scene, stage, tinted } from '../../assets/chess/domain/coach/Staging.ts';

/** How the ideas become scenes: one message for each, never two drawings on one board. */
const arrow = (from: string, to: string, tone: InsightTone = 'best', san = to): InsightShape => ({ kind: 'arrow', from, to, tone, san });
const ring = (square: string): InsightShape => ({ kind: 'ring', square, tone: 'idea' });
const scene = (said: string, ...shapes: InsightShape[]): Scene => ({ phrases: said ? [said] : [], shapes });
const scenes = (...told: Scene[]) => stage(told).map(({ phrases, shapes }) => `${phrases.join(' ')} [${shapes.length}]`);

describe('the scenes of a move', () => {
    it('are one for each drawing', () => {
        expect(scenes(scene('Pourquoi.', ring('f4')), scene('Et aussi.', ring('g5')))).toEqual(['Pourquoi. [1]', 'Et aussi. [1]']);
    });

    it('keep together what is said without a drawing of its own', () => {
        expect(scenes(scene('Pourquoi.', ring('f4')), scene('Au passage.'))).toEqual(['Pourquoi. Au passage. [1]']);
        // A drawing never comes with the words of the idea before it.
        expect(scenes(scene('Au passage.'), scene('Pourquoi.', ring('f4')))).toEqual(['Au passage. [0]', 'Pourquoi. [1]']);
    });

    it('do not draw the same move twice', () => {
        expect(scenes(scene('Il menace.', arrow('f4', 'g5')), scene('Ce coup cloue.', arrow('f4', 'g5'), ring('d8')))).toEqual(['Il menace. Ce coup cloue. [1]']);
        // The same squares, another meaning.
        expect(scenes(scene('Il menace.', arrow('f4', 'g5', 'threat')), scene('Joue.', arrow('f4', 'g5')))).toHaveLength(2);
    });

    it('are none when there is nothing to say', () => {
        expect(scenes(scene(''))).toEqual([]);
        expect(scenes(scene('Rien à dessiner.'))).toEqual(['Rien à dessiner. [0]']);
    });
});

describe('the colour of a move in its sentence', () => {
    const colours = (phrase: string, ...shapes: InsightShape[]) => tinted({ phrases: [phrase], shapes }).phrases[0];

    it('is that of its arrow', () => {
        expect(colours('<strong>Fg5</strong>, pas <strong>dxe5</strong>', arrow('f4', 'g5', 'best', 'Fg5'))).toBe('<strong class="tone-best">Fg5</strong>, pas <strong>dxe5</strong>');
        expect(colours('<strong>Fg5</strong>', ring('g5'))).toBe('<strong>Fg5</strong>');
    });

    it('goes in order when two moves are written the same', () => {
        // The pawn a5 takes on b4, the pawn a3 takes back.
        const taking = [arrow('a5', 'b4', 'threat', 'axb4'), arrow('a3', 'b4', 'reply', 'axb4')];
        expect(colours('<strong>axb4</strong>, puis <strong>axb4</strong>', ...taking)).toBe('<strong class="tone-threat">axb4</strong>, puis <strong class="tone-reply">axb4</strong>');
    });
});
