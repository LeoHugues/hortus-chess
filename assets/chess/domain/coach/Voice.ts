import type { Role, Side } from '../board/Position.ts';
import type { Color } from '../types.ts';
import type { Level } from './Pedagogy.ts';
import type { Actor } from './Scene.ts';
import type { InsightTone } from './Shapes.ts';
import type { Toll } from './Toll.ts';

/**
 * How Michel speaks: to the player (« ton fou », « tu menaces »), of the opponent in the third person (« son cavalier »,
 * « il reprend »); on a board that is nobody's, of « les Blancs » and « les Noirs ». The names of the pieces and of the
 * moves, the French way (Fxf6), for the sentences of Words.ts and MistakeWords.ts.
 */
export interface Voice {
    /** The player who reads, or null on a board that is nobody's. */
    viewer: Color | null;
    level: Level;
}

export const NOUN: Readonly<Record<Role, string>> = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
export const PLURAL: Readonly<Record<Role, string>> = { p: 'pions', n: 'cavaliers', b: 'fous', r: 'tours', q: 'dames', k: 'rois' };
export const FEMININE: ReadonlySet<Role> = new Set<Role>(['r', 'q']);

const FRENCH: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
/** A move written with French letters (Fxe5, Cf3), as on the score sheet. */
export function frenchMove(san: string): string {
    return san.replace(/[KQRBN]/g, (letter) => FRENCH[letter] ?? letter);
}

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
export const toneTag = (kind: InsightTone, text: string): string => `<b class="tone-${kind}">${text}</b>`;
export const move = (san: string): string => `<strong>${frenchMove(san)}</strong>`;
export const list = (items: readonly string[]): string => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`);

const sideColor = (side: Side): Color => (side === 'w' ? 'white' : 'black');

export const isMine = (side: Side, voice: Voice): boolean => voice.viewer !== null && sideColor(side) === voice.viewer;

/** « ton », « sa », « le »: the word before a piece. */
export function determiner(piece: Pick<Actor, 'role' | 'side'>, voice: Voice): string {
    const feminine = FEMININE.has(piece.role);
    if (voice.viewer === null) return feminine ? 'la' : 'le';
    return isMine(piece.side, voice) ? (feminine ? 'ta' : 'ton') : feminine ? 'sa' : 'son';
}

/** « ton fou e2 », « sa dame », « le pion f7 ». */
export function nameOf(piece: Actor, voice: Voice, withSquare = true): string {
    const where = withSquare && piece.role !== 'q' && piece.role !== 'k' ? ` ${piece.square}` : '';
    return `${determiner(piece, voice)} ${NOUN[piece.role]}${where}`;
}

/** The subject for a side, and its verb: « tu menaces », « il menace », « les Blancs menacent ». */
export function says(side: Side, voice: Voice, verbs: { tu: string; il: string; ils: string }): string {
    if (voice.viewer === null) return `${side === 'w' ? 'les Blancs' : 'les Noirs'} ${verbs.ils}`;
    return isMine(side, voice) ? `tu ${verbs.tu}` : `il ${verbs.il}`;
}

/** « un pion », « une pièce »: what a gain of material amounts to, when the pieces do not tell it. */
export function gainText(gain: number): string {
    if (gain >= 9) return 'énormément de matériel';
    if (gain >= 6) return 'plus d’une tour';
    if (gain === 5) return 'une tour';
    if (gain === 4) return 'une pièce et un pion';
    if (gain >= 3) return 'une pièce';
    if (gain >= 2) return 'deux pions';
    return 'un pion';
}

const ONE: Readonly<Record<Role, string>> = { q: 'la dame', r: 'une tour', b: 'un fou', n: 'un cavalier', p: 'un pion', k: 'le roi' };
const MANY: Readonly<Record<Role, string>> = { q: 'les dames', r: 'tours', b: 'fous', n: 'cavaliers', p: 'pions', k: 'rois' };
export const NUMBER: readonly string[] = ['', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit'];
const ORDER: readonly Role[] = ['q', 'r', 'b', 'n', 'p'];

/** « la dame et un cavalier », « deux pions »: pieces taken, the most valuable first. */
export function piecesText(roles: readonly Role[]): string {
    return list(ORDER.flatMap((role) => {
        const count = roles.filter((r) => r === role).length;
        if (!count) return [];
        return [count === 1 ? ONE[role] : role === 'q' ? MANY.q : `${NUMBER[count] ?? count} ${MANY[role]}`];
    }));
}

/** Past this many pieces, nobody counts any more. */
const COUNTED = 4;

/** What is won, in pieces: « la dame contre un cavalier »; by its value after a promotion, or a long line. */
export function winText(toll: Toll | null | undefined, gain: number): string {
    if (!toll?.won.length || toll.won.length + toll.lost.length > COUNTED) return gainText(gain);
    return `${piecesText(toll.won)}${toll.lost.length ? ` contre ${piecesText(toll.lost)}` : ''}`;
}

/** What a side gives: « ta dame », « un pion », « deux pièces », « ta dame et un pion ». `twin`: one of two alike, « un fou ». */
export function givenText(roles: readonly Role[], side: Side, voice: Voice, twin = false): string {
    const own = (role: Role) => `${determiner({ role, side }, voice)} ${NOUN[role]}`;
    if (roles.length === 1 && roles[0] !== 'p' && !twin) return own(roles[0]!);
    if (roles.length === 2 && roles.every((r) => r === 'n' || r === 'b')) return 'deux pièces';
    return piecesText(roles).replace(/^la dame/, own('q'));
}

/** What is lost, in pieces: « ta dame contre un cavalier ». */
export function lossText(toll: Toll | null | undefined, gain: number, side: Side, voice: Voice): string {
    if (!toll?.lost.length || toll.won.length + toll.lost.length > COUNTED) return gainText(gain);
    return `${givenText(toll.lost, side, voice)}${toll.won.length ? ` contre ${piecesText(toll.won)}` : ''}`;
}
