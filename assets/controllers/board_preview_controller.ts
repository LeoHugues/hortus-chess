import { Controller } from '@hotwired/stimulus';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { Key } from 'chessground/types';
import { Chess } from 'chess.js';

/** A small board that only shows a position (the games on the home page, the mistakes, the history). */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static values = { fen: String, orientation: { type: String, default: 'white' }, lastMove: String, moves: Array };

    declare readonly fenValue: string;
    declare readonly orientationValue: 'white' | 'black';
    declare readonly lastMoveValue: string;
    /** Instead of a FEN: moves in SAN from the start (an opening line). */
    declare readonly movesValue: string[];
    private ground: Api | null = null;

    /**
     * The page is morphed (chess/ui/freshness.ts): the server's element is empty, the board drawn here must stay.
     * Only what it shows is taken from the new one.
     */
    private readonly onMorph = (event: Event): void => {
        const { newElement } = (event as CustomEvent<{ newElement?: Element }>).detail;
        if (event.target !== this.element || !newElement) return;
        event.preventDefault();
        for (const { name } of [...this.element.attributes]) {
            if (name.startsWith('data-board-preview-') && !newElement.hasAttribute(name)) this.element.removeAttribute(name);
        }
        for (const { name, value } of newElement.attributes) {
            if (name.startsWith('data-board-preview-') && this.element.getAttribute(name) !== value) this.element.setAttribute(name, value);
        }
        this.ground?.set(this.shown());
    };

    connect(): void {
        this.ground = Chessground(this.element, {
            ...this.shown(),
            viewOnly: true,
            coordinates: false,
            animation: { enabled: false },
            drawable: { enabled: false, visible: false },
        });
        this.element.addEventListener('turbo:before-morph-element', this.onMorph);
    }

    /** The position, seen from the player's side, its last move marked. */
    private shown(): Config {
        let fen = this.fenValue;
        let last = this.lastMoveValue;
        if (this.movesValue.length) {
            const chess = new Chess();
            for (const san of this.movesValue) last = chess.move(san).lan;
            fen = chess.fen();
        }
        return {
            fen,
            orientation: this.orientationValue,
            lastMove: last ? [last.slice(0, 2) as Key, last.slice(2, 4) as Key] : undefined,
        };
    }

    disconnect(): void {
        this.element.removeEventListener('turbo:before-morph-element', this.onMorph);
        this.ground?.destroy();
        this.ground = null;
    }
}
