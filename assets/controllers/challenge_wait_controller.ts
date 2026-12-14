import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { LichessBoard } from '../chess/infrastructure/LichessBoard.ts';
import { feedback } from '../chess/ui/page.ts';
import { postJson } from '../chess/ui/http.ts';

/**
 * A challenge with a clock: sent to Lichess from here and kept alive while the page stays open (a challenge
 * sent otherwise expires after 20 seconds), then the game, once accepted. Leaving the page withdraws it.
 */
export default class extends Controller<HTMLElement> {
    static targets = ['status', 'hint', 'link', 'cancel'];
    static values = {
        username: String,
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
    private cancelled = false;

    async connect(): Promise<void> {
        const token = document.querySelector<HTMLMetaElement>('meta[name="lichess-token"]')?.content;
        if (!token) {
            this.fail('Relie ton compte Lichess pour défier un joueur.');
            return;
        }
        this.board = new LichessBoard(token);
        this.controller = new AbortController();
        const signal = this.controller.signal;
        try {
            const done = await this.board.challenge(
                this.usernameValue,
                { limit: this.limitValue, increment: this.incrementValue, color: this.colorValue, rated: this.ratedValue },
                signal,
                (id) => this.created(id),
            );
            if (signal.aborted || this.cancelled) return;
            if (done === 'accepted' && this.challengeId) {
                feedback().play('notify');
                visit(this.gameUrlValue.replace('__ID__', this.challengeId), { action: 'replace' });
            } else if (done === 'declined') {
                this.fail(`${this.usernameValue} a refusé le défi.`);
            } else if (done === 'canceled') {
                this.fail('Le défi a été annulé.');
            } else {
                this.fail('Le défi a expiré : la connexion à Lichess s’est interrompue.');
            }
        } catch (error) {
            if (signal.aborted || this.cancelled) return;
            this.fail(error instanceof Error ? error.message : 'Le défi a échoué.');
        }
    }

    disconnect(): void {
        // The stream closed, Lichess drops the challenge.
        this.controller?.abort();
    }

    async cancel(): Promise<void> {
        this.cancelled = true;
        this.controller?.abort();
        if (this.challengeId) await this.board?.cancelChallenge(this.challengeId).catch(() => undefined);
        visit(this.backUrlValue);
    }

    private created(id: string): void {
        this.challengeId = id;
        this.statusTarget.textContent = `En attente de ${this.usernameValue}…`;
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
        this.cancelled = true;
    }
}
