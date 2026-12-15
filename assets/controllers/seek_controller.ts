import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { LichessBoard } from '../chess/infrastructure/LichessBoard.ts';
import { feedback } from '../chess/ui/page.ts';
import { RETURN } from '../chess/ui/news.ts';

/** What is looked for, and the games under way when the search began: the one found is not among them. */
interface Search {
    board: LichessBoard;
    minutes: number;
    increment: number;
    rated: boolean;
    known: Set<string>;
}

/** Looking for an opponent on Lichess: one tap on a cadence, a wait, then the game page. */
export default class extends Controller<HTMLElement> {
    static targets = ['choices', 'waiting', 'waitingLabel', 'error', 'rated', 'correspondence'];
    static values = { gameUrl: String };

    declare readonly choicesTarget: HTMLElement;
    declare readonly waitingTarget: HTMLElement;
    declare readonly waitingLabelTarget: HTMLElement;
    declare readonly errorTarget: HTMLElement;
    declare readonly ratedTarget: HTMLInputElement;
    declare readonly hasCorrespondenceTarget: boolean;
    declare readonly correspondenceTarget: HTMLElement;
    declare readonly gameUrlValue: string; // with "__ID__" for the game id

    private controller: AbortController | null = null;
    private search: Search | null = null;

    connect(): void {
        document.addEventListener(RETURN, this.lookAgain);
    }

    async seek(event: Event): Promise<void> {
        const button = event.currentTarget as HTMLElement;
        const [minutes, increment] = (button.dataset.timeControl ?? '10+0').split('+').map(Number);
        const token = document.querySelector<HTMLMetaElement>('meta[name="lichess-token"]')?.content;
        if (!token) return;
        this.errorTarget.hidden = true;
        this.choicesTarget.hidden = true;
        if (this.hasCorrespondenceTarget) this.correspondenceTarget.hidden = true;
        this.waitingTarget.hidden = false;
        this.waitingLabelTarget.textContent = `${button.dataset.label ?? ''} · ${this.ratedTarget.checked ? 'classée' : 'amicale'}`;
        const controller = new AbortController();
        this.controller = controller;
        const board = new LichessBoard(token);
        const known = await board.ongoingGames();
        if (controller.signal.aborted) return; // cancelled meanwhile
        if (!known) {
            this.fail('Lichess ne répond pas : vérifie ta connexion.');
            return;
        }
        this.search = { board, minutes: minutes!, increment: increment!, rated: this.ratedTarget.checked, known };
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
        const { board, minutes, increment, rated, known } = this.search;
        try {
            const gameId = await board.seek(minutes, increment, rated, controller.signal, known);
            if (controller.signal.aborted) return;
            this.search = null;
            controller.abort();
            feedback().play('notify');
            // The game in place of the wait: going back from it leads to where one came from.
            visit(this.gameUrlValue.replace('__ID__', gameId), { action: 'replace' });
        } catch (error) {
            // Away, the connection is cut: the search is taken up on the way back.
            if (controller.signal.aborted || document.visibilityState === 'hidden') return;
            this.fail(error instanceof Error ? error.message : 'La recherche a échoué.');
        }
    }

    private fail(message: string): void {
        this.errorTarget.textContent = message;
        this.errorTarget.hidden = false;
        this.cancel();
    }

    cancel(): void {
        this.search = null;
        this.controller?.abort();
        this.controller = null;
        this.choicesTarget.hidden = false;
        if (this.hasCorrespondenceTarget) this.correspondenceTarget.hidden = false;
        this.waitingTarget.hidden = true;
    }

    disconnect(): void {
        document.removeEventListener(RETURN, this.lookAgain);
        this.search = null;
        this.controller?.abort();
    }
}
