/**
 * The score sheet: the moves in pairs ("12. Fxe5 Dd7"), the current one marked, each clickable.
 * Pieces are written with French letters (R, D, T, F, C).
 */
const FRENCH: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };

export function frenchSan(san: string): string {
    return san.replace(/[KQRBN]/g, (letter) => FRENCH[letter] ?? letter);
}

export interface MoveListItem {
    san: string;
    badge?: string | null; // a class of the review ("blunder"…)
}

export function renderMoveList(container: HTMLElement, moves: MoveListItem[], current: number, onSelect: (ply: number) => void, startPly = 0): void {
    container.replaceChildren();
    for (let i = 0; i < moves.length; i++) {
        const ply = startPly + i + 1;
        if (ply % 2 === 1 || i === 0) {
            const number = document.createElement('span');
            number.className = 'move-number';
            number.textContent = `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '…'}`;
            container.append(number);
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'move';
        button.textContent = frenchSan(moves[i]!.san);
        if (moves[i]!.badge) button.dataset.class = moves[i]!.badge!;
        if (ply === current) {
            button.classList.add('is-current');
            button.setAttribute('aria-current', 'true');
        }
        button.addEventListener('click', () => onSelect(ply));
        container.append(button);
    }
    container.querySelector('.is-current')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
