import { describe, expect, it } from 'vitest';
import type { InsightShape, InsightTone } from '../../assets/chess/domain/coach/Shapes.ts';
import { type Panel, stage, tinted } from '../../assets/chess/domain/coach/Staging.ts';

/** How the ideas become scenes: one message for each, never two drawings on one board. */
const arrow = (from: string, to: string, tone: InsightTone = 'best', san = to): InsightShape => ({ kind: 'arrow', from, to, tone, san });
const ring = (square: string): InsightShape => ({ kind: 'ring', square, tone: 'idea' });
const panel = (on: Panel['on'], said: string, ...shapes: InsightShape[]): Panel => ({ on, phrases: said ? [said] : [], shapes });
const scenes = (...panels: Panel[]) => stage(panels).map(({ on, phrases, shapes }) => `${on} : ${phrases.join(' ')} [${shapes.length}]`);

describe('the scenes of a move', () => {
    it('are one for each drawing', () => {
        expect(scenes(panel('after', 'Pourquoi.', ring('f4')), panel('after', 'Et aussi.', ring('g5')))).toEqual(['after : Pourquoi. [1]', 'after : Et aussi. [1]']);
        expect(scenes(panel('after', 'Pourquoi.', ring('f4')), panel('before', 'Mieux.', arrow('f4', 'g5')))).toEqual(['after : Pourquoi. [1]', 'before : Mieux. [1]']);
    });

    it('keep together what is said of the same board without a drawing of its own', () => {
        expect(scenes(panel('after', 'Pourquoi.', ring('f4')), panel('after', 'Au passage.'))).toEqual(['after : Pourquoi. Au passage. [1]']);
        // On the other board, it is another scene.
        expect(scenes(panel('after', 'Pourquoi.', ring('f4')), panel('before', 'Mieux.'))).toEqual(['after : Pourquoi. [1]', 'before : Mieux. [0]']);
    });

    it('do not draw the same move twice', () => {
        expect(scenes(panel('after', 'Bien vu.', arrow('f4', 'g5')), panel('after', 'Ce coup cloue.', arrow('f4', 'g5'), ring('d8')))).toEqual(['after : Bien vu. Ce coup cloue. [1]']);
        // The same squares, another meaning.
        expect(scenes(panel('after', 'Il menace.', arrow('f4', 'g5', 'threat')), panel('after', 'Joue.', arrow('f4', 'g5')))).toHaveLength(2);
    });

    it('take in the words that have no board: with what was just said, or with what comes next', () => {
        expect(scenes(panel('after', 'Pourquoi.', ring('f4')), panel(null, 'À retenir.'))).toEqual(['after : Pourquoi. À retenir. [1]']);
        expect(scenes(panel(null, 'Rien de grave.'), panel('before', 'Un peu mieux.', arrow('f4', 'g5')))).toEqual(['before : Rien de grave. Un peu mieux. [1]']);
        expect(scenes(panel(null, 'Rien à dire.'))).toEqual(['after : Rien à dire. [0]']);
        expect(scenes(panel('after', ''))).toEqual([]);
    });
});

describe('the colour of a move in its sentence', () => {
    const colours = (phrase: string, ...shapes: InsightShape[]) => tinted({ on: 'after', phrases: [phrase], shapes }).phrases[0];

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
