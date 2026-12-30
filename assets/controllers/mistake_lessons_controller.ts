import { Controller } from '@hotwired/stimulus';
import { getJson, postJson } from '../chess/ui/http.ts';
import { refreshPage } from '../chess/ui/freshness.ts';
import { Again, type Served } from '../chess/domain/coach/Again.ts';

/**
 * The list of « Mes erreurs » is sorted by what each of them teaches. Those kept before that was are read here, once, as their
 * review would (domain/coach/Again.ts), with the lines it kept: no engine. Then the list is shown again, sorted.
 */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static values = { url: String };

    declare readonly urlValue: string;

    connect(): void {
        // Not on the picture Turbo shows while the page itself comes.
        if (!document.documentElement.hasAttribute('data-turbo-preview')) void this.name().catch(() => undefined);
    }

    private async name(): Promise<void> {
        const { mistakes } = await getJson<{ mistakes: (Served & { id: number })[] }>(this.urlValue);
        const lessons: Record<number, string> = {};
        for (const mistake of mistakes) {
            // One at a time: the list is there already, and can be scrolled.
            await new Promise((resolve) => setTimeout(resolve));
            if (!this.element.isConnected) return;
            lessons[mistake.id] = lessonIn(mistake);
        }
        const { named } = await postJson<{ named: number }>(this.urlValue, { lessons });
        if (named && this.element.isConnected) await refreshPage();
    }
}

/** Who reads it does not change what it teaches. */
function lessonIn(mistake: Served): string {
    try {
        return Again.of(mistake, { viewer: null, level: 'debutant' }).lesson ?? 'subtle';
    } catch {
        return 'subtle';
    }
}
