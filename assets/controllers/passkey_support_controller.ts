import { Controller } from '@hotwired/stimulus';
import { canMakePasskey } from '../chess/infrastructure/PasskeySupport.ts';

/**
 * The invitation, opened where no passkey can be made (the browser built into a messaging app): how to open
 * it in the phone's browser, instead of a sign-up that could not be finished.
 */
export default class extends Controller<HTMLElement> {
    static targets = ['supported', 'unsupported'];

    declare readonly supportedTargets: HTMLElement[];
    declare readonly unsupportedTargets: HTMLElement[];

    connect(): void {
        const supported = canMakePasskey(navigator.userAgent, 'PublicKeyCredential' in window);
        for (const element of this.supportedTargets) element.hidden = !supported;
        for (const element of this.unsupportedTargets) element.hidden = supported;
    }
}
