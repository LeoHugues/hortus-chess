/**
 * Watches a stream held open: Lichess sends something at least every few seconds (an empty line when there is
 * nothing to say), so a long silence means a dead connection, which the phone never reports.
 */
export class SilenceGuard {
    private timer: ReturnType<typeof setTimeout> | null = null;

    constructor(
        private readonly patience: number,
        private readonly onSilence: () => void,
    ) {}

    /** Something came (or the wait begins): the count starts again. */
    heard(): void {
        this.stop();
        this.timer = setTimeout(this.onSilence, this.patience);
    }

    stop(): void {
        if (this.timer !== null) clearTimeout(this.timer);
        this.timer = null;
    }
}
