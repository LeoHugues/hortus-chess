import type { Move } from 'chess.js';
import type { Color } from '../domain/types.ts';
import { celebrate, confetti, type Reward } from './Celebration.ts';
import { feedback } from './page.ts';

/**
 * The end of a game, the same against a bot and online (templates/_ui/game_end.html.twig): a few figures under the
 * verdict, the way to the review once the game is saved, and that same way in the game's bar once the sheet is
 * closed. The pages fill it (bot_game_controller, online_game_controller).
 */

/** The verdict heard: confetti for a win, and the sound of the result. */
export function cheerEnd(result: 'win' | 'draw' | 'loss'): void {
    if (result === 'win') confetti();
    feedback().play(result === 'win' ? 'success' : result === 'loss' ? 'error' : 'notify');
}

/**
 * The game kept: the way to its review, the XP among the figures, then the cards (level, badges). Nothing flies
 * over the sheet: the XP is already in it.
 */
export function endSaved(links: HTMLAnchorElement[], figures: HTMLElement, saved: { reviewUrl: string | null; reward: Reward | null }): void {
    reviewReady(links, saved.reviewUrl);
    showXp(figures, saved.reward?.xp ?? 0);
    celebrate(saved.reward, { floatXp: false });
}

/** How long the game was and what was taken, each side: a few figures, read at a glance. */
export function showFigures(list: HTMLElement, moves: Move[], color: Color): void {
    const mine = color === 'white' ? 'w' : 'b';
    const taken = moves.filter((move) => move.captured && move.color === mine).length;
    const lost = moves.filter((move) => move.captured && move.color !== mine).length;
    const checks = moves.filter((move) => move.color === mine && /[+#]$/.test(move.san)).length;
    list.replaceChildren(
        figure(String(Math.ceil(moves.length / 2)), moves.length > 2 ? 'coups' : 'coup'),
        figure(`${taken} – ${lost}`, 'prises'),
        figure(String(checks), checks > 1 ? 'échecs donnés' : 'échec donné'),
    );
    list.hidden = moves.length === 0;
}

/** The XP the game brought, once the server has said: one more figure. */
export function showXp(list: HTMLElement, xp: number): void {
    if (xp <= 0 || list.hidden) return;
    list.querySelector('.is-xp')?.remove();
    const item = figure(`+${xp}`, 'XP');
    item.classList.add('is-xp');
    list.append(item);
}

/**
 * The review: being made ready while the game is saved, then the way to it, in the sheet and in the bar.
 * Null: there will be none here (the game could not be saved; it comes with the next import).
 */
export function reviewReady(links: HTMLAnchorElement[], url: string | null | undefined): void {
    for (const link of links) {
        if (url) {
            link.href = url;
            link.removeAttribute('aria-disabled');
            link.classList.remove('is-pending');
            link.querySelector('span')!.textContent = link.dataset.ready ?? 'Voir le bilan';
            link.hidden = false;
        } else if (url === null) {
            link.hidden = true;
        } else {
            link.removeAttribute('href');
            link.setAttribute('aria-disabled', 'true');
            link.classList.add('is-pending');
            link.querySelector('span')!.textContent = link.dataset.pending ?? 'Bilan en préparation…';
            link.hidden = false;
        }
    }
}

function figure(value: string, label: string): HTMLElement {
    const item = document.createElement('div');
    item.className = 'end-figure';
    const strong = document.createElement('strong');
    strong.className = 'num';
    strong.textContent = value;
    const span = document.createElement('span');
    span.className = 'meta';
    span.textContent = label;
    item.append(strong, span);
    return item;
}
