/** The little sounds and vibrations of the boards. */
export type Cue = 'move' | 'capture' | 'check' | 'castle' | 'success' | 'error' | 'notify' | 'end' | 'tick';

export interface Feedback {
    play(cue: Cue): void;
}
