import { describe, expect, it } from 'vitest';
import { markTerms } from '../../assets/chess/domain/coach/Terms.ts';

describe('markTerms', () => {
    it('sets apart the words of the game, whole words only', () => {
        expect(markTerms('Une fourchette ! Tu gagnes du matériel.')).toBe('Une <b class="term">fourchette</b> ! Tu gagnes du matériel.');
        expect(markTerms('Échec et mat, après l’échec du fou.')).toBe('<b class="term">Échec et mat</b>, après l’<b class="term">échec</b> du fou.');
        expect(markTerms('Un mat en 3 par déviation.')).toBe('Un <b class="term">mat en 3</b> par <b class="term">déviation</b>.');
        expect(markTerms('Le cavalier est cloué.')).toBe('Le cavalier est <b class="term">cloué</b>.');
    });

    it('leaves alone what is already inside a tag: a move, a tone, a link', () => {
        expect(markTerms('Il prend (<strong class="tone-threat">dxe5</strong>).')).toBe('Il prend (<strong class="move tone-threat">dxe5</strong>).');
        const html = 'Après <strong>Txf7+</strong>, <b class="tone-threat">la fourchette</b> : <a href="/x">mat</a>, puis mat.';
        expect(markTerms(html)).toBe('Après <strong class="move">Txf7+</strong>, <b class="tone-threat">la fourchette</b> : <a href="/x">mat</a>, puis <b class="term">mat</b>.');
        expect(markTerms('Rien<br>de spécial')).toBe('Rien<br>de spécial');
    });

    it('gives a tile to the moves in bold only, not to a title nor a number', () => {
        for (const move of ['Cf3', '4.Dxf7#', '3… Cf6', '12...Txe8+', 'O-O', 'O-O-O', 'exd8=D+', 'e4!?', 'Nf3']) {
            expect(markTerms(`<strong>${move}</strong>`)).toBe(`<strong class="move">${move}</strong>`);
        }
        expect(markTerms('<strong>Échec et mat.</strong> Bravo')).toBe('<strong>Échec et mat.</strong> Bravo');
        expect(markTerms('<strong>5</strong> d’affilée')).toBe('<strong>5</strong> d’affilée');
    });
});
