import { Controller } from '@hotwired/stimulus';

/**
 * Against whom, on the « Jouer » page (templates/play/index.html.twig): the key chosen (« contre ») shows what goes
 * with it, a game on Lichess or a game against a bot. Each section names the keys it belongs to ([data-kinds]).
 * The disc of the tab bar then presses the button of the section shown (dock_controller.ts).
 */
export default class extends Controller<HTMLElement> {
    static targets = ['section'];

    declare readonly sectionTargets: HTMLElement[];

    /** The page brought back, or morphed, has its keys set without a word. */
    private readonly onReturn = (): void => this.show();

    connect(): void {
        this.show();
        document.addEventListener('turbo:morph', this.onReturn);
        window.addEventListener('pageshow', this.onReturn);
    }

    disconnect(): void {
        document.removeEventListener('turbo:morph', this.onReturn);
        window.removeEventListener('pageshow', this.onReturn);
    }

    show(): void {
        const kind = this.element.querySelector<HTMLInputElement>('input[name="contre"]:checked')?.value;
        if (!kind) return;
        this.sectionTargets.forEach((section) => {
            const shown = (section.dataset.kinds ?? '').split(' ').includes(kind);
            if (section.hidden === shown) section.hidden = !shown;
        });
    }
}
