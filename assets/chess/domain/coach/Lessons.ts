import { fileOf, other, Position, rankOf, type Role, VALUE } from '../board/Position.ts';
import type { Cause } from './Causes.ts';
import type { Blow, Mistake, Remedy } from './Mistake.ts';
import { FINDS, SLIPS, told } from './Rules.ts';
import type { Actor } from './Scene.ts';
import { net, type Toll } from './Toll.ts';
import { agreed, capital, frenchMove, he, it, NOUN, NUMBER, one, own, piecesText, speaker, speaking, that, type Voice } from './Voice.ts';

/**
 * What a stop of the review teaches, in the words of each level: its title before the player has looked (it gives nothing
 * away), its title once he has (the lesson), the title of what to play, the rule to take to the next game.
 *
 * A beginner hears of pieces and of what they do; a club player gets the name of the idea; a strong one, the moves
 * themselves, compared. The lesson is read in the blow itself (Mistake.ts): a piece nobody guards, a piece attacked twice
 * and guarded once, a pawn that takes a queen are three lessons, not one.
 *
 * Each coach has a title for each of them, side by side here, and a rule (Rules.ts): Michel names what happened, Véra asks.
 */

/** What a mistake teaches: the habit that was missing, or the name of the blow that was not seen coming. */
export type Slip = Exclude<Cause, 'chance' | 'double'> | 'loneGuard' | 'fork' | 'discovery' | 'skewer' | 'attack' | 'passer';

/** What there was to find: what a chance teaches, and a fine move too. */
export type Find =
    /** Nothing guards it. */
    | 'loose'
    /** Attacked more often than it is guarded. */
    | 'counted'
    /** Guarded, but worth more than what takes it. */
    | 'cheaper'
    | 'retake'
    /** The guard first. */
    | 'defender'
    | 'fork' | 'discovery' | 'skewer' | 'pin' | 'trap' | 'attack' | 'chase' | 'checks' | 'shelter' | 'promotion' | 'mate'
    /** A check, and the piece falls. */
    | 'checkFirst'
    /** A move that prepares it, and the piece falls. */
    | 'nextMove'
    /** A threat answered. */
    | 'parry'
    | 'castles';

/** What a blow is after: the piece one hears of, the king only when there is nothing else. */
export const preyOf = ({ targets, striker }: Pick<Blow, 'targets' | 'striker'>): Actor => targets.find(({ role }) => role !== 'k') ?? targets[0] ?? striker;

// —— What it teaches ——

const AT_ONCE: ReadonlySet<Blow['motif']> = new Set<Blow['motif']>(['fork', 'discovery', 'skewer']);

function slipOf({ cause, fault, blow }: Pick<Mistake, 'cause' | 'fault' | 'blow'>): Slip {
    if (cause === 'guard') return fault ? 'guard' : 'loneGuard';
    if (cause === 'double') return blow && AT_ONCE.has(blow.motif) ? blow.motif as Slip : 'attack';
    // His pawn gets through; else it is our king that stayed behind.
    if (cause === 'endgame' && blow) return 'passer';
    return cause === 'chance' ? 'subtle' : cause;
}

/** What a mistake teaches, as it is kept from game to game (App\Entity\Mistake): « threat », « chance:fork »; null when it has no name. */
export function lessonOf(mistake: Pick<Mistake, 'cause' | 'fault' | 'blow'>): string | null {
    if (mistake.cause === 'chance') return mistake.blow ? `chance:${findOf(mistake.blow)}` : null;
    return mistake.cause === 'subtle' ? null : slipOf(mistake);
}

export function findOf({ motif, at, prelude, odds, striker, targets: [target] }: Blow): Find {
    if (at >= 2 && prelude?.kind === 'check') return 'checkFirst';
    if (at >= 2 && (motif === 'take' || motif === 'attack' || motif === 'chase')) return 'nextMove';
    if (motif === 'guard') return 'defender';
    if (motif !== 'take') return motif;
    if (!odds?.guards || !target) return 'loose';
    return VALUE[striker.role] < VALUE[target.role] ? 'cheaper' : 'counted';
}

// —— The rules ——

/** The capture that answers the move takes back on its square: the threat is still there. */
const isTakenBack = ({ took, moved, blow }: Mistake): boolean => !!took && blow?.line.moves[0]?.slice(2, 4) === moved.square;

