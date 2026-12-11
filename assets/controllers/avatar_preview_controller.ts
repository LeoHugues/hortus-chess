import { Controller } from '@hotwired/stimulus';

const ROLES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };

/** The avatar shown while choosing it: the colour and the piece follow the radios. */
export default class extends Controller<HTMLElement> {
    static targets = ['avatar', 'piece'];

    declare readonly avatarTarget: HTMLElement;
    declare readonly pieceTarget: HTMLElement;

    color(event: Event): void {
        this.avatarTarget.style.background = (event.currentTarget as HTMLInputElement).value;
    }

    piece(event: Event): void {
        const role = ROLES[(event.currentTarget as HTMLInputElement).value] ?? 'knight';
        this.pieceTarget.className = `piece-img black ${role}`;
    }
}
