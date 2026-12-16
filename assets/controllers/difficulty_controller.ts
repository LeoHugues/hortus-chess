import { Controller } from '@hotwired/stimulus';
import { postJson } from '../chess/ui/http.ts';

type Level = { value: string; label: string; around: string };

const SETTLED = 500; // ms without a tap: the choice is made

/**
 * The difficulty of the puzzles, one step at a time (templates/puzzle/index.html.twig): − and + move along
 * Lichess's five, « Résoudre » follows at once, and the choice is kept once settled, for the themes and the next
 * days. Without this script, the two are links that ask for the page again.
 */
export default class extends Controller<HTMLElement> {
    static targets = ['less', 'more', 'label', 'around', 'pip'];
    static values = { levels: Array, index: Number, url: String };

    declare readonly lessTarget: HTMLElement;
    declare readonly moreTarget: HTMLElement;
    declare readonly labelTarget: HTMLElement;
    declare readonly aroundTarget: HTMLElement;
    declare readonly pipTargets: HTMLElement[];
    declare readonly levelsValue: Level[];
    declare indexValue: number;
    declare readonly urlValue: string;

    private timer = 0;

    disconnect(): void {
        // Left before it settled: kept all the same.
        if (this.timer) this.keep();
    }

    less(event: Event): void {
        event.preventDefault();
        this.move(-1);
    }

    more(event: Event): void {
        event.preventDefault();
        this.move(1);
    }

    indexValueChanged(): void {
        const level = this.levelsValue[this.indexValue];
        if (!level) return;
        this.labelTarget.textContent = level.label;
        this.aroundTarget.textContent = level.around;
        this.pipTargets.forEach((pip, i) => pip.classList.toggle('is-on', i <= this.indexValue));
        this.lessTarget.setAttribute('aria-disabled', String(this.indexValue === 0));
        this.moreTarget.setAttribute('aria-disabled', String(this.indexValue === this.levelsValue.length - 1));
        // The button is at the foot of the page, apart from the setting.
        const solve = document.querySelector<HTMLAnchorElement>('a[data-solve]');
        if (solve) {
            solve.search = `?difficulte=${level.value}`;
            // What the disc of the tab bar says (dock_controller.ts).
            solve.dataset.dockDetail = `${level.label} · ${level.around}`;
        }
    }

    private move(step: number): void {
        const index = Math.min(Math.max(this.indexValue + step, 0), this.levelsValue.length - 1);
        if (index === this.indexValue) return;
        this.indexValue = index;
        window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => this.keep(), SETTLED);
    }

    private keep(): void {
        window.clearTimeout(this.timer);
        this.timer = 0;
        // Nothing to say when it fails: « Résoudre » carries the choice, and keeps it too.
        void postJson(this.urlValue, { difficulty: this.levelsValue[this.indexValue]?.value }).catch(() => undefined);
    }
}