/** Still in the middle, on its own side: it has not castled. */
const isAtHome = ({ square, side }: Actor): boolean => rankOf(square) === (side === 'w' ? 0 : 7) && fileOf(square) >= 2 && fileOf(square) <= 5;

function slipRule(key: Slip, mistake: Mistake, voice: Voice): string {
    const { level } = voice;
    const say = speaker(voice);
    const { blow, uncastled, fault } = mistake;
    const king = blow?.targets.find(({ role }) => role === 'k');
    if (key === 'threat' && level === 'confirme' && isTakenBack(mistake)) return say('Un échange ne répond pas à une menace.', 'L’échange a-t-il réglé sa menace ? Vérifie avant.');
    if (key === 'pinned' && fault === 'unpinned') return level === 'debutant' ? say('Avant de bouger une pièce, regarde ce qu’elle cache.', 'Avant de bouger une pièce : que cache-t-elle ?')
        : say('Avant de bouger une pièce clouée, regarde ce qu’elle découvre.', 'Tu bouges une pièce clouée ? Regarde ce qu’elle découvre.');
    if (key === 'king' && level === 'debutant' && (uncastled || (king && isAtHome(king)))) return say('Un roi resté au centre est la première cible : roque tôt.', 'Ton roi est encore au centre ? Roque avant d’attaquer.');
    if (key === 'time' && level === 'intermediaire' && blow?.striker.role === 'p') return say('Pose tes pièces là où un pion ne peut pas les chasser.', 'Un pion peut-il chasser ta pièce ? Choisis une autre case.');
    return told(SLIPS[speaking(voice)][key].rule, level);
}

export const findRule = (key: Find, voice: Voice): string => told(FINDS[speaking(voice)][key].rule, voice.level);

/** What a mistake teaches: what there was to find when something was there to take, else the habit that was missing. */
export const keyOf = (mistake: Mistake): Slip | Find => (mistake.cause === 'chance' && mistake.blow ? findOf(mistake.blow) : slipOf(mistake));

/** The rule it leaves, the same wherever it is met: at a stop, with what to play, among « Mes erreurs », in a puzzle missed. */
export const ruleOf = (mistake: Mistake, voice: Voice): string => (mistake.cause === 'chance' && mistake.blow ? findRule(findOf(mistake.blow), voice) : slipRule(slipOf(mistake), mistake, voice));

// —— Training ——

/** The puzzles on one idea: their theme, one of Lichess's (App\Puzzle\PuzzleThemes), and what they are called on the button. */
export type Training = readonly [theme: string, name: string];
const HANGING: Training = ['hangingPiece', 'pièces en prise'];
const DEFENDER: Training = ['capturingDefender', 'le défenseur'];
const EXPOSED: Training = ['exposedKing', 'roi exposé'];
const MATES: Training = ['mate', 'les mats'];
/** Those that train what a mistake missed, or did not see coming; none for what no puzzle is about. */
const TRAINING: Readonly<Partial<Record<Slip | Find, Training>>> = {
    enPrise: HANGING, exchange: HANGING, threat: HANGING, attack: HANGING, loose: HANGING, counted: HANGING, cheaper: HANGING, retake: HANGING,
    guard: DEFENDER, loneGuard: DEFENDER, defender: DEFENDER,
    fork: ['fork', 'fourchettes'], discovery: ['discoveredAttack', 'découvertes'], skewer: ['skewer', 'enfilades'], pin: ['pin', 'clouages'], pinned: ['pin', 'clouages'],
    trap: ['trappedPiece', 'pièces piégées'], trapped: ['trappedPiece', 'pièces piégées'],
    king: EXPOSED, checks: EXPOSED, shelter: EXPOSED, mate: MATES, wasted: MATES,
    promotion: ['promotion', 'promotions'], passer: ['promotion', 'promotions'], endgame: ['endgame', 'les finales'],
};
export const trainingFor = (key: Slip | Find): Training | null => TRAINING[key] ?? null;

// —— The titles ——

/** Before the player has looked at a mistake, or a chance missed. */
export function teaserOf(mistake: Mistake, san: string, voice: Voice): string {
    const say = speaker(voice);
    if (voice.level === 'confirme') return say(`Trouve mieux que ${frenchMove(san)}`, `Mieux que ${frenchMove(san)} ?`);
    if (mistake.cause === 'chance') return voice.level === 'debutant' || !mistake.blow ? say('Une occasion manquée', 'Qu’as-tu laissé passer ?') : problem(mistake.blow, voice);
    return told(SLIPS[speaking(voice)][slipOf(mistake)].teaser, voice.level);
}

