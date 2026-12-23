import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { LichessBoard } from '../chess/infrastructure/LichessBoard.ts';
import { goBack } from '../chess/ui/goBack.ts';
import { feedback } from '../chess/ui/page.ts';
import { RETURN } from '../chess/ui/news.ts';

/** The search under way, and the games already there when it began: the one found is not among them. */
interface Search {
    board: LichessBoard;
    known: Set<string>;
}

/**
 * Looking for an opponent on Lichess (templates/online/search.html.twig): the search starts with the page and lasts
 * as long as it stays open, then the game page.
 */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['status', 'hint', 'retry', 'cancel'];
    static values = {
        minutes: Number,
        increment: Number,
        rated: Boolean,
        gameUrl: String, // with "__ID__" for the game id
        backUrl: String,
    };

    declare readonly statusTarget: HTMLElement;
    declare readonly hintTarget: HTMLElement;
    declare readonly retryTarget: HTMLElement;
    declare readonly cancelTarget: HTMLElement;
    declare readonly minutesValue: number;
    declare readonly incrementValue: number;
    declare readonly ratedValue: boolean;
    declare readonly gameUrlValue: string;
    declare readonly backUrlValue: string;

    private controller: AbortController | null = null;
    private search: Search | null = null;
    private waitingWords = '';

    connect(): void {
        this.waitingWords = this.statusTarget.textContent ?? '';
        document.addEventListener(RETURN, this.lookAgain);
        void this.start();
    }

    disconnect(): void {
        document.removeEventListener(RETURN, this.lookAgain);
        this.stop();
    }

    retry(): void {
        this.statusTarget.textContent = this.waitingWords;
        this.hintTarget.hidden = false;
        this.retryTarget.hidden = true;
        this.cancelTarget.textContent = 'Annuler';
        void this.start();
    }

    cancel(): void {
        this.stop();
        if (!goBack(new URL(this.backUrlValue, window.location.href).href)) visit(this.backUrlValue, { action: 'replace' });
    }

    private async start(): Promise<void> {
        const token = document.querySelector<HTMLMetaElement>('meta[name="lichess-token"]')?.content;
        if (!token) {
            this.fail('Relie ton compte Lichess pour chercher un adversaire.');
            return;
        }
        this.stop();
        const controller = new AbortController();
        this.controller = controller;
        const board = new LichessBoard(token);
        const known = await board.ongoingGames();
        if (controller.signal.aborted) return; // given up meanwhile
        if (!known) {
            this.fail('Lichess ne répond pas : vérifie ta connexion.');
            return;
        }
        this.search = { board, known };
        await this.look();
    }

    /** Lichess drops the search with the connection, which the phone cuts in the background: taken up again. */
    private readonly lookAgain = (): void => {
        if (this.search) void this.look();
    };

    private async look(): Promise<void> {
        if (!this.search) return;
        this.controller?.abort();
        const controller = new AbortController();
        this.controller = controller;
        const { board, known } = this.search;
        try {
            const gameId = await board.seek(this.minutesValue, this.incrementValue, this.ratedValue, controller.signal, known);
            if (controller.signal.aborted) return;
            this.stop();
            feedback().play('notify');
            // The game in place of the wait: going back from it leads to where one came from.
            visit(this.gameUrlValue.replace('__ID__', gameId), { action: 'replace' });
        } catch (error) {
            // Away, the connection is cut: the search is taken up on the way back.
            if (controller.signal.aborted || document.visibilityState === 'hidden') return;
            this.fail(error instanceof Error ? error.message : 'La recherche a échoué.');
        }
    }

    private stop(): void {
        this.search = null;
        this.controller?.abort();
        this.controller = null;
    }

    private fail(message: string): void {
        this.stop();
        this.statusTarget.textContent = message;
        this.hintTarget.hidden = true;
        this.retryTarget.hidden = false;
        this.cancelTarget.textContent = 'Retour';
    }
}
