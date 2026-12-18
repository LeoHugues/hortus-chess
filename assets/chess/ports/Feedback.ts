/**
 * The little sounds and vibrations of the app. The board's cues (a move, a capture, a check…) and the
 * interface's (a tap on a button, a choice in a list, a switch, a success, an error).
 */
export type Cue = 'move' | 'capture' | 'check' | 'castle' | 'success' | 'error' | 'notify' | 'end' | 'tick' | 'select' | 'toggle' | 'warning' | 'heavy' | 'illegal';

export interface Feedback {
    play(cue: Cue): void;
}
