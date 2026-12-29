import { describe, expect, it } from 'vitest';
import { markTerms, spaced, typeset } from '../../assets/chess/domain/coach/Terms.ts';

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

describe('typeset', () => {
    const laidOut = (text: string) => typeset(markTerms(text));

    it('keeps a move on the line of the signs that touch it', () => {
        expect(laidOut('Il reprend (<strong>dxc4</strong>).')).toBe('Il reprend <span class="coach-keep">(<strong class="move">dxc4</strong>).</span>');
        expect(laidOut('Tout part de <strong>Fc3+</strong>, et c’est fini.')).toBe('Tout part de <span class="coach-keep"><strong class="move">Fc3+</strong>,</span> et c’est fini.');
        expect(laidOut('Voilà pourquoi : <strong class="tone-best">Fxf6</strong> !')).toBe('Voilà pourquoi\u00a0: <span class="coach-keep"><strong class="move tone-best">Fxf6</strong>\u00a0!</span>');
        expect(laidOut('Joue <strong>Cf3</strong> d’abord')).toBe('Joue <strong class="move">Cf3</strong> d’abord');
    });

    it('keeps a French sign on the line of its word', () => {
        expect(laidOut('Bien vu ! Il dit « non » ; et toi ?')).toBe('Bien vu\u00a0! Il dit «\u00a0non\u00a0»\u00a0; et toi\u00a0?');
        // The titles, that are no HTML.
        expect(spaced('Que menace-t-il ?')).toBe('Que menace-t-il\u00a0?');
    });

    it('does not cut a word at its hyphen, nor touch the inside of a tag', () => {
        expect(laidOut('Touche-la, puis demande-toi pourquoi.')).toBe('<span class="coach-keep">Touche-la</span>, puis <span class="coach-keep">demande-toi</span> pourquoi.');
        expect(laidOut('<b class="tone-idea">ta dame</b> et <strong>O-O</strong>')).toBe('<b class="tone-idea">ta dame</b> et <strong class="move">O-O</strong>');
    });
});
