import type { Color } from '../domain/types.ts';

/**
 * The promotion chooser: four pieces in a column over the promotion square, as on Lichess.
 * Resolves with the piece letter, or undefined if dismissed.
 */
export function choosePromotion(boardElement: HTMLElement, square: string, color: Color, orientation: Color): Promise<string | undefined> {
    return new Promise((resolve) => {
        const file = square.charCodeAt(0) - 97;
        const left = (orientation === 'white' ? file : 7 - file) * 12.5;
        const fromTop = (orientation === 'white') === (color === 'white');
        const overlay = document.createElement('div');
        overlay.className = 'promotion';
        const column = document.createElement('div');
        column.className = 'promotion-column';
        column.style.left = `${left}%`;
        column.style[fromTop ? 'top' : 'bottom'] = '0';
        for (const piece of ['q', 'n', 'r', 'b']) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `promotion-piece ${color} ${{ q: 'queen', n: 'knight', r: 'rook', b: 'bishop' }[piece]}`;
            button.setAttribute('aria-label', { q: 'Dame', n: 'Cavalier', r: 'Tour', b: 'Fou' }[piece]!);
            button.addEventListener('click', (event) => {
                event.stopPropagation();
                overlay.remove();
                resolve(piece);
            });
            column.append(button);
        }
        overlay.append(column);
        overlay.addEventListener('click', () => {
            overlay.remove();
            resolve(undefined);
        });
        (boardElement.closest('.board-wrap') ?? boardElement).append(overlay);
    });
}
