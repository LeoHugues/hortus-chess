import { formatClock, type Clock } from '../domain/Clock.ts';
import { opposite, type Color } from '../domain/types.ts';

/**
 * The players' strips around the board (game.css, « .player-strip »), the same online and against a bot: whose
 * turn it is, and the time each has left.
 */
export interface StripSide {
    strip: HTMLElement;
    /** Absent in a game without a clock. */
    clock: HTMLElement | null;
}

/** The strip of the player to move is lit; null: the game is over. */
export function renderTurn(top: StripSide, bottom: StripSide, orientation: Color, turn: Color | null): void {
    top.strip.classList.toggle('is-turn', turn === opposite(orientation));
    bottom.strip.classList.toggle('is-turn', turn === orientation);
}

/**
 * The time each side has left. [viewer]'s clock turns red when it gets low, under [low] milliseconds.
 * [runningOnly]: only the side to move has one (correspondence: the other's is the whole delay, no news).
 */
export function renderClocks(top: StripSide, bottom: StripSide, orientation: Color, clock: Clock, viewer: Color, { format = formatClock, low = 20_000, runningOnly = false } = {}): void {
    const state = clock.state();
    for (const [side, color] of [[top, opposite(orientation)], [bottom, orientation]] as const) {
        const element = side.clock;
        if (!element) continue;
        const running = state.running === color;
        const text = runningOnly && !running ? '' : format(state[color]);
        if (element.textContent !== text) element.textContent = text;
        element.hidden = text === '';
        element.classList.toggle('is-running', running);
        element.classList.toggle('is-low', color === viewer && state[color] < low);
    }
}
