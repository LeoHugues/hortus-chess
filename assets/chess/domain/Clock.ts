import type { Color } from './types.ts';

/**
 * A chess clock: each side's time, the increment added after each move, the side running.
 * Time is read from an injected `now()` so that it can be tested (and survive a frozen tab).
 */
export interface ClockState {
    white: number; // milliseconds left
    black: number;
    running: Color | null;
}

export class Clock {
    private remaining: Record<Color, number>;
    private running: Color | null = null;
    private startedAt = 0;

    constructor(
        initialMs: number,
        private readonly incrementMs: number,
        private readonly now: () => number = () => performance.now(),
    ) {
        this.remaining = { white: initialMs, black: initialMs };
    }

    /** Starts (or switches) the clock of the side to move. */
    start(color: Color): void {
        this.settle();
        this.running = color;
        this.startedAt = this.now();
    }

    /** The side that just moved: its time is settled, the increment added, the other side's clock runs. */
    press(mover: Color): void {
        if (this.running !== null && this.running !== mover) {
            return;
        }
        this.settle();
        this.remaining[mover] += this.incrementMs;
        this.start(mover === 'white' ? 'black' : 'white');
    }

    stop(): void {
        this.settle();
        this.running = null;
    }

    /** Sets the times as the server knows them (an online game). */
    sync(white: number, black: number, running: Color | null): void {
        this.remaining = { white, black };
        this.running = running;
        this.startedAt = this.now();
    }

    timeLeft(color: Color): number {
        const elapsed = this.running === color ? this.now() - this.startedAt : 0;
        return Math.max(0, this.remaining[color] - elapsed);
    }

    /** The side whose time ran out, if any. */
    flagged(): Color | null {
        if (this.running !== null && this.timeLeft(this.running) <= 0) {
            return this.running;
        }
        return null;
    }

    state(): ClockState {
        return { white: this.timeLeft('white'), black: this.timeLeft('black'), running: this.running };
    }

    private settle(): void {
        if (this.running !== null) {
            this.remaining[this.running] = this.timeLeft(this.running);
            this.startedAt = this.now();
        }
    }
}

/** "4:59", "0:07.3" under ten seconds, "1:02:00" over an hour. */
export function formatClock(ms: number): string {
    const totalSeconds = Math.max(0, ms) / 1000;
    if (totalSeconds < 10) {
        return `0:0${totalSeconds.toFixed(1)}`;
    }
    const seconds = Math.floor(totalSeconds % 60);
    const minutes = Math.floor(totalSeconds / 60) % 60;
    const hours = Math.floor(totalSeconds / 3600);
    const ss = String(seconds).padStart(2, '0');
    return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${ss}` : `${minutes}:${ss}`;
}
