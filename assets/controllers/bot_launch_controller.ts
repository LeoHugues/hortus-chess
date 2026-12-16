import { Controller } from '@hotwired/stimulus';

/**
 * « Contre un bot » (templates/play/_bots.html.twig): what the disc of the tab bar says it will start (the button it
 * presses, dock_controller.ts): against whom, at which cadence, with which pieces.
 */
export default class extends Controller<HTMLFormElement> {
    static targets = ['go'];

    declare readonly goTarget: HTMLButtonElement;

    connect(): void {
        this.sync();
    }

    sync(): void {
        const words = (element: Element | null | undefined): string => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
        const checked = (name: string): HTMLInputElement | null => this.element.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`);
        const bot = checked('bot');
        const lichess = bot?.value === 'lichess';
        const name = words(bot?.closest('label')?.querySelector('.font-bold'));
        const level = lichess ? checked('niveau')?.value : '';
        const clock = lichess ? words(checked('cadence_lichess')?.closest('label')) : (checked('cadence')?.value ? words(checked('cadence')?.closest('label')) : 'sans pendule');
        const color = words(checked('couleur')?.closest('label')).toLowerCase();
        this.goTarget.dataset.dockTitle = name ? `Contre ${name}${level ? ` · niveau ${level}` : ''}` : 'Contre un bot';
        this.goTarget.dataset.dockDetail = [clock, color === 'au hasard' ? 'couleur au hasard' : color].filter(Boolean).join(' · ');
    }
}
