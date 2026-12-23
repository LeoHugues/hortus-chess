import { Controller } from '@hotwired/stimulus';
import { feedback } from '../chess/ui/page.ts';
import { openSheet } from '../chess/ui/sheets.ts';

/** A `<turbo-frame>`: setting its address loads it. */
type FrameElement = HTMLElement & { src: string | null };

/**
 * The opponent's sheet, over an online game: their name (or « Bloquer » in the Options and at the end) opens it
 * without leaving the board. The server draws it in a Turbo frame (src/Controller/PlayerSheetController.php).
 * On the screen's element, beside the game's own controller, which says who the opponent is (name-value) once
 * Lichess did; with no one to tell about (Lichess's Stockfish), nothing is offered.
 */
export default class extends Controller<HTMLElement> {
    static targets = ['sheet', 'frame', 'card', 'confirm', 'failed', 'offered', 'report'];
    static values = { name: String, speed: String, game: String };

    declare readonly sheetTarget: HTMLDialogElement;
    declare readonly frameTarget: FrameElement;
    declare readonly cardTarget: HTMLElement;
    declare readonly hasCardTarget: boolean;
    declare readonly confirmTarget: HTMLElement;
    declare readonly hasConfirmTarget: boolean;
    declare readonly failedTarget: HTMLElement;
    declare readonly offeredTargets: HTMLElement[];
    declare readonly reportTargets: HTMLAnchorElement[];
    declare readonly nameValue: string;
    declare readonly speedValue: string;
    declare readonly gameValue: string;

    /** The sheet was opened to block: the question first, once it is there. */
    private asking = false;
    /** Opened on the question itself: « Annuler » closes it, rather than leading to a sheet never asked for. */
    private direct = false;

    nameValueChanged(name: string): void {
        this.offeredTargets.forEach((element) => (element.hidden = !name));
        if (!name) return;
        const report = new URLSearchParams({ username: name, reason: 'stall', postUrl: `https://lichess.org/${this.gameValue}` });
        this.reportTargets.forEach((link) => (link.href = `https://lichess.org/report?${report}`));
        // Back from Lichess, where the right to block was just given.
        const url = new URL(location.href);
        if (url.searchParams.has('bloquer')) {
            url.searchParams.delete('bloquer');
            history.replaceState(history.state, '', url);
            this.block();
        }
    }

    open(): void {
        this.asking = this.direct = false;
        this.back();
        this.show();
    }

    /** The sheet, on its question « Bloquer ? » (or on « Débloquer », for someone blocked already). */
    block(): void {
        this.asking = this.direct = true;
        if (this.hasConfirmTarget) this.ask();
        this.show();
    }

    close(): void {
        this.sheetTarget.close();
    }

    /** A tap beside the sheet closes it. */
    backdrop(event: MouseEvent): void {
        if (event.target === this.sheetTarget) this.close();
    }

    ask(): void {
        this.asking = false;
        this.cardTarget.hidden = true;
        this.confirmTarget.hidden = false;
    }

    cancel(): void {
        if (this.direct) this.close();
        else this.back();
    }

    private back(): void {
        if (this.hasCardTarget) this.cardTarget.hidden = false;
        if (this.hasConfirmTarget) this.confirmTarget.hidden = true;
    }

    confirmTargetConnected(): void {
        if (this.asking) this.ask();
    }

    /** No network: said in the sheet, and asked again the next time it opens. */
    fail(event: Event): void {
        event.preventDefault();
        this.failedTarget.hidden = false;
        this.frameTarget.hidden = true;
        this.frameTarget.removeAttribute('src');
    }

    private show(): void {
        if (!this.nameValue) return;
        feedback().play('select');
        if (!this.frameTarget.src) {
            this.failedTarget.hidden = true;
            this.frameTarget.hidden = false;
            const about = new URLSearchParams({ cadence: this.speedValue, partie: this.gameValue });
            this.frameTarget.src = `/joueur-lichess/${encodeURIComponent(this.nameValue)}/fiche?${about}`;
        }
        openSheet(this.sheetTarget);
    }
}
