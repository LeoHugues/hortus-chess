import { Controller } from '@hotwired/stimulus';
import { toast } from '../chess/ui/Toast.ts';

/** Copies a text (a link, a FEN) to the clipboard. */
export default class extends Controller<HTMLElement> {
    static values = { text: String, done: { type: String, default: 'Copié.' } };

    declare readonly textValue: string;
    declare readonly doneValue: string;

    copy(): void {
        void navigator.clipboard?.writeText(this.textValue).then(() => toast(this.doneValue));
    }
}
