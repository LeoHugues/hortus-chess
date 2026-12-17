import { Controller } from '@hotwired/stimulus';
import { nativeSupports, sendNative } from '../chess/ui/bridge.ts';

/**
 * The tab bar of the Android app (android/…/TabsComponent.kt), told by every page what it should say: how many
 * games wait for the player (the badge on « Jouer »), whether something is unread (the dot on « Accueil »), and
 * whether a player is signed in (signed out, the bar steps aside; a change of player starts the tabs afresh).
 *
 * In the layout (base.html.twig), only in the app that draws the bar. Told again when the page is brought up to
 * date in place (assets/chess/ui/freshness.ts morphs these values).
 */
export default class extends Controller {
    static values = { signedIn: Boolean, turns: Number, unread: Number };

    declare readonly signedInValue: boolean;
    declare readonly turnsValue: number;
    declare readonly unreadValue: number;
    private frame = 0;

    connect(): void {
        this.schedule();
    }

    disconnect(): void {
        cancelAnimationFrame(this.frame);
    }

    signedInValueChanged(): void {
        this.schedule();
    }

    turnsValueChanged(): void {
        this.schedule();
    }

    unreadValueChanged(): void {
        this.schedule();
    }

    /** Several values changed by one morph: said once. */
    private schedule(): void {
        if (!this.element.isConnected) return;
        cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame(() => this.tell());
    }

    private tell(): void {
        if (!nativeSupports('tabs')) return;
        sendNative('tabs', 'state', { signedIn: this.signedInValue, turns: this.turnsValue, unread: this.unreadValue });
    }
}
