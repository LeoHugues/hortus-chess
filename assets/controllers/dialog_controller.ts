import { Controller } from '@hotwired/stimulus';
import { openSheet } from '../chess/ui/sheets.ts';

/** Opens and closes a <dialog> (the sheets that slide up from the bottom). */
export default class extends Controller<HTMLElement> {
    static targets = ['dialog'];

    declare readonly dialogTarget: HTMLDialogElement;

    open(): void {
        openSheet(this.dialogTarget);
    }

    close(): void {
        this.dialogTarget.close();
    }

    /** Closed without sending them, the choices go back to what the page shows. */
    reset(): void {
        this.dialogTarget.querySelectorAll('form').forEach((form) => form.reset());
    }

    /** A tap on the backdrop closes it. */
    backdrop(event: MouseEvent): void {
        if (event.target === this.dialogTarget) this.dialogTarget.close();
    }
}
