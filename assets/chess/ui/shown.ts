/**
 * Whether the page is before the player's eyes: the app in front, the phone unlocked and, in the Android app, its tab
 * the one chosen. Each tab there has its own page, and Android holds them all for visible: the app says which one is
 * shown (`hortus:tab`, android/…/MainActivity.kt).
 */
export function isShown(): boolean {
    return document.visibilityState !== 'hidden' && !isAside();
}

/** On a tab of the Android app that is not the one shown. */
export function isAside(): boolean {
    return (window as unknown as { hortusAside?: boolean }).hortusAside === true;
}

/**
 * Runs something once the page is before the player's eyes, and has been for [beat] milliseconds: the time to see a
 * board before something moves on it. At once when it is shown and no beat is asked. Returns what calls it off.
 */
export function onceShown(then: () => void, beat = 0): () => void {
    if (beat === 0 && isShown()) {
        then();
        return () => undefined;
    }
    let stop: (() => void) | null = null;
    const look = (): void => {
        if (isShown()) {
            stop ??= fromNextFrame(() => {
                callOff();
                then();
            }, beat);
        } else {
            stop?.();
            stop = null;
        }
    };
    const callOff = (): void => {
        stop?.();
        document.removeEventListener('visibilitychange', look);
        document.removeEventListener('hortus:tab', look);
    };
    document.addEventListener('visibilitychange', look);
    document.addEventListener('hortus:tab', look);
    look();
    return callOff;
}

/** Counted from the first frame drawn: a page being turned, or a tab being shown, draws none yet. */
function fromNextFrame(then: () => void, delay: number): () => void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => (timer = setTimeout(then, delay)));
    return () => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
    };
}
