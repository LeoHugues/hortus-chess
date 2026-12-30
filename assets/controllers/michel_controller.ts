import { Controller } from '@hotwired/stimulus';
import { Coach, lines } from '../chess/ui/Coach.ts';
import type { Mood } from '../chess/domain/Speech.ts';

/**
 * The coach on the home page (Michel or Véra): hello, and the one useful thing of the moment, with the button that does it. The
 * server finds it (App\Home\Advisor); what Lichess tells a little later (a challenge, a turn to play) takes its place
 * when it lands. On a tap, a tip.
 */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['coach', 'action'];
    static values = { name: String, text: String, mood: { type: String, default: 'happy' }, label: String, url: String };

    declare readonly coachTarget: HTMLElement;
    declare readonly actionTarget: HTMLAnchorElement;
    declare readonly nameValue: string;
    declare readonly textValue: string;
    declare readonly moodValue: string;
    declare readonly labelValue: string;
    declare readonly urlValue: string;
    private coach: Coach | null = null;
    private said = '';

    connect(): void {
        this.coach = new Coach(this.coachTarget);
        this.online();
    }

    /** The page morphed: something may have been done meanwhile. */
    textValueChanged(): void {
        if (this.coach) this.online();
    }

    /** What the online part brings goes first; without it, the server's advice. */
    online(): void {
        const news = document.querySelector<HTMLTemplateElement>('template[data-michel-news]')?.dataset;
        const { text, label, url, mood } = news ?? { text: this.textValue, label: this.labelValue, url: this.urlValue, mood: this.moodValue };
        // The morph gives the button back as the server draws it: set again each time.
        this.actionTarget.setAttribute('href', url ?? '');
        this.actionTarget.querySelector('span')!.textContent = label ?? '';
        if (!text || text === this.said) return;
        // Hello, once.
        this.coach?.say(lines().advice(text, (mood ?? 'happy') as Mood, this.said ? null : { hour: new Date().getHours(), name: this.nameValue }));
        this.said = text;
    }

    /** Tapping the coach: a tip. */
    next(): void {
        this.coach?.say(lines().tip());
    }
}
