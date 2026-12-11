import { Controller } from '@hotwired/stimulus';

/** A flash message that goes away on its own. */
export default class extends Controller<HTMLElement> {
    connect(): void {
        window.setTimeout(() => this.element.classList.add('is-leaving'), 3500);
        window.setTimeout(() => this.element.remove(), 3900);
    }
}
