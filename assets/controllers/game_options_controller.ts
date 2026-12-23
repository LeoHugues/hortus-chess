import { Controller } from '@hotwired/stimulus';
import { feedback, playerSettings } from '../chess/ui/page.ts';
import { openSheet } from '../chess/ui/sheets.ts';

/**
 * The « Options » sheet of a game (templates/_ui/game.html.twig): what is seldom needed, one tap on « ⋯ » away.
 * Giving up is asked again in the sheet itself, unless the player turned that off in the settings.
 * On the screen's element, beside the game's own controller, which does what is chosen.
 */
export default class extends Controller<HTMLElement> {
    static targets = ['dialog', 'list', 'confirm', 'resign'];

    declare readonly dialogTarget: HTMLDialogElement;
    declare readonly listTarget: HTMLElement;
    declare readonly confirmTarget: HTMLElement;
    declare readonly resignTarget: HTMLButtonElement;

    open(): void {
        this.back();
        feedback().play('select');
        openSheet(this.dialogTarget);
    }

    close(): void {
        this.dialogTarget.close();
    }

    /** A tap beside the sheet closes it. */
    backdrop(event: MouseEvent): void {
        if (event.target === this.dialogTarget) this.close();
    }

    ask(): void {
        if (!playerSettings().confirmResign) {
            this.resignTarget.click();
            return;
        }
        this.listTarget.hidden = true;
        this.confirmTarget.hidden = false;
    }

    back(): void {
        this.listTarget.hidden = false;
        this.confirmTarget.hidden = true;
    }
}
