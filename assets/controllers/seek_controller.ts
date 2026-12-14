import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { LichessBoard } from '../chess/infrastructure/LichessBoard.ts';
import { feedback } from '../chess/ui/page.ts';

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

    async seek(event: Event): Promise<void> {
        const button = event.currentTarget as HTMLElement;
        const [minutes, increment] = (button.dataset.timeControl ?? '10+0').split('+').map(Number);
        const token = document.querySelector<HTMLMetaElement>('meta[name="lichess-token"]')?.content;
        if (!token) return;
        this.controller = new AbortController();
        this.errorTarget.hidden = true;
        this.choicesTarget.hidden = true;
        if (this.hasCorrespondenceTarget) this.correspondenceTarget.hidden = true;
        this.waitingTarget.hidden = false;
        this.waitingLabelTarget.textContent = `${button.dataset.label ?? ''} · ${this.ratedTarget.checked ? 'classée' : 'amicale'}`;
        try {
            const gameId = await new LichessBoard(token).seek(minutes!, increment!, this.ratedTarget.checked, this.controller.signal);
            feedback().play('notify');
            // The game in place of the wait: going back from it leads to where one came from.
            visit(this.gameUrlValue.replace('__ID__', gameId), { action: 'replace' });
        } catch (error) {
            if (this.controller?.signal.aborted) return;
            this.errorTarget.textContent = error instanceof Error ? error.message : 'La recherche a échoué.';
            this.errorTarget.hidden = false;
            this.cancel();
        }
    }

    cancel(): void {
        this.controller?.abort();
        this.controller = null;
        this.choicesTarget.hidden = false;
        if (this.hasCorrespondenceTarget) this.correspondenceTarget.hidden = false;
        this.waitingTarget.hidden = true;
    }

    disconnect(): void {
        this.controller?.abort();
    }
}
