/**
 * The board in the middle of the screen, on every screen where one plays (game.css, « .board-area »).
 *
 * The parts above the board (header, Michel, bars) and below it (moves, actions) are not of the same
 * height: centred in its own area, the board would sit low. Each board area is told how far the middle of
 * the screen is from its top (--to-center); the stylesheet places the board so that its middle falls there,
 * as long as the room below it allows. Only fixed-height parts lie above a board area: the value is read
 * once per layout (a page, a resize), and the board never moves while one plays.
 */
const observed = new WeakSet<Element>();
let observer: ResizeObserver | null = null;

function measure(): void {
    for (const area of document.querySelectorAll<HTMLElement>('.board-area')) {
        const box = area.getBoundingClientRect();
        if (!box.height) continue;
        const screen = (area.closest('.screen') ?? document.documentElement).getBoundingClientRect();
        const middle = screen.top + screen.height / 2;
        area.style.setProperty('--to-center', `${Math.round(middle - box.top)}px`);
    }
}

function watch(): void {
    observer ??= new ResizeObserver(measure);
    for (const area of document.querySelectorAll('.board-area')) {
        if (observed.has(area)) continue;
        observed.add(area);
        observer.observe(area);
    }
    measure();
}

export function centreBoards(): void {
    watch();
    document.addEventListener('turbo:render', watch);
    document.addEventListener('turbo:load', watch);
    window.addEventListener('resize', measure);
}
