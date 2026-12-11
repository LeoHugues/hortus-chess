// @hotwired/turbo ships no types: the little the controllers use.
declare module '@hotwired/turbo' {
    export function visit(location: string, options?: { action?: 'advance' | 'replace' }): void;
}
