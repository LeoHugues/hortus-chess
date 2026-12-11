import { Controller } from '@hotwired/stimulus';

/** Opens and closes a <dialog> (the sheets that slide up from the bottom). */
export default class extends Controller<HTMLElement> {
    static targets = ['dialog'];

    declare readonly dialogTarget: HTMLDialogElement;

    open(): void {
        this.dialogTarget.showModal();
    }

    close(): void {
        this.dialogTarget.close();
    }

    /** A tap on the backdrop closes it. */
    backdrop(event: MouseEvent): void {
        if (event.target === this.dialogTarget) this.dialogTarget.close();
    }
}