/** The lesson of a mistake: what happened, in a few words. */
export function slipTitle(mistake: Mistake, san: string, voice: Voice): string {
    const { blow, moved, fault } = mistake;
    const key = slipOf(mistake);
    const target = blow ? preyOf(blow) : moved;
    const [beginner, strong] = [voice.level === 'debutant', voice.level === 'confirme'];
    const say = speaker(voice);
    const named = (plain: string, name: string): string => (beginner ? plain : name);
    if (strong && key === 'threat') return say(`${frenchMove(san)} ne pare rien`, `Que pare ${frenchMove(san)} ? Rien`);
    if (strong && key !== 'mate' && blow?.toll && isClear(blow.toll)) return say(`${frenchMove(san)} perd ${lossTitle(blow.toll.lost)}`, `Que coûte ${frenchMove(san)} ?`);
    switch (key) {
        case 'mate': return blow && blow.line.moves.length <= 1 ? say('Il mate en un coup', 'Et ton roi ? Mat en un') : say('Ton roi est perdu', 'Où fuir ? Nulle part');
        case 'wasted': return say('La victoire s’envole', 'Où est passé le gain ?');
        case 'enPrise': return say(`${capital(own(moved, voice))} est ${beginner ? 'à prendre' : 'en prise'}`, `Qui vise ${own(moved, voice)} ?`);
        case 'exchange': return say('Un échange perdant', 'Qui gagne l’échange ?');
        case 'threat': return menaced(mistake, target, voice);
        case 'guard': return fault === 'opened' ? say('La voie est ouverte', 'Qu’as-tu ouvert ?') : say('Un défenseur de moins', `Qui défend ${own(target, voice)} ?`);
        case 'loneGuard': return say(named('Un seul défenseur', 'Élimination du défenseur'), 'Et sans ton défenseur ?');
        case 'pinned': return say(named('Une pièce clouée', 'Le clouage oublié'), named('Pouvait-elle bouger ?', 'Et le clouage ?'));
        case 'fork': return say(named('Deux cibles à la fois', 'La fourchette'), named('Laquelle sauver ?', 'Et la fourchette ?'));
        case 'discovery': return say(named('Une attaque cachée', 'Attaque à la découverte'), named('Qui était derrière ?', 'Et la découverte ?'));
        case 'skewer': return say(named('Deux pièces en ligne', 'L’enfilade'), named('Et derrière ?', 'Et l’enfilade ?'));
        case 'attack': return say(`${capital(own(target, voice))} est ${agreed(target, 'attaqué')}`, 'Que vise-t-il ?');
        case 'trapped': return say(`${capital(own(target, voice))} est ${agreed(target, 'enfermé')}`, `Où va ${own(target, voice)} ?`);
        case 'king': return say('Ton roi est à découvert', 'Qui garde ton roi ?');
        case 'time': return say(`Il ${blow?.motif === 'attack' ? 'attaque' : 'chasse'} ${own(target, voice)}`, 'Un coup pour rien ?');
        case 'endgame': return say('Le roi d’abord', 'Le roi, puis le pion');
        case 'passer': return say('Son pion va à dame', 'Qui arrête son pion ?');
        case 'subtle': return say('Un coup à revoir', 'Y avait-il mieux ?');
    }
}

/** What a title says is lost: « une tour », without the pawn that goes with it; « deux pièces ». */
function lossTitle(lost: readonly Role[]): string {
    const pieces = lost.filter((role) => role !== 'p');
    return pieces.length > 1 && !pieces.includes('q') ? 'deux pièces' : piecesText(pieces.includes('q') ? ['q'] : pieces.length ? pieces : lost);
}

/** A piece lost for nothing, or for a pawn: that is all there is to say of it. */
const isClear = ({ lost, won }: Toll): boolean => (won.length ? lost.length === 1 && net({ lost, won }) >= 2 : lost.length > 0 && lost.length <= 2);

/**
 * The opponent's mistake that a fine move answers, by the move that made it: « …Txd7 lâche e5 », « Dh5 perd la dame ».
 * Null when there is nothing to name.
 */
