import { Controller } from '@hotwired/stimulus';

/**
 * Brings a part of the page into view on arrival (the settings' notifications, from the « Notifications » page).
 * Not an anchor: a settings page saves itself by coming back to its own address, and Turbo keeps the scroll of a
 * page refreshed only when that address is the same (src/Controller/SettingsController.php).
 * Kept through those refreshes (morphing), it does not bring it back again.
 */
export default class extends Controller<HTMLElement> {
    connect(): void {
        requestAnimationFrame(() => this.element.scrollIntoView({ block: 'start' }));
    }
}
