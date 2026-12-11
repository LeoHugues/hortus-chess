import { Controller } from '@hotwired/stimulus';

/** Sends the form as soon as a field changes (the settings: no "Save" button). */
export default class extends Controller<HTMLFormElement> {
    private timer = 0;

    submit(): void {
        window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => this.element.requestSubmit(), 250);
    }
}