export function allowedTitle(blow: Blow, { fault }: Mistake, san: string, voice: Voice): string | null {
    const say = speaker(voice);
    const prey = preyOf(blow);
    if (blow.motif === 'mate') return say(`${san} permet le mat`, `Que permet ${san} ?`);
    if (fault === 'put' || fault === 'took') return blow.toll?.lost.length ? say(`${san} perd ${lossTitle(blow.toll.lost)}`, `Que coûte ${san} ?`) : null;
    return say(`${san} lâche ${prey.role === 'p' ? prey.square : `${it(prey)} ${NOUN[prey.role]}`}`, `Que lâche ${san} ?`);
}

/** What he was threatening: a piece attacked already, or a blow still to come. */
function menaced({ blow, pressed }: Mistake, target: Actor, voice: Voice): string {
    const say = speaker(voice);
    const plain = voice.level === 'debutant';
    switch (blow?.motif) {
        case 'mate': return say('Il menaçait mat', 'Que voulait-il ? Mater');
        case 'fork': return plain ? say('Il menaçait deux pièces', 'Combien de cibles ?') : say('Il menaçait la fourchette', 'Et sa fourchette ?');
        case 'guard': return say('Il visait ton défenseur', 'Et ton défenseur ?');
        case 'skewer': return plain ? say('Deux pièces en ligne', 'Et derrière ?') : say('Il menaçait l’enfilade', 'Et son enfilade ?');
        default: return pressed ? say(`${capital(own(target, voice))} reste ${agreed(target, 'attaqué')}`, `Et ${own(target, voice)}, alors ?`) : say(`Il menaçait ${own(target, voice)}`, 'Que voulait-il ?');
    }
}

/** What there was to find. */
export function missedTitle(blow: Blow, best: string, voice: Voice): string {
    const key = findOf(blow);
    return voice.level === 'debutant' ? about(FINDS[speaking(voice)][key].missed[0], preyOf(blow), one, voice) : missedByMove(blow, key, preyOf(blow), frenchMove(best), voice);
}
/** The same for a club player before he has looked: the name of the problem. */
const problem = (blow: Blow, voice: Voice): string => about(told(FINDS[speaking(voice)][findOf(blow)].missed, 'intermediaire'), preyOf(blow), one, voice);

/** A title with its piece: « un fou à prendre », « Rien ne le défendait »; « Qui défend ce fou ? », « Où peut-il aller ? ». */
const about = (title: string, piece: Actor | null, his: (piece: Actor) => string, voice: Voice): string =>
    capital(title.replace('*', speaker(voice)(piece ? his(piece) : 'le', piece ? that(piece) : 'cette pièce')).replace('°', piece ? he(piece) : 'il'));

/** « d5 gagne un temps », « Cd5, la fourchette ». */
function missedByMove(blow: Blow, key: Find, target: Actor, best: string, voice: Voice): string {
    const say = speaker(voice);
    const the = (piece: Pick<Actor, 'role'>) => `${it(piece)} ${NOUN[piece.role]}`;
    const strikes = frenchMove(blow.line.sans[blow.at] ?? best);
    switch (key) {
        case 'chase': return say(`${best} gagne un temps`, `Que gagne ${best} ? Un temps`);
        case 'attack': return say(`${best} attaque ${the(target)}`, `Que vise ${best} ?`);
        case 'loose': case 'counted': case 'cheaper': return say(blow.toll?.lost.length && !blow.toll.won.length ? `${best} gagne ${piecesText(blow.toll.lost)}` : `${best} gagne au change`, `Que gagne ${best} ?`);
        case 'retake': return say('Il fallait reprendre', 'Qui devait reprendre ?');
        case 'defender': return say(`${strikes}, et ${target.square} tombe`, `${strikes} : qui garde ${target.square} ?`);
        case 'fork': return blow.next ? say(`${strikes} menace la fourchette`, `Que menace ${strikes} ?`) : say(`${strikes}, la fourchette`, `${strikes} ? La fourchette`);
        case 'discovery': return say(`${strikes} découvre ${the(blow.striker)}`, `Que découvre ${strikes} ?`);
        case 'skewer': return say(`${strikes}, l’enfilade`, `${strikes} ? L’enfilade`);
        case 'pin': return say(`${strikes} cloue ${the(target)}`, `Que cloue ${strikes} ?`);
        case 'trap': return say(`${strikes} enferme ${the(target)}`, `Où fuir après ${strikes} ?`);
        case 'checks': return say(`${best} ouvre l’attaque`, `Que force ${best} ?`);
        case 'shelter': return say(`${best} casse l’abri`, `Qu’ouvre ${best} ?`);
        case 'promotion': return say(`${best}, et le pion passe`, `Qui arrête ${best} ?`);
        case 'mate': return say(`${best}, et mat`, `Et ${best} ? Mat`);
        case 'checkFirst': case 'nextMove': return say(`${best} d’abord`, `Et après ${best} ?`);
        default: return told(FINDS[speaking(voice)][key].missed, 'confirme');
    }
}

