import type { BoardSettings } from './BoardView.ts';
import { WebFeedback } from '../infrastructure/WebFeedback.ts';
import type { Feedback } from '../ports/Feedback.ts';

/**
 * What every page knows about the player, from the layout (<meta name="player-settings">,
 * App\Settings\Settings::of): their board preferences, sounds and vibrations.
 */
export interface PlayerSettings extends BoardSettings {
    board: string;
    sound: boolean;
    haptics: boolean;
    confirmResign: boolean;
    zen: boolean;
}

export function playerSettings(): PlayerSettings {
    const raw = document.querySelector<HTMLMetaElement>('meta[name="player-settings"]')?.content;
    const defaults: PlayerSettings = { board: 'noyer', coordinates: true, legalMoves: true, lastMove: true, animation: true, autoQueen: false, premove: true, sound: true, haptics: true, confirmResign: true, zen: false };
    try {
        return { ...defaults, ...(raw ? (JSON.parse(raw) as Partial<PlayerSettings>) : {}) };
    } catch {
        return defaults;
    }
}

let shared: Feedback | null = null;

export function feedback(): Feedback {
    if (!shared) {
        const settings = playerSettings();
        shared = new WebFeedback({ sound: settings.sound, haptics: settings.haptics });
    }
    return shared;
}

/** The sound of a move, from chess.js's flags. */
export function moveCue(move: { flags: string; san: string }): 'move' | 'capture' | 'check' | 'castle' {
    if (move.san.includes('+') || move.san.includes('#')) return 'check';
    if (move.flags.includes('c') || move.flags.includes('e')) return 'capture';
    if (move.flags.includes('k') || move.flags.includes('q')) return 'castle';
    return 'move';
}
