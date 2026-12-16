/**
 * The arrows through the moves (templates/_ui/game.html.twig, « steps »): each enabled while there is a move that
 * way, and the thread under them filled up to where the board is in the game.
 */
export function showSteps(back: HTMLButtonElement, forward: HTMLButtonElement, at: number, total: number): void {
    back.disabled = at <= 0;
    forward.disabled = at >= total;
    back.closest<HTMLElement>('.bar-steps')?.style.setProperty('--at', String(total > 0 ? Math.min(1, Math.max(0, at / total)) : 1));
}
