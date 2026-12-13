import { frenchSan } from './MoveList.ts';

/**
 * The analysis's score sheet: a row per move number (« 17. f4  Rd8 »), the move shown marked, each move
 * a button. A variation is written under the move it replaces, indented, its moves in a run of text
 * (« 17… Fxd4 18. fxg5 … »), with a button to go back to the game.
 */
export interface TableMove {
    san: string;
    /** A class of the review ("blunder"…), shown by its sign after the move. */
    badge?: string | null;
}

export interface MoveTableOptions {
    /** The game's own moves. */
    game: TableMove[];
    /** A variation: its moves replace the game's from the ply `from` (its first move is ply from + 1). */
    variation: { from: number; moves: TableMove[] } | null;
    /** The ply shown, on the game or on the variation when there is one past its start. */
    current: number;
    blackFirst: boolean;
    onGame: (ply: number) => void;
    onVariation: (ply: number) => void;
    onLeave: () => void;
}

export function renderMoveTable(container: HTMLElement, options: MoveTableOptions): void {
    const { game, variation, current, blackFirst } = options;
    const offset = blackFirst ? 1 : 0;
    const inVariation = variation !== null && current > variation.from;
    const rows: HTMLElement[] = [];
    let currentButton: HTMLElement | null = null;

    const moveButton = (move: TableMove, ply: number, isCurrent: boolean, onClick: () => void): HTMLButtonElement => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'mt-move';
        button.textContent = frenchSan(move.san);
        if (move.badge) button.dataset.class = move.badge;
        button.dataset.ply = String(ply);
        if (isCurrent) {
            button.classList.add('is-current');
            button.setAttribute('aria-current', 'true');
            currentButton = button;
        }
        button.addEventListener('click', onClick);
        return button;
    };

    const total = Math.ceil((game.length + offset) / 2);
    for (let row = 0; row < total; row++) {
        const line = document.createElement('div');
        line.className = 'mt-row';
        const number = document.createElement('span');
        number.className = 'mt-num';
        number.textContent = `${row + 1}.`;
        line.append(number);
        for (let side = 0; side < 2; side++) {
            const index = row * 2 + side - offset;
            const move = game[index];
            if (!move || index < 0) {
                const empty = document.createElement('span');
                empty.className = 'mt-empty';
                empty.textContent = index < 0 ? '…' : '';
                line.append(empty);
                continue;
            }
            const ply = index + 1;
            line.append(moveButton(move, ply, !inVariation && ply === current, () => options.onGame(ply)));
        }
        rows.push(line);
        // The variation, under the row of the move it replaces.
        if (variation && Math.floor((variation.from + offset) / 2) === row) rows.push(variationBlock());
    }
    if (variation && Math.floor((variation.from + offset) / 2) >= total) rows.push(variationBlock());

    function variationBlock(): HTMLElement {
        const block = document.createElement('div');
        block.className = 'mt-variation';
        const leave = document.createElement('button');
        leave.type = 'button';
        leave.className = 'mt-leave';
        leave.setAttribute('aria-label', 'Revenir à la partie');
        leave.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
        leave.addEventListener('click', options.onLeave);
        block.append(leave);
        variation!.moves.forEach((move, i) => {
            const ply = variation!.from + i + 1;
            const white = (ply - 1 + offset) % 2 === 0;
            if (white || i === 0) {
                const number = document.createElement('span');
                number.className = 'mt-vnum';
                number.textContent = `${Math.floor((ply - 1 + offset) / 2) + 1}${white ? '.' : '…'}`;
                block.append(number);
            }
            block.append(moveButton(move, ply, inVariation && ply === current, () => options.onVariation(ply)));
        });
        return block;
    }

    container.replaceChildren(...rows);
    scrollToCurrent(container, currentButton);
}

/** Keeps the move shown in sight, inside the sheet only (the page itself never scrolls). */
function scrollToCurrent(container: HTMLElement, button: HTMLElement | null): void {
    if (!button) {
        if (!container.querySelector('.mt-move')) container.scrollTop = 0;
        return;
    }
    const row = (button.closest('.mt-row, .mt-variation') as HTMLElement | null) ?? button;
    const top = row.offsetTop; // the sheet is the rows' offset parent (position: relative)
    const bottom = top + row.offsetHeight;
    if (top < container.scrollTop + 4) container.scrollTo({ top: Math.max(0, top - row.offsetHeight), behavior: 'smooth' });
    else if (bottom > container.scrollTop + container.clientHeight - 4) container.scrollTo({ top: bottom - container.clientHeight + row.offsetHeight, behavior: 'smooth' });
}
