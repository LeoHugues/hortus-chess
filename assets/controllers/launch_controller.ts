import { Controller } from '@hotwired/stimulus';
import { situationOf, type Against } from '../chess/domain/Launch.ts';

/**
 * Starting a game online (templates/play/_online.html.twig): what is shown follows what is chosen. The opponent
 * decides the cadences offered; the button says what it will do, and to whom. The words are the template's.
 */
export default class extends Controller<HTMLFormElement> {
    static targets = ['against', 'panel', 'friend', 'name', 'who', 'say', 'rated', 'colors', 'color', 'options'];
    static values = { families: Object, rated: Object };

    declare readonly againstTargets: HTMLInputElement[];
    declare readonly panelTargets: HTMLElement[];
    declare readonly friendTargets: HTMLInputElement[];
    declare readonly nameTarget: HTMLInputElement;
    declare readonly whoTargets: HTMLElement[];
    declare readonly sayTargets: HTMLElement[];
    declare readonly ratedTarget: HTMLInputElement;
    declare readonly colorsTarget: HTMLElement;
    declare readonly colorTargets: HTMLInputElement[];
    declare readonly optionsTarget: HTMLElement;
    declare readonly familiesValue: Record<Against, string[]>;
    /** Rated or not, by kind of opponent: each keeps its own. */
    declare ratedValue: Record<Against, boolean>;

    private against: Against = 'niveau';
    /** The page morphed, or brought back by the browser, has its fields set without a word. */
    private readonly onMorph = (): void => {
        this.against = this.chosen();
        this.sync();
    };

    connect(): void {
        this.onMorph();
        document.addEventListener('turbo:morph', this.onMorph);
        window.addEventListener('pageshow', this.onMorph);
    }

    disconnect(): void {
        document.removeEventListener('turbo:morph', this.onMorph);
        window.removeEventListener('pageshow', this.onMorph);
    }

    sync(event?: Event): void {
        const against = this.chosen();
        const changed = against !== this.against;
        if (changed) {
            this.against = against;
            this.ratedTarget.checked = this.ratedValue[against];
        } else if (event?.target === this.ratedTarget) {
            this.ratedValue = { ...this.ratedValue, [against]: this.ratedTarget.checked };
        }
        this.panelTargets.forEach((panel) => (panel.hidden = panel.dataset.kind !== against));
        this.nameTarget.required = against === 'pseudo';
        if (changed && event && against === 'pseudo' && this.nameTarget.value === '') this.nameTarget.focus();

        // The cadences the opponent allows: the picker chooses another family when its own is not among them.
        const picker = this.element.querySelector<HTMLElement>('[data-controller~="time-picker"]');
        const only = this.familiesValue[against].join(' ');
        if (picker && picker.dataset.timePickerOnlyValue !== only) picker.dataset.timePickerOnlyValue = only;

        const speed = this.element.querySelector<HTMLInputElement>('input[name="cadence"]:checked')?.closest<HTMLElement>('[data-speed]')?.dataset.speed ?? '';
        const situation = situationOf(against, speed);
        this.sayTargets.forEach((line) => (line.hidden = line.dataset.situation !== situation));
        const friend = this.friendTargets.find((input) => input.checked)?.dataset.name;
        const who = (against === 'ami' ? friend : this.nameTarget.value.trim()) || 'un joueur';
        this.whoTargets.forEach((place) => (place.textContent = who));

        // Against a stranger, Lichess draws the colours.
        this.colorsTarget.hidden = against === 'niveau';
        const color = this.colorTargets.find((input) => input.checked)?.closest('label')?.textContent?.trim().toLowerCase();
        this.optionsTarget.textContent = [this.ratedTarget.checked ? 'Classée' : 'Amicale', this.colorsTarget.hidden ? '' : color].filter(Boolean).join(' · ');
    }

    private chosen(): Against {
        return (this.againstTargets.find((input) => input.checked)?.value ?? 'niveau') as Against;
    }
}
