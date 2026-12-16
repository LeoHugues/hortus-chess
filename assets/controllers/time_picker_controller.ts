import { Controller } from '@hotwired/stimulus';
import { closestFamily } from '../chess/domain/Launch.ts';

/**
 * The cadence in two touches (templates/_ui/time_picker.html.twig): a family, then one of its times. Choosing a
 * family already chooses a time, the one picked there before on this page, else the usual one: a single touch
 * is enough most of the time.
 *
 * [only]: the families offered for now, apart by spaces (none: all of them). The page changes it with the
 * opponent chosen (launch_controller.ts); a family no longer offered gives way to the closest one.
 */
export default class extends Controller<HTMLElement> {
    static targets = ['family', 'times'];
    static values = { only: String };

    declare readonly familyTargets: HTMLElement[];
    declare readonly timesTargets: HTMLElement[];
    declare readonly onlyValue: string;

    private readonly picked = new Map<string, string>();
    /** The page morphed puts the server's choice back: its family is shown again. */
    private readonly onMorph = (): void => this.show();

    connect(): void {
        this.show();
        document.addEventListener('turbo:morph', this.onMorph);
        // The browser's own back brings the form as it was left, after this.
        window.addEventListener('pageshow', this.onMorph);
    }

    disconnect(): void {
        document.removeEventListener('turbo:morph', this.onMorph);
        window.removeEventListener('pageshow', this.onMorph);
    }

    choose(event: Event): void {
        this.take((event.currentTarget as HTMLElement).dataset.speed ?? '');
    }

    onlyValueChanged(): void {
        const allowed = this.onlyValue.split(' ').filter(Boolean);
        this.familyTargets.forEach((family) => (family.hidden = allowed.length > 0 && !allowed.includes(family.dataset.speed ?? '')));
        const current = this.checked()?.group.dataset.speed ?? '';
        if (allowed.length === 0 || allowed.includes(current)) return;
        const family = closestFamily(this.familyTargets.map((target) => target.dataset.speed ?? ''), allowed, current);
        if (family) this.take(family);
    }

    private take(speed: string): void {
        const before = this.checked();
        if (before?.group.dataset.speed === speed) return;
        if (before) this.picked.set(before.group.dataset.speed ?? '', before.input.value);
        const times = this.times(this.timesTargets.find((group) => group.dataset.speed === speed));
        const input = times.find((time) => time.value === this.picked.get(speed)) ?? times.find((time) => 'usual' in time.dataset) ?? times[0];
        if (!input) return;
        input.checked = true;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        this.show();
    }

    private show(): void {
        const speed = this.checked()?.group.dataset.speed;
        if (!speed) return;
        this.timesTargets.forEach((group) => (group.hidden = group.dataset.speed !== speed));
        this.familyTargets.forEach((family) => {
            const active = family.dataset.speed === speed;
            family.classList.toggle('is-active', active);
            family.setAttribute('aria-pressed', String(active));
        });
    }

    private checked(): { group: HTMLElement; input: HTMLInputElement } | null {
        for (const group of this.timesTargets) {
            const input = this.times(group).find((time) => time.checked);
            if (input) return { group, input };
        }
        return null;
    }

    private times(group: HTMLElement | undefined): HTMLInputElement[] {
        return [...(group?.querySelectorAll<HTMLInputElement>('input[type=radio]') ?? [])];
    }
}
