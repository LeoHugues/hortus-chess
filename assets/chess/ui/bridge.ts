import '@hotwired/hotwire-native-bridge';

/**
 * Talking to the Android app's bridge from a page's ordinary controller. A BridgeComponent controller only
 * loads when the app announces its component (in the user agent): for a page that must also work in a
 * browser or with an older app (the screen kept on, « Retour »), the controller is an ordinary one and asks
 * here whether the app knows the component.
 */
interface Bridge {
    send(message: { component: string; event: string; data: Record<string, unknown> }): string | null;
}

/** The app on this phone knows the component (it lists them in its user agent, as Hotwire Native does). */
export function nativeSupports(component: string): boolean {
    const listed = navigator.userAgent.match(/bridge-components: \[(.*?)\]/);
    return listed ? (listed[1] ?? '').split(' ').includes(component) : false;
}

/** A message to the app's component (sent once the bridge is ready). */
export function sendNative(component: string, event: string, data: Record<string, unknown> = {}): void {
    const bridge = (window as unknown as { HotwireNative?: { web?: Bridge } }).HotwireNative?.web;
    bridge?.send({ component, event, data: { ...data, metadata: { url: window.location.href } } });
}

/** In the Android app (any version), where the WebView's history is not the screens'. */
export function isNativeApp(): boolean {
    return navigator.userAgent.includes('Hotwire Native');
}
