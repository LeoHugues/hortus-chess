import type { Role, Side } from '../board/Position.ts';
import type { Color } from '../types.ts';
import type { Level } from './Pedagogy.ts';
import type { Actor } from './Scene.ts';
import type { InsightTone } from './Shapes.ts';
import type { Theme } from './Tagger.ts';
import type { Toll } from './Toll.ts';

/**
 * The two coaches (App\Settings\Settings::COACHES). Michel reassures and tells; Véra asks, then answers, in short sentences,
 * with a sober word when it is well done. What they say of a move is the same, and what they draw; only the words change.
 */
export type CoachName = 'michel' | 'vera';
export const COACHES: readonly CoachName[] = ['michel', 'vera'];

/** What each of them says: there is no third coach without words for everything. */
export type Each<T> = Readonly<Record<CoachName, T>>;

/**
 * How a coach speaks: to the player (« ton fou », « tu menaces »), of the opponent in the third person (« son cavalier »,
 * « il reprend »); on a board that is nobody's, of « les Blancs » and « les Noirs ». The names of the pieces and of the
 * moves, the French way (Fxf6), for the sentences of Words.ts and MistakeWords.ts.
 */
export interface Voice {
    /** The player who reads, or null on a board that is nobody's. */
    viewer: Color | null;
    level: Level;
    /** On a board that is nobody's: the side the colours take, the one that has just moved. */
    stands?: Side;
    /** Who speaks: Michel, unless told otherwise. */
    coach?: CoachName | undefined;
    /** Not in the same words from one game to the next (Variants.ts); left out, in those he has always had. */
    varied?: boolean | undefined;
}

export const speaking = ({ coach = 'michel' }: Pick<Voice, 'coach'>): CoachName => coach;

/** The same thing in the words of each, side by side: `say('Que menace-t-il ?', 'Que veut-il ?')`. */
export const speaker = (voice: Pick<Voice, 'coach'>) => <T>(michel: T, vera: T): T => (speaking(voice) === 'vera' ? vera : michel);

export const NOUN: Readonly<Record<Role, string>> = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
export const PLURAL: Readonly<Record<Role, string>> = { p: 'pions', n: 'cavaliers', b: 'fous', r: 'tours', q: 'dames', k: 'rois' };
export const FEMININE: ReadonlySet<Role> = new Set<Role>(['r', 'q']);

const isFeminine = ({ role }: Pick<Actor, 'role'>): boolean => FEMININE.has(role);
/** « attaqué », « attaquée ». */
export const agreed = (piece: Pick<Actor, 'role'>, word: string): string => (isFeminine(piece) ? `${word}e` : word);
/** « un fou », « une tour ». */
export const one = (piece: Pick<Actor, 'role'>): string => `${isFeminine(piece) ? 'une' : 'un'} ${NOUN[piece.role]}`;
/** « ce fou », « cette tour ». */
export const that = (piece: Pick<Actor, 'role'>): string => `${isFeminine(piece) ? 'cette' : 'ce'} ${NOUN[piece.role]}`;
/** « le prend », « la prend »; « le fou », « la tour ». */
export const it = (piece: Pick<Actor, 'role'>): string => (isFeminine(piece) ? 'la' : 'le');
/** « il », « elle ». */
export const he = (piece: Pick<Actor, 'role'>): string => (isFeminine(piece) ? 'elle' : 'il');
/** « ton fou »: without its square. */
export const own = (piece: Pick<Actor, 'role' | 'side'>, voice: Voice): string => `${determiner(piece, voice)} ${NOUN[piece.role]}`;

/** « attaqué deux fois et défendu une seule fois ». */
export const times = (n: number): string => (n === 1 ? 'une seule fois' : `${NUMBER[n] ?? n} fois`);

/** The names Lichess gives its themes in French. */
export const THEME_NAMES: Record<Theme, string> = {
    mate: 'Mat', mateIn1: 'Mat en 1', mateIn2: 'Mat en 2', mateIn3: 'Mat en 3', mateIn4: 'Mat en 4', mateIn5: 'Mat en 5 ou plus',
    smotheredMate: 'Mat étouffé', backRankMate: 'Mat du couloir', anastasiaMate: 'Mat d’Anastasia', hookMate: 'Mat du crochet', arabianMate: 'Mat arabe',
    bodenMate: 'Mat de Boden', doubleBishopMate: 'Mat des deux fous', dovetailMate: 'Mat de la queue d’aronde',
    attraction: 'Attraction', deflection: 'Déviation', overloading: 'Surcharge', advancedPawn: 'Pion avancé', doubleCheck: 'Échec double', quietMove: 'Coup tranquille',
    defensiveMove: 'Coup défensif', sacrifice: 'Sacrifice', xRayAttack: 'Attaque aux rayons X', fork: 'Fourchette', hangingPiece: 'Pièce en prise', trappedPiece: 'Pièce piégée',
    discoveredAttack: 'Attaque à la découverte', exposedKing: 'Roi exposé', skewer: 'Enfilade', collinearMove: 'Coup sur la ligne', interference: 'Interférence',
    intermezzo: 'Coup intermédiaire', pin: 'Clouage', attackingF2F7: 'Attaque sur f2 ou f7', clearance: 'Dégagement', enPassant: 'Prise en passant', castling: 'Roque',
    promotion: 'Promotion', underPromotion: 'Sous-promotion', capturingDefender: 'Élimination du défenseur', pawnEndgame: 'Finale de pions', queenEndgame: 'Finale de dames',
    rookEndgame: 'Finale de tours', bishopEndgame: 'Finale de fous', knightEndgame: 'Finale de cavaliers', queenRookEndgame: 'Finale dame et tour',
    kingsideAttack: 'Attaque à l’aile roi', queensideAttack: 'Attaque à l’aile dame',
};

