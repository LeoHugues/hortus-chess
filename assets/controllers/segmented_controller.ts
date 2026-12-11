import { Controller } from '@hotwired/stimulus';

/** Tabs: one panel shown at a time, the choice remembered in the URL hash. */
export default class extends Controller<HTMLElement> {
    static targets = ['tab', 'panel'];

    declare readonly tabTargets: HTMLElement[];
    declare readonly panelTargets: HTMLElement[];

    connect(): void {
        const wanted = window.location.hash.slice(1);
        this.select(this.tabTargets.find((t) => t.dataset.panel === wanted)?.dataset.panel ?? this.tabTargets[0]?.dataset.panel ?? '');
    }

    choose(event: Event): void {
        const panel = (event.currentTarget as HTMLElement).dataset.panel ?? '';
        this.select(panel);
        history.replaceState(history.state, '', `#${panel}`);
    }

    private select(panel: string): void {
        this.tabTargets.forEach((tab) => {
            const active = tab.dataset.panel === panel;
            tab.classList.toggle('is-active', active);
            tab.setAttribute('aria-selected', String(active));
        });
        this.panelTargets.forEach((p) => (p.hidden = p.dataset.panel !== panel));
    }
}
