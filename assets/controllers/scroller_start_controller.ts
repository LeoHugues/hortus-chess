import { Controller } from '@hotwired/stimulus';

/**
 * A row of cards that a frame fills at its head after the page (the home page's suggestions): the snap would keep
 * the card that was first and slide the row; it goes back to its start, unless the player already swiped it.
 */
export default class extends Controller<HTMLElement> {
    private touched = false;

    connect(): void {
        this.element.addEventListener('pointerdown', this.touch, { passive: true });
        this.element.addEventListener('turbo:frame-load', this.rewind);
        // The frame may have come before this controller did.
        this.rewind();
    }

    disconnect(): void {
        this.element.removeEventListener('pointerdown', this.touch);
        this.element.removeEventListener('turbo:frame-load', this.rewind);
    }

    private readonly touch = (): void => {
        this.touched = true;
    };

    private readonly rewind = (): void => {
        if (!this.touched) this.element.scrollTo({ left: 0 });
    };
}
