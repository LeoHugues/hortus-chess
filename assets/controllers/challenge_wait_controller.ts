import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { LichessBoard } from '../chess/infrastructure/LichessBoard.ts';
import { goBack } from '../chess/ui/goBack.ts';
import { feedback } from '../chess/ui/page.ts';
import { postJson } from '../chess/ui/http.ts';
import { RETURN } from '../chess/ui/news.ts';

/** The answer may come while the app is in the background, its stream cut: Lichess is asked now and then. */
const ASK_EVERY = 10_000;

/**
 * A challenge with a clock: sent to Lichess from here and kept alive while the page stays open (a challenge
 * sent otherwise expires after 20 seconds), then the game, once accepted. Leaving the page withdraws it.
 * Back from another app, Lichess is asked what became of it: the stream may have died without a word.
 */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['status', 'hint', 'link', 'cancel'];
    static values = {
        username: String, // on Lichess
        name: String, // as the player knows them here
        limit: Number,
        increment: Number,
        color: String,
        rated: Boolean,
        gameUrl: String, // with "__ID__" for the game id
        sentUrl: String, // with "__ID__" for the challenge id
        backUrl: String,
    };

    declare readonly statusTarget: HTMLElement;
    declare readonly hintTarget: HTMLElement;
    declare readonly linkTarget: HTMLElement;
    declare readonly cancelTarget: HTMLElement;
    declare readonly usernameValue: string;
    declare readonly nameValue: string;
    declare readonly limitValue: number;
    declare readonly incrementValue: number;
    declare readonly colorValue: string;
    declare readonly ratedValue: boolean;
    declare readonly gameUrlValue: string;
    declare readonly sentUrlValue: string;
    declare readonly backUrlValue: string;

    private controller: AbortController | null = null;
    private board: LichessBoard | null = null;
    private challengeId: string | null = null;
    /** Accepted, refused, cancelled or failed: nothing more to wait for. */
    private over = false;
    private ticker = 0;

    async connect(): Promise<void> {
        const token = document.querySelector<HTMLMetaElement>('meta[name="lichess-token"]')?.content;
        if (!token) {
            this.fail('Relie ton compte Lichess pour défier un joueur.');
            return;
        }
        this.board = new LichessBoard(token);
        this.controller = new AbortController();
        const signal = this.controller.signal;
        document.addEventListener(RETURN, this.onReturn);
        this.ticker = window.setInterval(this.onReturn, ASK_EVERY);
        try {
            const done = await this.board.challenge(
                this.usernameValue,
                { limit: this.limitValue, increment: this.incrementValue, color: this.colorValue, rated: this.ratedValue },
                signal,
                (id) => this.created(id),
            );
            if (signal.aborted || this.over) return;
            if (done === 'accepted') {
                this.play();
            } else if (done === 'declined') {
                this.fail(`${this.nameValue} a refusé le défi.`);
            } else if (done === 'canceled') {
                this.fail('Le défi a été annulé.');
            } else {
                await this.ask(true);
            }
        } catch (error) {
            if (signal.aborted || this.over) return;
            // Sent, then the connection was cut: the challenge may be accepted all the same.
            if (this.challengeId) await this.ask(true);
            else this.fail(error instanceof Error ? error.message : 'Le défi a échoué.');
        }
    }

    disconnect(): void {
        document.removeEventListener(RETURN, this.onReturn);
        window.clearInterval(this.ticker);
        this.over = true;
        // The stream closed, Lichess drops the challenge.
        this.controller?.abort();
    }

    async cancel(): Promise<void> {
        this.over = true;
        this.controller?.abort();
        if (this.challengeId) await this.board?.cancelChallenge(this.challengeId).catch(() => undefined);
        if (!goBack(new URL(this.backUrlValue, window.location.href).href)) visit(this.backUrlValue, { action: 'replace' });
    }

    private readonly onReturn = (): void => {
        if (document.visibilityState === 'visible') void this.ask(false);
    };

    /**
     * What became of the challenge: the game if it started, else whether it still waits. [cut]: its stream is
     * closed, so it no longer holds even if Lichess still lists it for a moment.
     */
    private async ask(cut: boolean): Promise<void> {
        if (this.over || !this.board || !this.challengeId) return;
        // In that order: accepted between the two, the game is there the second time.
        const pending = cut ? false : await this.board.isChallengePending(this.challengeId);
        const ongoing = await this.board.ongoingGames();
        if (this.over) return;
        if (ongoing?.has(this.challengeId)) this.play();
        else if (pending === false && (ongoing || cut)) this.fail('Le défi n’est plus valable : il a été refusé, ou la connexion à Lichess s’est interrompue.');
    }

    private play(): void {
        if (this.over || !this.challengeId) return;
        this.over = true;
        feedback().play('notify');
        visit(this.gameUrlValue.replace('__ID__', this.challengeId), { action: 'replace' });
    }

    private created(id: string): void {
        this.challengeId = id;
        this.statusTarget.textContent = `En attente de ${this.nameValue}…`;
        this.linkTarget.dataset.clipboardTextValue = `https://lichess.org/${id}`;
        this.linkTarget.hidden = false;
        // A player of Hortus is told at once; one who is not sees it on Lichess.
        void postJson(this.sentUrlValue.replace('__ID__', id), {}).catch(() => undefined);
    }

    private fail(message: string): void {
        this.statusTarget.textContent = message;
        this.element.dataset.tone = 'bad';
        this.hintTarget.hidden = true;
        this.linkTarget.hidden = true;
        this.cancelTarget.textContent = 'Retour';
        this.over = true;
    }
}
