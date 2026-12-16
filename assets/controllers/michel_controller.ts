import { Controller } from '@hotwired/stimulus';
import { Coach } from '../chess/ui/Coach.ts';
import { greeting, tip } from '../chess/domain/Michel.ts';

/**
 * Michel on a page outside the boards (the home page): he says what he suggests (the line of the action in his
 * bubble) or else greets the player for the time of day, then, on a tap, gives one of his tips.
 */
export default class extends Controller<HTMLElement> {
    static values = { name: String, line: String };

    declare readonly nameValue: string;
    declare readonly lineValue: string;
    private coach!: Coach;
    private greeted = false;

    connect(): void {
        this.coach = new Coach(this.element);
        // The page is morphed back after a form: Michel does not greet twice in a row.
        if (this.greeted) return;
        this.greeted = true;
        this.coach.say(this.lineValue || greeting(new Date().getHours(), this.nameValue));
    }

    /** Tapping Michel: another tip. */
    next(): void {
        this.coach.say(tip());
    }
}
