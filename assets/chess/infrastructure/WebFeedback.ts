import type { Cue, Feedback } from '../ports/Feedback.ts';

/**
 * Sounds synthesised with Web Audio (no files to load) and vibrations: the phone's own through the
 * Hotwire Native bridge when in the app (see haptics_controller), navigator.vibrate otherwise.
 */
const TONES: Record<Cue, Array<[number, number, number]>> = {
    // [frequency Hz, start s, duration s]
    move: [[520, 0, 0.05]],
    capture: [[300, 0, 0.06], [220, 0.03, 0.08]],
    check: [[660, 0, 0.07], [880, 0.07, 0.09]],
    castle: [[520, 0, 0.05], [440, 0.08, 0.05]],
    success: [[523, 0, 0.09], [659, 0.09, 0.09], [784, 0.18, 0.16]],
    error: [[220, 0, 0.12], [185, 0.1, 0.16]],
    notify: [[784, 0, 0.08], [988, 0.1, 0.12]],
    end: [[392, 0, 0.12], [523, 0.12, 0.2]],
    tick: [[1200, 0, 0.02]],
};

const VIBRATIONS: Partial<Record<Cue, number | number[]>> = {
    move: 8,
    capture: 14,
    check: [12, 40, 12],
    success: [10, 50, 20],
    error: [30, 40, 30],
    end: 40,
};

export class WebFeedback implements Feedback {
    private context: AudioContext | null = null;

    constructor(private readonly options: { sound: boolean; haptics: boolean }) {}

    play(cue: Cue): void {
        if (this.options.sound) this.sound(cue);
        if (this.options.haptics) {
            const pattern = VIBRATIONS[cue];
            if (pattern !== undefined) {
                document.dispatchEvent(new CustomEvent('haptic', { detail: { cue, pattern } }));
            }
        }
    }

    private sound(cue: Cue): void {
        try {
            this.context ??= new AudioContext();
            const ctx = this.context;
            const now = ctx.currentTime;
            for (const [frequency, start, duration] of TONES[cue]) {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = cue === 'capture' || cue === 'error' ? 'triangle' : 'sine';
                osc.frequency.value = frequency;
                gain.gain.setValueAtTime(0.0001, now + start);
                gain.gain.exponentialRampToValueAtTime(0.18, now + start + 0.01);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
                osc.connect(gain).connect(ctx.destination);
                osc.start(now + start);
                osc.stop(now + start + duration + 0.02);
            }
        } catch {
            // No audio (autoplay policy before the first tap): silence is fine.
        }
    }
}
