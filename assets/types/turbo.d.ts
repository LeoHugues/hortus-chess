// @hotwired/turbo ships no types: the little the app uses.
declare module '@hotwired/turbo' {
    export function visit(location: string, options?: { action?: 'advance' | 'replace' }): void;

    /** The pages kept for « Retour ». */
    export const cache: { clear(): void };

    interface Snapshot {
        readonly element: Element;
    }

    export const PageSnapshot: { fromHTMLString(html: string): Snapshot };

    export const session: {
        readonly navigator: { readonly currentVisit?: { readonly location: URL; readonly action: 'advance' | 'replace' | 'restore' } };
        readonly view: { renderPage(snapshot: Snapshot, isPreview?: boolean, willRender?: boolean): Promise<void> };
    };
}
