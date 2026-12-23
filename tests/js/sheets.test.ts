import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A <dialog> as browsers have it: opened twice, or out of the page, it throws. */
class FakeDialog {
    open = false;
    modal = false;
    isConnected = true;

    showModal(): void {
        if (!this.isConnected || this.open) throw new Error('InvalidStateError');
        this.open = this.modal = true;
    }

    close(): void {
        this.open = this.modal = false;
    }

    matches(selector: string): boolean {
        return selector === ':modal' && this.modal;
    }
}

const asDialog = (dialog: FakeDialog) => dialog as unknown as HTMLDialogElement;

let dialogs: FakeDialog[] = [];
let page: EventTarget;

beforeEach(() => {
    dialogs = [];
    page = Object.assign(new EventTarget(), {
        querySelectorAll: (selector: string) => (selector === 'dialog[open]' ? dialogs.filter((dialog) => dialog.open) : []),
    });
    vi.stubGlobal('document', page);
    vi.resetModules();
});

afterEach(() => vi.unstubAllGlobals());

describe('A sheet', () => {
    it('opens', async () => {
        const { openSheet } = await import('../../assets/chess/ui/sheets.ts');
        const dialog = new FakeDialog();
        expect(openSheet(asDialog(dialog))).toBe(true);
        expect(dialog.modal).toBe(true);
    });

    it('already open, stays so without throwing', async () => {
        const { openSheet } = await import('../../assets/chess/ui/sheets.ts');
        const dialog = new FakeDialog();
        openSheet(asDialog(dialog));
        expect(openSheet(asDialog(dialog))).toBe(true);
        expect(dialog.modal).toBe(true);
    });

    it('come back open but dead, is opened for good', async () => {
        const { openSheet } = await import('../../assets/chess/ui/sheets.ts');
        const dialog = new FakeDialog();
        dialog.open = true;
        expect(openSheet(asDialog(dialog))).toBe(true);
        expect(dialog.modal).toBe(true);
    });

    it('of a page already left, is not shown, and what follows goes on', async () => {
        const { openSheet } = await import('../../assets/chess/ui/sheets.ts');
        const dialog = new FakeDialog();
        dialog.isConnected = false;
        expect(openSheet(asDialog(dialog))).toBe(false);
        expect(dialog.open).toBe(false);
    });

    it('is closed before Turbo keeps its page', async () => {
        const { closeSheetsOnLeave, openSheet } = await import('../../assets/chess/ui/sheets.ts');
        closeSheetsOnLeave();
        dialogs = [new FakeDialog(), new FakeDialog(), new FakeDialog()];
        openSheet(asDialog(dialogs[0]!));
        openSheet(asDialog(dialogs[2]!));
        page.dispatchEvent(new Event('turbo:before-cache'));
        expect(dialogs.map((dialog) => dialog.open)).toEqual([false, false, false]);
    });
});

/** What brought the dead sheets, kept out of the code to come. */
describe('The pages Turbo keeps', () => {
    const sources = readdirSync('assets', { recursive: true, encoding: 'utf8' })
        .map((file) => file.replaceAll('\\', '/'))
        .filter((file) => /\.(ts|js)$/.test(file) && !file.startsWith('vendor/'))
        .map((file) => ({ file, code: readFileSync(join('assets', file), 'utf8') }));

    it('have their sheets closed (app.js)', () => {
        expect(sources.find(({ file }) => file === 'app.js')?.code).toContain('closeSheetsOnLeave();');
    });

    it('have their sheets opened by openSheet alone', () => {
        const direct = sources.filter(({ file, code }) => file !== 'chess/ui/sheets.ts' && /\.showModal\(/.test(code));
        expect(direct.map(({ file }) => file)).toEqual([]);
    });

    it('do not keep what is put over them for a moment', () => {
        const kept = sources.filter(({ code }) => /document\.body\.append\(/.test(code) && !code.includes('dataset.turboTemporary'));
        expect(kept.map(({ file }) => file)).toEqual([]);
    });
});
