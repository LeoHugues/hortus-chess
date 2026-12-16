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
    /** A move of a line tried away from the game (the free board), one planned ahead, or one the puzzle refused. */
    tone?: 'line' | 'planned' | 'wrong' | undefined;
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
        if (moves[i]!.tone) button.dataset.tone = moves[i]!.tone!;
        if (ply === current) {
            button.classList.add('is-current');
            button.setAttribute('aria-current', 'true');
        }
        button.addEventListener('click', () => onSelect(ply));
        container.append(button);
    }
    const shown = container.querySelector<HTMLElement>('.is-current');
    if (shown) keepInSight(container, shown);
}

/**
 * The current move in the middle of the strip (and within the grid's height). Only the list scrolls:
 * scrollIntoView moves every parent too, so the whole screen slid to the left whenever something stuck out of
 * it, such as the big piece being set down (DragFeel).
 */
function keepInSight(list: HTMLElement, move: HTMLElement): void {
    const box = list.getBoundingClientRect();
    const target = move.getBoundingClientRect();
    const below = target.bottom - box.bottom;
    const above = target.top - box.top;
    list.scrollTo({
        left: list.scrollLeft + target.left + target.width / 2 - (box.left + box.width / 2),
        top: list.scrollTop + (above < 0 ? above : Math.max(0, below)),
    });
}
