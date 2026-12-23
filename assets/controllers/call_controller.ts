import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { goBack } from '../chess/ui/goBack.ts';
import { getJson, postJson } from '../chess/ui/http.ts';
import { RETURN } from '../chess/ui/news.ts';
import { feedback } from '../chess/ui/page.ts';

/** What became of the call, as the server says it (App\Enum\CallState). */
interface CallState {
    state: 'open' | 'starting' | 'playing' | 'over';
    seconds: number;
    taker: string | null;
    gameUrl: string | null; // for the two who play it
}

const ASK_EVERY = 2_500;

/**
 * A call to one's friends (templates/online/call.html.twig), on the screen of the one who called and on those of
 * their friends: the time left, what becomes of it, then the game for the two who play it. The one who called
 * gives it up by leaving the page.
 */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['part', 'left', 'taker'];
    static values = {
        state: String,
        mine: Boolean,
        seconds: Number, // left when the page was made
        stateUrl: String,
        withdrawUrl: String,
        backUrl: String,
    };

    declare readonly partTargets: HTMLElement[];
    declare readonly leftTarget: HTMLElement;
    declare readonly takerTargets: HTMLElement[];
    declare readonly stateValue: CallState['state'];
    declare readonly mineValue: boolean;
    declare readonly secondsValue: number;
    declare readonly stateUrlValue: string;
    declare readonly withdrawUrlValue: string;
    declare readonly backUrlValue: string;

    private state: CallState['state'] = 'open';
    private endsAt = 0;
    private ticker = 0;
    private asker = 0;
    private asking = false;

    connect(): void {
        this.state = this.stateValue;
        this.endsAt = performance.now() + this.secondsValue * 1000;
        if (!this.waits()) return;
        this.ticker = window.setInterval(this.tick, 1000);
        this.asker = window.setInterval(this.ask, ASK_EVERY);
        document.addEventListener(RETURN, this.ask);
    }

    disconnect(): void {
        this.rest();
        if (this.mineValue && this.state === 'open') void this.withdraw();
    }

    async cancel(): Promise<void> {
        this.rest();
        this.state = 'over';
        await this.withdraw();
        if (!goBack(new URL(this.backUrlValue, window.location.href).href)) visit(this.backUrlValue, { action: 'replace' });
    }

    private readonly tick = (): void => {
        const left = Math.max(0, Math.ceil((this.endsAt - performance.now()) / 1000));
        this.leftTarget.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
        if (left === 0) this.ask();
    };

    private readonly ask = (): void => {
        if (this.asking) return;
        this.asking = true;
        // Without an answer (no connection), the next time.
        getJson<CallState>(this.stateUrlValue)
            .then((answer) => this.take(answer))
            .catch(() => undefined)
            .finally(() => (this.asking = false));
    };

    private take(answer: CallState): void {
        if (!this.waits() || !this.ticker) return; // left, or given up meanwhile
        this.state = answer.state;
        if (answer.gameUrl) {
            this.rest();
            feedback().play('notify');
            visit(answer.gameUrl, { action: 'replace' });
            return;
        }
        this.endsAt = performance.now() + answer.seconds * 1000;
        this.takerTargets.forEach((place) => (place.textContent = answer.taker ?? 'un ami'));
        const part = !this.mineValue && (answer.state === 'starting' || answer.state === 'playing') ? 'taken' : answer.state;
        this.partTargets.forEach((element) => (element.hidden = element.dataset.state !== part));
        if (!this.waits()) this.rest();
    }

    /** Taken by another friend, it may come back: Lichess sometimes refuses the game. */
    private waits(): boolean {
        return this.state === 'open' || this.state === 'starting';
    }

    private rest(): void {
        window.clearInterval(this.ticker);
        window.clearInterval(this.asker);
        this.ticker = 0;
        document.removeEventListener(RETURN, this.ask);
    }

    private withdraw(): Promise<unknown> {
        return postJson(this.withdrawUrlValue, {}).catch(() => undefined); // it ends by itself
    }
}
