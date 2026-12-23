import { Controller } from '@hotwired/stimulus';
import { isReturning, recall, remember } from '../chess/ui/history.ts';

/**
 * Tabs: one panel shown at a time, the choice remembered in the URL hash, and for a return to the page (the
 * Android app's back knows only the address the page was opened at, without the hash). Tabs may hold others: the
 * one wanted inside a panel shows that panel too (« #noirs », in « Ouvertures »).
 */
export default class extends Controller<HTMLElement> {
    static targets = ['tab', 'panel'];

    declare readonly tabTargets: HTMLElement[];
    declare readonly panelTargets: HTMLElement[];

    private current = '';
    /** The page morphed puts the server's first tab back: the one chosen again. */
    private readonly onMorph = (): void => this.select(this.current);

    connect(): void {
        const wanted = window.location.hash.slice(1) || (isReturning() ? (recall<string>('tab') ?? '') : '');
        const panel = this.panelTargets.find((p) => p.dataset.panel === wanted)
            ?? this.panelTargets.find((p) => [...p.querySelectorAll<HTMLElement>('[data-panel]')].some((inner) => inner.dataset.panel === wanted));
        this.select(panel?.dataset.panel ?? this.tabTargets[0]?.dataset.panel ?? '');
        document.addEventListener('turbo:morph', this.onMorph);
    }

    disconnect(): void {
        document.removeEventListener('turbo:morph', this.onMorph);
    }

    choose(event: Event): void {
        const panel = (event.currentTarget as HTMLElement).dataset.panel ?? '';
        this.select(panel);
        history.replaceState(history.state, '', `#${panel}`);
        remember('tab', panel);
    }

    private select(panel: string): void {
        this.current = panel;
        this.tabTargets.forEach((tab) => {
            const active = tab.dataset.panel === panel;
            tab.classList.toggle('is-active', active);
            tab.setAttribute('aria-selected', String(active));
        });
        this.panelTargets.forEach((p) => (p.hidden = p.dataset.panel !== panel));
    }
}