/** The title of a fine move: what it saw. */
export function doneTitle(key: Find, blow: Blow | null, voice: Voice): string {
    const say = speaker(voice);
    const target = blow && preyOf(blow);
    if (key === 'counted' && blow?.odds && blow.odds.attackers > blow.odds.guards) {
        const { attackers, guards } = blow.odds;
        return say(`${capital(NUMBER[attackers] ?? String(attackers))} contre ${guards === 1 ? 'un' : NUMBER[guards] ?? guards}`, 'Tu avais compté ?');
    }
    if (key === 'pin' && target && voice.level === 'debutant') return say(`${agreed(target, 'Cloué')} sur place`, `Peut-${he(target)} bouger ?`);
    if (key === 'mate' && blow && blow.line.moves.length > 1) return say('Le mat arrive', 'Peut-il l’éviter ?');
    return about(told(FINDS[speaking(voice)][key].done, voice.level), target, it, voice);
}

/** Whether the piece that a better move saves is attacked where it stands; otherwise the danger is still to come. */
const isAttacked = ({ by, line }: Remedy): boolean => Position.fromFen(line.fen).attackers(other(by), line.moves[0]!.slice(0, 2)).length > 0;

/** What to do instead, as an order one can follow; Véra would rather ask, when there is something to look for. */
export function remedyTitle({ cause, blow, moved, from, took, remedy }: Mistake, best: string | null, voice: Voice): string {
    const say = speaker(voice);
    if (voice.level === 'confirme' && best) return say(`${frenchMove(best)} d’abord`, `Et ${frenchMove(best)} ?`);
    if (cause === 'chance' && blow) return seized(blow, voice);
    const piece = remedy?.piece;
    switch (remedy?.does) {
        case 'saves': return !piece ? say('Mets-la à l’abri', 'Où la mettre ?') : isAttacked(remedy) ? say(`Sauve d’abord ${own(piece, voice)}`, 'Réponds à la menace') : say(`Mets ${own(piece, voice)} à l’abri`, `Où mettre ${own(piece, voice)} ?`);
        case 'guards': return say(piece ? `Défends ${own(piece, voice)}` : 'Défends d’abord', piece ? `Qui peut ${it(piece)} défendre ?` : 'Qui peut défendre ?');
        case 'takes': return say(piece ? `Prends ${own(piece, voice)}` : 'Prends d’abord', 'Et si tu prenais ?');
        case 'retakes': return say('Reprends', 'D’abord, reprends');
        case 'retakesWith': return say(piece ? `Reprends avec ${own(piece, voice)}` : 'Reprends autrement', 'Avec quoi reprendre ?');
        case 'removes': return say('Prends l’attaquant', 'L’attaquant ? Prends-le');
        case 'covers': return say('Barre-lui la route', 'Qui peut s’interposer ?');
        case 'castles': return say('Mets ton roi à l’abri', 'Et si tu roquais ?');
        case 'queens': return say('Échange les dames', 'Et sans les dames ?');
        case 'check': return say('Un échec d’abord', 'Quel échec d’abord ?');
        case 'mate': return say('Donne le mat', 'Où est le mat ?');
        case 'strikes': return remedy.blow ? strikesFirst(remedy.blow, voice) : say('Attaque d’abord', 'Attaque à ton tour');
    }
    switch (cause) {
        case 'enPrise': return say(`Garde ${own(moved, voice)} à l’abri`, `Laisse-${it(moved)} à l’abri`);
        case 'exchange': return say(took ? `Laisse ${that(took.piece)}` : 'Laisse cet échange', 'Fallait-il prendre ?');
        case 'mate': return say('Pare le mat d’abord', 'Comment parer le mat ?');
        case 'wasted': return say('Laisse-lui une case', 'Laisse-lui un coup');
        case 'guard': return say(`Laisse ${own(moved, voice)} en ${from}`, `${capital(own(moved, voice))} reste en ${from}`);
        case 'time': return blow && preyOf(blow).square === moved.square ? say('Choisis une case sûre', 'Et une case plus sûre ?') : say('Ne lui offre pas ce coup', 'Prive-le de ce coup');
        case 'double': return AVOIDED[blow?.motif ?? 'attack'] ? say(AVOIDED[blow?.motif ?? 'attack']!, 'Comment l’éviter ?') : say('Un coup plus sûr', 'Et un coup plus sûr ?');
        case 'threat': return say('Occupe-toi de sa menace', 'Réponds à la menace');
        case 'king': return say('Protège ton roi', 'Et ton roi d’abord ?');
        case 'trapped': return say(`Garde une case à ${own(blow ? preyOf(blow) : moved, voice)}`, 'Garde-lui une case');
        case 'pinned': return say('Lève d’abord le clouage', 'Comment se déclouer ?');
        default: return say('Ce qu’il fallait jouer', 'Que fallait-il jouer ?');
    }
}

