import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { LichessBoard } from '../chess/infrastructure/LichessBoard.ts';
import { feedback } from '../chess/ui/page.ts';

/** A challenge sent: wait for the other side to accept, then go to the game. */
export default class extends Controller<HTMLElement> {
    static targets = ['status'];
    static values = { challengeId: String, gameUrl: String };

    declare readonly statusTarget: HTMLElement;
    declare readonly challengeIdValue: string;
    declare readonly gameUrlValue: string; // with "__ID__" for the game id

    private controller: AbortController | null = null;

    async connect(): Promise<void> {
        const token = document.querySelector<HTMLMetaElement>('meta[name="lichess-token"]')?.content;
        if (!token) return;
        this.controller = new AbortController();
        try {
            const gameId = await new LichessBoard(token).nextGameStart(this.controller.signal, this.challengeIdValue);
            feedback().play('notify');
            visit(this.gameUrlValue.replace('__ID__', gameId), { action: 'replace' });
        } catch (error) {
            if (this.controller?.signal.aborted) return;
            this.statusTarget.textContent = error instanceof Error ? error.message : 'Le défi a échoué.';
            this.element.dataset.tone = 'bad';
        }
    }

    disconnect(): void {
        this.controller?.abort();
    }
}
