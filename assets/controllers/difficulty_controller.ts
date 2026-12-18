import { Controller } from '@hotwired/stimulus';
import { postJson } from '../chess/ui/http.ts';

type Level = { value: string; label: string; around: string };

const SETTLED = 500; // ms without a tap: the choice is made

/**
 * The difficulty of the puzzles (templates/puzzle/index.html.twig): five bars, Lichess's five, from the easiest to
 * the hardest; a tap chooses one, « Résoudre » follows at once, and the choice is kept once settled, for the themes
 * and the next days. Without this script, the bars are links that ask for the page again.
 */
export default class extends Controller<HTMLElement> {
    static targets = ['label', 'around', 'pip'];
    static values = { levels: Array, index: Number, url: String };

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

    choose(event: Event & { params: { index?: number } }): void {
        event.preventDefault();
        const index = Number(event.params.index);
        if (!Number.isInteger(index) || index === this.indexValue) return;
        this.indexValue = Math.min(Math.max(index, 0), this.levelsValue.length - 1);
        window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => this.keep(), SETTLED);
    }

    indexValueChanged(): void {
        const level = this.levelsValue[this.indexValue];
        if (!level) return;
        this.labelTarget.textContent = level.label;
        this.aroundTarget.textContent = level.around;
        this.pipTargets.forEach((pip, i) => {
            pip.classList.toggle('is-on', i <= this.indexValue);
            pip.setAttribute('aria-checked', String(i === this.indexValue));
        });
        // The button is at the foot of the page, apart from the setting.
        const solve = document.querySelector<HTMLAnchorElement>('a[data-solve]');
        if (solve) solve.search = `?difficulte=${level.value}`;
    }

    private keep(): void {
        window.clearTimeout(this.timer);
        this.timer = 0;
        // Nothing to say when it fails: « Résoudre » carries the choice, and keeps it too.
        void postJson(this.urlValue, { difficulty: this.levelsValue[this.indexValue]?.value }).catch(() => undefined);
    }
}