/** The blow that the move to play does not let in. */
const AVOIDED: Readonly<Partial<Record<Blow['motif'], string>>> = { fork: 'Évite la fourchette', discovery: 'Évite l’attaque cachée', skewer: 'Évite l’enfilade' };

/** What the better move goes after. */
function strikesFirst(blow: Blow, voice: Voice): string {
    const say = speaker(voice);
    const prey = blow.targets[0] ?? blow.striker;
    const target = own(prey, voice);
    switch (blow.motif) {
        case 'mate': return say('Menace mat', 'Et si tu menaçais mat ?');
        case 'trap': return say(`Enferme ${target}`, 'Ferme-lui la sortie');
        case 'pin': return say(`Cloue ${target}`, `Empêche-${it(prey)} de bouger`);
        case 'fork': return say('Attaque deux pièces', 'Vise deux pièces');
        default: return say(`Attaque ${target}`, 'Attaque à ton tour');
    }
}

/** The order for a chance: « Chasse sa dame ». */
function seized(blow: Blow, voice: Voice): string {
    const say = speaker(voice);
    const prey = preyOf(blow);
    const target = own(prey, voice);
    switch (findOf(blow)) {
        case 'loose': case 'counted': case 'cheaper': return say(`Prends ${target}`, 'Et si tu prenais ?');
        case 'retake': return say(`Reprends ${target}`, 'Et si tu reprenais ?');
        case 'defender': return say('Prends son défenseur', 'Le défenseur d’abord');
        case 'fork': return blow.next ? say('Prépare la fourchette', 'Et au coup suivant ?') : voice.level === 'debutant' ? say('Attaque deux pièces', 'Vise deux pièces') : say('Joue la fourchette', 'La fourchette, la voici');
        case 'discovery': return say(`Ouvre la voie à ${own(blow.striker, voice)}`, 'Qui peux-tu libérer ?');
        case 'skewer': case 'attack': return say(`Attaque ${target}`, 'Attaque à ton tour');
        case 'pin': return say(`Cloue ${target}`, `Empêche-${it(prey)} de bouger`);
        case 'trap': return say(`Enferme ${target}`, 'Ferme-lui la sortie');
        case 'chase': return say(`Chasse ${target}`, `Fais-${it(prey)} reculer`);
        case 'checks': return say('Poursuis son roi', 'Où peut fuir son roi ?');
        case 'shelter': return say('Casse son abri', 'Par où entrer ?');
        case 'promotion': return say('Pousse ton pion', 'Qui peut l’arrêter ?');
        case 'mate': return say('Donne le mat', 'Où est le mat ?');
        case 'nextMove': return say(blow.prelude?.piece ? `${blow.prelude.kind === 'chase' ? 'Chasse' : 'Sauve'} d’abord ${own(blow.prelude.piece, voice)}` : 'Prépare la prise', 'Quel coup d’abord ?');
        default: return say('Un échec d’abord', 'Quel échec d’abord ?');
    }
}
