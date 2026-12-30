import type { Cue, Feedback } from '../ports/Feedback.ts';

/**
 * Sounds synthesised with Web Audio (no files to load) and vibrations: the phone's own through the
 * Hotwire Native bridge when in the app (see haptics_controller), navigator.vibrate otherwise.
 *
 * One sound and one vibration at a time, whatever the pages ask for: of the cues given at once, the one that
 * matters most is heard, and the ones that follow on its heels are dropped.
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
    select: [[880, 0, 0.025]],
    toggle: [[700, 0, 0.03]],
    warning: [[440, 0, 0.08], [440, 0.12, 0.08]],
    heavy: [[180, 0, 0.12]],
    // A move refused: a dull, short « non », two low knocks.
    illegal: [[196, 0, 0.07], [147, 0.08, 0.11]],
};

/** The interface's own cues make no sound: only the board, the results and the celebrations are heard. */
const SILENT: ReadonlySet<Cue> = new Set(['tick', 'select', 'toggle']);

const VIBRATIONS: Partial<Record<Cue, number | number[]>> = {
    move: 8,
    capture: 14,
    check: [12, 40, 12],
    success: [10, 50, 20],
    error: [30, 40, 30],
    end: 40,
    tick: 6,
    select: 8,
    toggle: 10,
    warning: [20, 60, 20],
    heavy: 30,
    notify: [10, 40, 10],
    illegal: [22, 50, 22],
};

/** The phone's own vibration for a cue it does not know (android/…/HapticsComponent.kt): the closest one. */
const NATIVE_CUE: Partial<Record<Cue, Cue>> = { illegal: 'warning' };

/** What matters most when several things happen at once: a result, then what calls for the player, then the move. */
const WEIGHT: Record<Cue, number> = {
    success: 6, error: 6, end: 6,
    notify: 5, warning: 5, heavy: 5, illegal: 5,
    check: 4,
    capture: 3, castle: 3,
    move: 2,
    toggle: 1, select: 1,
    tick: 0,
};

/** Two cues closer than that (in ms) are one to the hand and the ear. */
const GAP = 60;
/** A sound that could not start within that (in ms) has had its time. */
const LATE = 150;

export class WebFeedback implements Feedback {
    private context: AudioContext | null = null;
    /** What was asked for in this same turn of the page: settled at its end. */
    private asked: Cue | null = null;
    private last: { cue: Cue; at: number } | null = null;

    constructor(private readonly options: { sound: boolean; haptics: boolean }) {}

    play(cue: Cue): void {
        if (this.asked === null) queueMicrotask(() => this.settle());
        if (this.asked === null || WEIGHT[cue] > WEIGHT[this.asked]) this.asked = cue;
    }

    private settle(): void {
        const cue = this.asked;
        this.asked = null;
        if (cue === null) return;
        const at = performance.now();
        if (this.last && at - this.last.at < GAP && WEIGHT[cue] <= WEIGHT[this.last.cue]) return;
        this.last = { cue, at };
        if (this.options.sound && !SILENT.has(cue)) this.sound(cue);
        if (this.options.haptics) {
            const pattern = VIBRATIONS[cue];
            if (pattern !== undefined) {
                document.dispatchEvent(new CustomEvent('haptic', { detail: { cue: NATIVE_CUE[cue] ?? cue, pattern } }));
            }
        }
    }

    private sound(cue: Cue): void {
        try {
            const ctx = (this.context ??= new AudioContext());
            if (ctx.state === 'running') {
                ring(ctx, cue);
                return;
            }
            // Asleep (just made, or the app left meanwhile): its time stands still, and what is set to it now would
            // all burst out when it wakes. It is woken first, and what comes too late is not heard.
            const at = performance.now();
            ctx.resume().then(() => {
                if (performance.now() - at < LATE) ring(ctx, cue);
            }, () => undefined);
        } catch {
            // No audio (autoplay policy before the first tap): silence is fine.
        }
    }
}

function ring(ctx: AudioContext, cue: Cue): void {
    const now = ctx.currentTime;
    for (const [frequency, start, duration] of TONES[cue]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = cue === 'illegal' ? 'square' : cue === 'capture' || cue === 'error' ? 'triangle' : 'sine';
        osc.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, now + start);
        gain.gain.exponentialRampToValueAtTime(cue === 'illegal' ? 0.07 : 0.18, now + start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + start);
        osc.stop(now + start + duration + 0.02);
    }
}
