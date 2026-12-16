import { Controller } from '@hotwired/stimulus';

/** Where a value stands across the plot and down it (in %, null for a column), its day, and what it says. */
type Point = [x: number, y: number | null, title: string, text: string];

/**
 * The values of a chart under the finger or the mouse (templates/_ui/chart.html.twig, results_chart.html.twig):
 * the nearest one lights up, and says its day. A finger slides sideways to go through them, the page still
 * scrolls under it; lifted, the last value stays until another touch elsewhere.
 */
export default class extends Controller<HTMLElement> {
    static targets = ['cursor', 'dot', 'tip', 'column'];
    static values = { points: Array };

    declare readonly cursorTarget: HTMLElement;
    declare readonly hasCursorTarget: boolean;
    declare readonly dotTarget: HTMLElement;
    declare readonly hasDotTarget: boolean;
    declare readonly tipTarget: HTMLElement;
    declare readonly hasTipTarget: boolean;
    declare readonly columnTargets: HTMLElement[];
    declare readonly pointsValue: Point[];

    private shown = -1;

    connect(): void {
        document.addEventListener('pointerdown', this.elsewhere);
    }

    disconnect(): void {
        document.removeEventListener('pointerdown', this.elsewhere);
        this.hide();
    }

    /** Other figures under the same plot (the page morphed): what was read is gone. */
    pointsValueChanged(): void {
        this.hide();
    }

    read(event: PointerEvent): void {
        const { left, width } = this.element.getBoundingClientRect();
        this.show(nearest(this.pointsValue, ((event.clientX - left) / width) * 100));
    }

    leave(event: PointerEvent): void {
        if (event.pointerType === 'mouse') this.hide();
    }

    private readonly elsewhere = (event: PointerEvent): void => {
        if (!this.element.contains(event.target as Node)) this.hide();
    };

    private show(index: number): void {
        const point = this.pointsValue[index];
        if (index === this.shown || !point) return;
        this.shown = index;
        const [x, y, title, text] = point;
        const value = document.createElement('strong');
        value.textContent = text;
        this.tipTarget.replaceChildren(value, title);
        // Along the plot, never past its ends.
        this.tipTarget.style.left = `${x}%`;
        this.tipTarget.style.transform = `translateX(-${x}%)`;
        this.tipTarget.hidden = false;
        if (this.hasCursorTarget) {
            this.cursorTarget.style.left = `${x}%`;
            this.cursorTarget.hidden = false;
        }
        if (this.hasDotTarget) {
            this.dotTarget.style.left = `${x}%`;
            this.dotTarget.style.top = `${y ?? 0}%`;
            this.dotTarget.hidden = false;
        }
        this.columnTargets.forEach((column, i) => column.classList.toggle('is-on', i === index));
        this.element.classList.add('is-read');
    }

    private hide(): void {
        this.shown = -1;
        if (this.hasTipTarget) this.tipTarget.hidden = true;
        if (this.hasCursorTarget) this.cursorTarget.hidden = true;
        if (this.hasDotTarget) this.dotTarget.hidden = true;
        this.columnTargets.forEach((column) => column.classList.remove('is-on'));
        this.element.classList.remove('is-read');
    }
}

function nearest(points: Point[], x: number): number {
    let best = 0;
    points.forEach((point, i) => {
        if (Math.abs(point[0] - x) < Math.abs((points[best]?.[0] ?? 0) - x)) best = i;
    });
    return best;
}
