import { describe, expect, it } from 'vitest';
import { canMakePasskey } from '../../assets/chess/infrastructure/PasskeySupport.ts';

const CHROME = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';

describe('canMakePasskey', () => {
    it('trusts the phone’s own browsers', () => {
        expect(canMakePasskey(CHROME, true)).toBe(true);
        expect(canMakePasskey(SAFARI, true)).toBe(true);
        expect(canMakePasskey(CHROME, false)).toBe(false);
    });

    it('does not trust the browsers inside the apps, even with the API', () => {
        for (const agent of [
            'Mozilla/5.0 (Linux; Android 16; Pixel 9; wv) AppleWebKit/537.36 Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36',
            'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/MessengerLiteForiOS;FBAV/500.0]',
            'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 360.0',
            'HortusChess; Hotwire Native Android; Turbo Native Android',
        ]) {
            expect(canMakePasskey(agent, true)).toBe(false);
        }
    });
});
