import { material } from '../domain/Material.ts';
import type { Color } from '../domain/types.ts';
import { pieceClass } from './pieces.ts';

/**
 * Under each player's name, the pieces they have taken (grouped by kind) and their material lead.
 * The containers are found by their colour (data-captured="white"), wherever the names are.
 */
export function renderCaptured(root: ParentNode, fen: string): void {
    const { captured, balance } = material(fen);
    for (const color of ['white', 'black'] as Color[]) {
        const element = root.querySelector<HTMLElement>(`[data-captured="${color}"]`);
        if (!element) continue;
        const key = captured[color].join('') + balance;
        if (element.dataset.key === key) continue;
        element.dataset.key = key;
        const groups = new Map<string, number>();
        for (const piece of captured[color]) groups.set(piece, (groups.get(piece) ?? 0) + 1);
        element.replaceChildren(...[...groups].map(([piece, n]) => {
            const group = document.createElement('span');
            group.className = 'group';
            for (let i = 0; i < n; i++) {
                const img = document.createElement('i');
                img.className = `piece-img ${pieceClass(piece)}`;
                group.append(img);
            }
            return group;
        }));
        const lead = color === 'white' ? balance : -balance;
        if (lead > 0) {
            const diff = document.createElement('span');
            diff.className = 'diff';
            diff.textContent = `+${lead}`;
            element.append(diff);
        }
    }
}
