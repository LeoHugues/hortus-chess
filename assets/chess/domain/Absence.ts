/**
 * The opponent left the game: Lichess says now and then how long before the victory can be claimed. The seconds
 * in between are counted here, set right again at each word from Lichess; back in the game, it all starts over.
 */
export class Absence {
    private claimableAt: number | null = null;

    constructor(private readonly now: () => number = () => Date.now()) {}

    /** What Lichess says: gone (the victory to claim in so many seconds), or back. */
    heard(gone: boolean, seconds: number | null): void {
        if (!gone) this.claimableAt = null;
        else if (seconds !== null) this.claimableAt = this.now() + seconds * 1000;
    }

    /** The opponent moved, or the game is over. */
    end(): void {
        this.claimableAt = null;
    }

    /** The whole seconds before the claim, 0 once it can be made; null: the opponent is there. */
    secondsLeft(): number | null {
        return this.claimableAt === null ? null : Math.max(0, Math.ceil((this.claimableAt - this.now()) / 1000));
    }
}

/** "0:42", "2:05". */
export function formatCountdown(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
