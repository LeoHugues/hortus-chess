import type { CoachName } from '../domain/coach/Voice.ts';
import type { BoardSettings } from './BoardView.ts';
import { WebFeedback } from '../infrastructure/WebFeedback.ts';
import type { Feedback } from '../ports/Feedback.ts';

/**
 * What every page knows about the player, from the layout (<meta name="player-settings">,
 * App\Settings\Settings::of): their board preferences, sounds and vibrations.
 */
export interface PlayerSettings extends BoardSettings {
    /** Who speaks to them (App\Settings\Settings::COACHES). */
    coach: CoachName;
    board: string;
    pieces: string;
    table: string;
    sound: boolean;
    haptics: boolean;
    confirmResign: boolean;
    zen: boolean;
}

export function playerSettings(): PlayerSettings {
    const raw = document.querySelector<HTMLMetaElement>('meta[name="player-settings"]')?.content;
    const defaults: PlayerSettings = { coach: 'michel', board: 'hortus', pieces: 'hortus', table: 'hortus', coordinates: true, legalMoves: true, lastMove: true, animation: true, autoQueen: false, premove: true, effects: 'classique', sound: true, haptics: true, confirmResign: true, zen: false };
    try {
        return { ...defaults, ...(raw ? (JSON.parse(raw) as Partial<PlayerSettings>) : {}) };
    } catch {
        return defaults;
    }
}

let shared: { key: string; feedback: Feedback } | null = null;

/** The sounds and vibrations, as the player set them (read again when the settings change). */
export function feedback(): Feedback {
    const settings = playerSettings();
    const key = `${settings.sound}/${settings.haptics}`;
    if (!shared || shared.key !== key) {
        shared = { key, feedback: new WebFeedback({ sound: settings.sound, haptics: settings.haptics }) };
    }
    return shared.feedback;
}

/** The sound of a move, from chess.js's flags. */
export function moveCue(move: { flags: string; san: string }): 'move' | 'capture' | 'check' | 'castle' {
    if (move.san.includes('+') || move.san.includes('#')) return 'check';
    if (move.flags.includes('c') || move.flags.includes('e')) return 'capture';
    if (move.flags.includes('k') || move.flags.includes('q')) return 'castle';
    return 'move';
}
