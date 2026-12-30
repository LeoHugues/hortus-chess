import { describe, expect, it } from 'vitest';
import { breaths, sentences } from '../../assets/chess/ui/Coach.ts';

describe('Michel’s lines in sentences (paged bubbles)', () => {
    it('cuts between sentences, the closing tags kept with theirs', () => {
        expect(sentences('<strong>Échec et mat.</strong> Une partie conclue en beauté ! 95,1 % de précision.')).toEqual([
            '<strong>Échec et mat.</strong>', 'Une partie conclue en beauté !', '95,1 % de précision.',
        ]);
    });

    it('never cuts a move number nor inside a tag', () => {
        expect(sentences('Pour finir : <strong>4.Dxf7#</strong> ! Bravo.')).toEqual(['Pour finir : <strong>4.Dxf7#</strong> !', 'Bravo.']);
        expect(sentences('<span class="tone-best">Un coup. Puis un autre</span> et la fin.')).toEqual(['<span class="tone-best">Un coup. Puis un autre</span> et la fin.']);
    });

    it('keeps a line without an end as it is', () => {
        expect(sentences('Regarde la partie jusqu’à <strong>Cf6</strong>…')).toEqual(['Regarde la partie jusqu’à <strong>Cf6</strong>…']);
        expect(sentences('')).toEqual([]);
    });

    it('breathes after a colon or a comma, never inside a tag', () => {
        expect(breaths('S’il reprend (<strong>Cxe5</strong>), tu reprends aussi : tu gagnes un fou.')).toEqual(['S’il reprend (<strong>Cxe5</strong>),', 'tu reprends aussi :', 'tu gagnes un fou.']);
        expect(breaths('Il attaque <b class="tone-idea">ta dame, ta tour</b> et ton fou.')).toEqual(['Il attaque <b class="tone-idea">ta dame, ta tour</b> et ton fou.']);
        expect(breaths('Une phrase courte.')).toEqual(['Une phrase courte.']);
    });
});
