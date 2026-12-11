import { Controller } from '@hotwired/stimulus';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import { Chess } from 'chess.js';

/** A small board that only shows a position (the games on the home page, the mistakes, the history). */
export default class extends Controller<HTMLElement> {
    static values = { fen: String, orientation: { type: String, default: 'white' }, lastMove: String, moves: Array };

    declare readonly fenValue: string;
    declare readonly orientationValue: 'white' | 'black';
    declare readonly lastMoveValue: string;
    /** Instead of a FEN: moves in SAN from the start (an opening line). */
    declare readonly movesValue: string[];
    private ground: Api | null = null;

    connect(): void {
        let fen = this.fenValue;
        let last = this.lastMoveValue;
        if (this.movesValue.length) {
            const chess = new Chess();
            for (const san of this.movesValue) last = chess.move(san).lan;
            fen = chess.fen();
        }
        this.ground = Chessground(this.element, {
            fen,
            orientation: this.orientationValue,
            viewOnly: true,
            coordinates: false,
            animation: { enabled: false },
            drawable: { enabled: false, visible: false },
            ...(last ? { lastMove: [last.slice(0, 2) as Key, last.slice(2, 4) as Key] } : {}),
        });
    }

    disconnect(): void {
        this.ground?.destroy();
        this.ground = null;
    }
}
