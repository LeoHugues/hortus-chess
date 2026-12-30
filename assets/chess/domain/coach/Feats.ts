import { type Side, VALUE } from '../board/Position.ts';
import type { MoveClass } from '../Review.ts';
import type { Color } from '../types.ts';
import { contextAt } from './Commentary.ts';
import { type Idea, reason, type PlyInput } from './Reasoning.ts';
import type { Theme } from './Tagger.ts';
import { THEME_NAMES } from './Words.ts';

/**
 * The player's fine moves, found in the review: a fork that won, a pin, the capture of a defender, the
 * quality won, a mate with a name. Each is a mention in the report, and a few XP
 * (App\Progress\Rewarder, « review_feat »): a beginner sees what they did well, by its name.
 */
export type FeatCode = Theme | 'exchange';

export interface Feat {
    /** The move (its index from 0). */
    ply: number;
    code: FeatCode;
    label: string;
}

/** The codes the server accepts (App\Review\ReviewRecorder::FEATS). */
export const FEAT_CODES: readonly FeatCode[] = [
    'fork', 'pin', 'skewer', 'capturingDefender', 'discoveredAttack', 'doubleCheck', 'deflection', 'attraction', 'trappedPiece',
    'xRayAttack', 'intermezzo', 'interference', 'clearance', 'sacrifice', 'promotion', 'underPromotion', 'exchange',
    'smotheredMate', 'backRankMate', 'anastasiaMate', 'arabianMate', 'hookMate', 'bodenMate', 'doubleBishopMate', 'dovetailMate',
];

/** At most this many mentions a game: the best ones. */
export const MAX_FEATS = 5;

const GOOD: readonly MoveClass[] = ['great', 'best', 'excellent', 'good', 'book', 'forced'];

export function featLabel(code: FeatCode): string {
    return code === 'exchange' ? 'Gain de la qualité' : THEME_NAMES[code];
}

/** The player's fine moves, one mention per kind, in the order they were played. */
export function featsOf(plies: readonly PlyInput[], player: Color, ideasAt: (index: number) => Idea[] = (i) => reason(contextAt(plies, i))): Feat[] {
    const me: Side = player === 'white' ? 'w' : 'b';
    const found = new Map<FeatCode, Feat>();
    plies.forEach((ply, i) => {
        if ((ply.fen.split(' ')[1] === 'b' ? 'b' : 'w') !== me || !GOOD.includes(ply.class ?? 'good')) return;
        for (const idea of ideasAt(i)) {
            let code: FeatCode | null = null;
            if (idea.kind === 'mate' && idea.theme) code = idea.theme;
            else if (idea.kind === 'tactic' && idea.by === me && idea.theme && (idea.gain ?? 0) >= 2) code = idea.theme;
            else if (idea.kind === 'wins' && idea.detail === 'exchange') code = 'exchange';
            // Pinned to its king by a piece worth less, it is as good as lost.
            else if (idea.kind === 'pins' && idea.detail === 'absolute' && VALUE[idea.actors[1]!.role] > VALUE[idea.actors[0]!.role]) code = 'pin';
            if (code && FEAT_CODES.includes(code) && !found.has(code)) found.set(code, { ply: i, code, label: featLabel(code) });
        }
    });
    return [...found.values()].sort((a, b) => a.ply - b.ply).slice(0, MAX_FEATS);
}
