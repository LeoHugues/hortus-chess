import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebFeedback } from '../../assets/chess/infrastructure/WebFeedback.ts';

describe('The sounds and vibrations', () => {
    let vibrations: string[];
    /** The first note of each sound heard. */
    let sounds: number[];
    let audio: { state: string; wake: () => void };
    let feedback: WebFeedback;
    const pause = (ms: number) => vi.advanceTimersByTimeAsync(ms);

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] });
        const page = new EventTarget();
        vibrations = [];
        sounds = [];
        page.addEventListener('haptic', (event) => vibrations.push((event as CustomEvent<{ cue: string }>).detail.cue));
        vi.stubGlobal('document', page);
        audio = { state: 'running', wake: () => undefined };
        vi.stubGlobal('AudioContext', class {
            currentTime = 0;
            get state() {
                return audio.state;
            }
            resume = () => new Promise<void>((resolve) => (audio.wake = () => {
                audio.state = 'running';
                resolve();
            }));
            createOscillator = () => {
                const node = { type: '', frequency: { value: 0 }, connect: (to: unknown) => to, start: (when: number) => void (when === 0 && sounds.push(node.frequency.value)), stop: () => undefined };
                return node;
            };
            createGain = () => ({ gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined }, connect: (to: unknown) => to });
        });
        feedback = new WebFeedback({ sound: true, haptics: true });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('are one when many are asked for at once', async () => {
        for (let i = 0; i < 80; i++) feedback.play('move');
        await pause(0);
        expect(vibrations).toEqual(['move']);
        expect(sounds).toHaveLength(1);
    });

    it('are those of what matters most', async () => {
        feedback.play('capture');
        feedback.play('notify');
        feedback.play('check');
        await pause(0);
        expect(vibrations).toEqual(['notify']);
        await pause(500);
        feedback.play('move');
        feedback.play('success');
        await pause(0);
        expect(vibrations).toEqual(['notify', 'success']);
    });

    it('do not tread on each other’s heels, unless something greater happens', async () => {
        feedback.play('move');
        await pause(20);
        feedback.play('move');
        await pause(20);
        expect(vibrations).toEqual(['move']);
        feedback.play('check');
        await pause(100);
        feedback.play('move');
        await pause(0);
        expect(vibrations).toEqual(['move', 'check', 'move']);
    });

    it('are not kept for later when the sound is asleep: a phone woken does not shout what it missed', async () => {
        audio.state = 'suspended';
        feedback.play('move');
        await pause(5000);
        audio.wake();
        await pause(0);
        expect(sounds).toEqual([]);
        // Awake at once, as after a tap: heard.
        audio.state = 'suspended';
        feedback.play('capture');
        await pause(20);
        audio.wake();
        await pause(0);
        expect(sounds).toHaveLength(1);
    });

    it('follow the player’s settings', async () => {
        new WebFeedback({ sound: false, haptics: true }).play('move');
        new WebFeedback({ sound: true, haptics: false }).play('capture');
        // The interface's own cues are felt, never heard.
        feedback.play('select');
        await pause(0);
        expect(vibrations).toEqual(['move', 'select']);
        expect(sounds).toHaveLength(1);
    });
});
