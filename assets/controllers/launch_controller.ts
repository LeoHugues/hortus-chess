import { Controller } from '@hotwired/stimulus';
import { ANYONE, isElsewhere, poolUrl, situationOf, type Against } from '../chess/domain/Launch.ts';

/**
 * Starting a game online (templates/play/_online.html.twig): what is shown follows what is chosen. The opponent
 * decides the cadences offered; the button says what it will do, and to whom. The words are the template's.
 * Against whom (« contre ») and the rated (« classee ») are the page's, tied to this form: read through its
 * elements, and listened to on the document. The « bot » key leaves it alone (opponent_controller.ts hides it).
 */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLFormElement> {
    static targets = ['panel', 'friend', 'name', 'who', 'say', 'colors', 'here', 'elsewhere', 'rating'];
    static values = { families: Object, rated: Object };

    declare readonly panelTargets: HTMLElement[];
    declare readonly friendTargets: HTMLInputElement[];
    declare readonly nameTarget: HTMLInputElement;
    declare readonly whoTargets: HTMLElement[];
    declare readonly sayTargets: HTMLElement[];
    declare readonly colorsTarget: HTMLElement;
    /** What a game played here needs, and the link that takes their place when it is played on lichess.org. */
    declare readonly hereTargets: HTMLElement[];
    declare readonly elsewhereTarget: HTMLAnchorElement;
    /** A rating by cadence ([data-ratings], JSON), shown at the cadence chosen; [data-none] when none. */
    declare readonly ratingTargets: HTMLElement[];
    declare readonly familiesValue: Record<Against, string[]>;
    /** Rated or not, against a stranger or against someone chosen: each keeps its own. */
    declare ratedValue: Record<Against, boolean>;

    private against: Against = 'niveau';
    /** The page morphed, or brought back by the browser, has its fields set without a word. */
    private readonly onMorph = (): void => {
        this.against = this.chosen() ?? this.against;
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
        if (against === null) return;
        const changed = against !== this.against;
        const ratedField = this.rated;
        if (changed) {
            this.against = against;
            if (ratedField) ratedField.checked = this.ratedValue[against];
        } else if (ratedField && event?.target === ratedField) {
            const rated = ratedField.checked;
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
        if (elsewhere) this.elsewhereTarget.href = poolUrl(cadence?.value ?? '');
        const situation = situationOf(against, speed);
        this.sayTargets.forEach((line) => (line.hidden = line.dataset.situation !== situation));
        const friend = this.friendTargets.find((input) => input.checked)?.dataset.name;
        const who = (against === 'ami' || against === 'amis' ? friend : this.nameTarget.value.trim()) || 'un joueur';
        this.whoTargets.forEach((place) => (place.textContent = who));

        // Against a stranger, Lichess draws the colours.
        this.colorsTarget.hidden = against === 'niveau';
    }

    /** From the line that says the game is played elsewhere: the same, between friends, in the app. */
    withFriends(): void {
        const friend = this.friendTargets.find((input) => input.value === ANYONE) ?? this.friendTargets[0];
        const kind = this.kinds().find((input) => input.value === 'ami');
        if (!friend || !kind) return;
        friend.checked = true;
        kind.checked = true;
        kind.dispatchEvent(new Event('change', { bubbles: true }));
    }

    /** Against whom; null against a bot, which is not this form's. */
    private chosen(): Against | null {
        const kind = this.kinds().find((input) => input.checked)?.value ?? 'niveau';
        if (kind === 'bot') return null;
        return kind === 'ami' && this.friendTargets.find((input) => input.checked)?.value === ANYONE ? 'amis' : (kind as Against);
    }

    /** The keys of the page, tied to this form. */
    private kinds(): HTMLInputElement[] {
        return [...this.element.elements].filter((field): field is HTMLInputElement => field instanceof HTMLInputElement && field.name === 'contre');
    }

    private get rated(): HTMLInputElement | null {
        const field = this.element.elements.namedItem('classee');
        return field instanceof HTMLInputElement ? field : null;
    }
}