const FRENCH: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
/** A move written with French letters (Fxe5, Cf3), as on the score sheet. */
export function frenchMove(san: string): string {
    return san.replace(/[KQRBN]/g, (letter) => FRENCH[letter] ?? letter);
}

/** A move out of its place on the score sheet: « …Txd7 » for one of Black's. */
export const aside = (san: string, side: Side): string => `${side === 'b' ? '…' : ''}${frenchMove(san)}`;

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
/** A clause that starts a sentence. Its first letter may come after the tag of a word in colour; a move keeps its own (« c5 attaque… »). */
export const starting = (clause: string): string => clause.replace(/^(<b [^>]+>)?(\p{L})/u, (_, tag: string | undefined, first: string) => (tag ?? '') + first.toUpperCase());
export const toneTag = (kind: InsightTone, text: string): string => `<b class="tone-${kind}">${text}</b>`;
export const move = (san: string): string => `<strong>${frenchMove(san)}</strong>`;
/** The words that matter, in the colour of the side that strikes. */
export const key = (text: string, by: Side, voice: Voice): string => toneTag(toneFor(by, voice), text);
export const list = (items: readonly string[]): string => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`);

const sideColor = (side: Side): Color => (side === 'w' ? 'white' : 'black');

/** A move won, or lost: a beginner counts moves; beyond, one speaks of time. */
export const oneMove = ({ level }: Voice): string => (level === 'debutant' ? 'un coup' : 'un temps');

export const isMine = (side: Side, voice: Voice): boolean => voice.viewer !== null && sideColor(side) === voice.viewer;

/** The colour of what a side does (Shapes.ts): an idea for the one who reads, a danger when it is the opponent's. */
export function toneFor(side: Side, voice: Voice): InsightTone {
    const ours = voice.viewer === null ? side === (voice.stands ?? side) : isMine(side, voice);
    return ours ? 'idea' : 'threat';
}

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

/** The same, asked: « peux-tu », « peut-il », « les Blancs peuvent-ils ». */
export function asks(side: Side, voice: Voice, verbs: { tu: string; il: string; ils: string }): string {
    if (voice.viewer === null) return `${side === 'w' ? 'les Blancs' : 'les Noirs'} ${verbs.ils}`;
    return isMine(side, voice) ? verbs.tu : verbs.il;
}

/** « que veut-il ? »: what Véra asks of every move of his; of one's own threats, « quelle est ta menace ? ». */
export const wants = (side: Side, voice: Voice): string =>
    (voice.viewer === null ? `que veulent ${side === 'w' ? 'les Blancs' : 'les Noirs'} ?` : isMine(side, voice) ? 'quelle est ta menace ?' : 'que veut-il ?');

/** A clause supposed: « si tu reprends », « s’il reprend », « si les Blancs reprennent ». */
export const supposing = (clause: string): string => (clause.startsWith('il ') ? `s’${clause}` : `si ${clause}`);
/** What comes of it: « s’il reprend (gxf6), Fxg4 prend son fou ». Véra asks: « il reprend (gxf6) ? Fxg4 prend son fou ». */
export const given = (condition: string, next: string, voice: Voice): string =>
    speaker(voice)(`${condition}, ${next}`, `${condition.replace(/^(?:si |s’)/, '').replace(/^même (?=s)/, 'et ')} ? ${starting(next)}`);

/** What a side may answer: « sur g6 »; a beginner would look for the square: « si tu joues g6 ». */
export function onto(san: string, side: Side, voice: Voice, past = false): string {
    if (voice.level !== 'debutant') return `sur ${move(san)}`;
    return `${supposing(says(side, voice, past ? { tu: 'jouais', il: 'jouait', ils: 'jouaient' } : { tu: 'joues', il: 'joue', ils: 'jouent' }))} ${move(san)}`;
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
