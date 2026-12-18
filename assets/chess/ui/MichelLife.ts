/**
 * Michel blinks now and then, wherever he is drawn (templates/_ui/michel.html.twig).
 *
 * A blink is one short animation, started here every few seconds, and nothing runs between two: the parts of his
 * drawing are SVG shapes, whose animations the browser cannot hand to the graphics card. Looped (a breath, a blink
 * in a 6 s cycle), they made it draw him again at every frame, on every page with a board, while nothing moved.
 */
const EVERY_MS = 5200;
const SPREAD_MS = 2400;
/** The moods whose eyes are already closed, or busy. */
const NO_BLINK = new Set(['happy', 'cheer', 'oops']);

let timer = 0;

export function michelLife(): void {
    const next = () => {
        timer = window.setTimeout(() => {
            if (!document.hidden) blink();
            next();
        }, EVERY_MS + Math.random() * SPREAD_MS);
    };
    window.clearTimeout(timer);
    next();
}

function blink(): void {
    for (const michel of document.querySelectorAll<SVGElement>('svg.michel')) {
        if (NO_BLINK.has(michel.dataset.mood ?? '') || michel.classList.contains('is-blinking')) continue;
        michel.classList.add('is-blinking');
        window.setTimeout(() => michel.classList.remove('is-blinking'), 260);
    }
}
