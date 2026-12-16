import { Controller } from '@hotwired/stimulus';
import { ANYONE, isElsewhere, poolUrl, situationOf, type Against } from '../chess/domain/Launch.ts';

/**
 * Starting a game online (templates/play/_online.html.twig): what is shown follows what is chosen. The opponent
 * decides the cadences offered; the button says what it will do, and to whom. The words are the template's.
 */
export default class extends Controller<HTMLFormElement> {
    static targets = ['against', 'panel', 'friend', 'name', 'who', 'say', 'rated', 'colors', 'color', 'options', 'here', 'elsewhere', 'go', 'rating'];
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
    /** What a game played here needs, and the link that takes their place when it is played on lichess.org. */
    declare readonly hereTargets: HTMLElement[];
    declare readonly elsewhereTarget: HTMLAnchorElement;
    /** The button that starts: the disc of the tab bar presses it, and says what it will do (dock_controller.ts). */
    declare readonly goTarget: HTMLButtonElement;
    /** A rating by cadence ([data-ratings], JSON), shown at the cadence chosen; [data-none] when none. */
    declare readonly ratingTargets: HTMLElement[];
    declare readonly familiesValue: Record<Against, string[]>;
    /** Rated or not, against a stranger or against someone chosen: each keeps its own. */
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
            const rated = this.ratedTarget.checked;
            this.ratedValue = { ...this.ratedValue, ...(against === 'niveau' ? { niveau: rated } : { ami: rated, amis: rated, pseudo: rated }) };
        }
        this.panelTargets.forEach((panel) => (panel.hidden = panel.dataset.kind !== (against === 'amis' ? 'ami' : against)));
        this.nameTarget.required = against === 'pseudo';
        if (changed && event && against === 'pseudo' && this.nameTarget.value === '') this.nameTarget.focus();

        // The cadences the opponent allows: the picker chooses another family when its own is not among them.
        const picker = this.element.querySelector<HTMLElement>('[data-controller~="time-picker"]');
        const only = this.familiesValue[against].join(' ');
        if (picker && picker.dataset.timePickerOnlyValue !== only) picker.dataset.timePickerOnlyValue = only;
        // Against a stranger, what is played on Lichess's own site waits behind a « + ».
        const tucked = against === 'niveau' ? 'bullet blitz' : '';
        if (picker && picker.dataset.timePickerTuckedValue !== tucked) picker.dataset.timePickerTuckedValue = tucked;

        const cadence = this.element.querySelector<HTMLInputElement>('input[name="cadence"]:checked');
        const speed = cadence?.closest<HTMLElement>('[data-speed]')?.dataset.speed ?? '';
        this.ratingTargets.forEach((place) => {
            const ratings = JSON.parse(place.dataset.ratings || '{}') as Record<string, string>;
            place.textContent = ratings[speed] ?? place.dataset.none ?? '';
            place.classList.toggle('is-none', !(speed in ratings));
        });

        const elsewhere = isElsewhere(against, speed);
        this.hereTargets.forEach((part) => (part.hidden = elsewhere));
        this.elsewhereTarget.hidden = !elsewhere;
        const clock = cadence?.closest('label')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
        if (elsewhere) {
            this.elsewhereTarget.href = poolUrl(cadence?.value ?? '');
            this.elsewhereTarget.dataset.dockDetail = `${clock} · sur lichess.org`;
        }
        const situation = situationOf(against, speed);
        this.sayTargets.forEach((line) => (line.hidden = line.dataset.situation !== situation));
        const friend = this.friendTargets.find((input) => input.checked)?.dataset.name;
        const who = (against === 'ami' || against === 'amis' ? friend : this.nameTarget.value.trim()) || 'un joueur';
        this.whoTargets.forEach((place) => (place.textContent = who));

        // Against a stranger, Lichess draws the colours.
        this.colorsTarget.hidden = against === 'niveau';
        const color = this.colorTargets.find((input) => input.checked)?.closest('label')?.textContent?.trim().toLowerCase();
        this.optionsTarget.textContent = [this.ratedTarget.checked ? 'Classée' : 'Amicale', this.colorsTarget.hidden ? '' : color].filter(Boolean).join(' · ');

        // What the disc says: its word, the cadence and the rated under the words, and with whom (a face) or at what.
        const go = this.goTarget.dataset;
        go.dockLabel = against === 'niveau' ? 'Lancer' : against === 'amis' ? 'Appeler' : 'Défier';
        go.dockDetail = [clock, this.ratedTarget.checked ? 'classée' : 'amicale', this.colorsTarget.hidden || color === 'au hasard' ? '' : `avec les ${color}`].filter(Boolean).join(' · ');
        go.dockVisual = against === 'ami' || against === 'amis' ? '.friend-pick:has(input:checked) .avatar' : '.time-picker .family.is-active .cadence-mark';
    }

    /** From the line that says the game is played elsewhere: the same, between friends, in the app. */
    withFriends(): void {
        const friend = this.friendTargets.find((input) => input.value === ANYONE) ?? this.friendTargets[0];
        const kind = this.againstTargets.find((input) => input.value === 'ami');
        if (!friend || !kind) return;
        friend.checked = true;
        kind.checked = true;
        kind.dispatchEvent(new Event('change', { bubbles: true }));
    }

    private chosen(): Against {
        const kind = (this.againstTargets.find((input) => input.checked)?.value ?? 'niveau') as Against;
        return kind === 'ami' && this.friendTargets.find((input) => input.checked)?.value === ANYONE ? 'amis' : kind;
    }
}
