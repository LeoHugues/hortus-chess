/**
 * The puzzle rush: puzzles one after the other, harder and harder, against the clock.
 * Three mistakes and it is over.
 */
export const STRIKES = 3;

export interface RushResult {
    id: string;
    solved: boolean;
}

export class RushSession {
    private readonly results: RushResult[] = [];
    private readonly endsAt: number;

    constructor(
        durationMs: number,
        private readonly now: () => number = () => Date.now(),
    ) {
        this.endsAt = this.now() + durationMs;
    }

    record(id: string, solved: boolean): void {
        if (!this.isOver()) {
            this.results.push({ id, solved });
        }
    }

    get score(): number {
        return this.results.filter((r) => r.solved).length;
    }

    get strikes(): number {
        return this.results.filter((r) => !r.solved).length;
    }

    timeLeft(): number {
        return Math.max(0, this.endsAt - this.now());
    }

    isOver(): boolean {
        return this.strikes >= STRIKES || this.timeLeft() <= 0;
    }

    all(): RushResult[] {
        return [...this.results];
    }
}
