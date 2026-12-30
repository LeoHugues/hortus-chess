import { fileOf, other, Position, rankOf, type Role, VALUE } from '../board/Position.ts';
import type { Cause } from './Causes.ts';
import type { Blow, Mistake, Remedy } from './Mistake.ts';
import type { Level } from './Pedagogy.ts';
import type { Actor } from './Scene.ts';
import { net, type Toll } from './Toll.ts';
import { capital, determiner, FEMININE, frenchMove, NOUN, NUMBER, piecesText, type Voice } from './Voice.ts';

/**
 * What a stop of the review teaches, in the words of each level: its title before the player has looked (it gives nothing
 * away), its title once he has (the lesson), the title of what to play, the rule to take to the next game.
 *
 * A beginner hears of pieces and of what they do; a club player gets the name of the idea; a strong one, the moves
 * themselves, compared. The lesson is read in the blow itself (Mistake.ts): a piece nobody guards, a piece attacked twice
 * and guarded once, a pawn that takes a queen are three lessons, not one.
 */

/** What a mistake teaches: the habit that was missing, or the name of the blow that was not seen coming. */
export type Slip = Exclude<Cause, 'chance' | 'double'> | 'loneGuard' | 'fork' | 'discovery' | 'skewer' | 'attack';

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

/** A text for each level; where a level has none, that of the level before it. */
type Told = readonly [beginner: string, club?: string | undefined, strong?: string];
const told = ([beginner, club, strong]: Told, level: Level): string => (level === 'debutant' ? beginner : (level === 'confirme' ? strong : undefined) ?? club ?? beginner);

const isFeminine = ({ role }: Pick<Actor, 'role'>): boolean => FEMININE.has(role);
/** « attaqué », « attaquée ». */
export const agreed = (piece: Pick<Actor, 'role'>, word: string): string => (isFeminine(piece) ? `${word}e` : word);
/** « un fou », « une tour ». */
export const one = (piece: Pick<Actor, 'role'>): string => `${isFeminine(piece) ? 'une' : 'un'} ${NOUN[piece.role]}`;
/** « le prend », « la prend »; « le fou », « la tour ». */
export const it = (piece: Pick<Actor, 'role'>): string => (isFeminine(piece) ? 'la' : 'le');
/** « il », « elle ». */
export const he = (piece: Pick<Actor, 'role'>): string => (isFeminine(piece) ? 'elle' : 'il');
/** « ton fou »: without its square. */
export const own = (piece: Pick<Actor, 'role' | 'side'>, voice: Voice): string => `${determiner(piece, voice)} ${NOUN[piece.role]}`;

const TIMES: readonly string[] = ['', 'une seule fois', 'deux fois', 'trois fois', 'quatre fois', 'cinq fois'];
/** « attaqué deux fois et défendu une seule fois ». */
export const times = (n: number): string => TIMES[n] ?? `${n} fois`;

/** What a blow is after: the piece one hears of, the king only when there is nothing else. */
export const preyOf = ({ targets, striker }: Pick<Blow, 'targets' | 'striker'>): Actor => targets.find(({ role }) => role !== 'k') ?? targets[0] ?? striker;

// —— What it teaches ——

const AT_ONCE: ReadonlySet<Blow['motif']> = new Set<Blow['motif']>(['fork', 'discovery', 'skewer']);

export function slipOf({ cause, fault, blow }: Pick<Mistake, 'cause' | 'fault' | 'blow'>): Slip {
    if (cause === 'guard') return fault ? 'guard' : 'loneGuard';
    if (cause === 'double') return blow && AT_ONCE.has(blow.motif) ? blow.motif as Slip : 'attack';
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

/** « Un échec, une prise, une attaque » : the order in which every coach has one look. */
const LOOK: Told = ['Regarde tous tes échecs avant de jouer.', 'Échecs, prises, attaques : toujours dans cet ordre.'];

/** The rule of a mistake: a sentence, two lines of its card at most, that says what to do rather than what went wrong. */
const SLIPS: Readonly<Record<Slip, { teaser: Told; rule: Told }>> = {
    mate: {
        teaser: ['Un danger pour ton roi'],
        rule: ['Avant de jouer, regarde tous les échecs qu’il peut donner.', 'Ton roi a-t-il une case de fuite ? Vérifie-le à chaque coup.', 'Quand ton roi manque de cases, calcule ses échecs d’abord.'],
    },
    wasted: {
        teaser: ['Une victoire envolée'],
        rule: ['Quand il n’a presque plus rien, laisse une case à son roi.', 'En gagnant, vérifie toujours qu’il lui reste un coup.'],
    },
    enPrise: {
        teaser: ['Une case dangereuse'],
        rule: ['Avant de poser une pièce, regarde qui peut la prendre.', 'Ton coup choisi, cherche sa meilleure prise avant de jouer.', 'Vérifie la case d’arrivée avant de calculer plus loin.'],
    },
    exchange: {
        teaser: ['Un échange à compter'],
        rule: ['Avant de prendre, compte qui peut reprendre.', 'Compte l’échange jusqu’au bout : qui reprend en dernier ?', 'Calcule chaque prise jusqu’à la position calme.'],
    },
    threat: {
        teaser: ['Une menace oubliée'],
        rule: ['Avant de jouer, demande-toi ce qu’il menace.', 'Il menace ? Pare, prends l’attaquant, ou menace plus fort.', 'Une menace se pare avant tout le reste.'],
    },
    guard: {
        teaser: ['Un défenseur parti'],
        rule: ['Avant de bouger une pièce, regarde ce qu’elle protège.', 'Une pièce qui défend n’est pas libre de partir.', 'Avant de bouger un défenseur, trouve-lui un remplaçant.'],
    },
    loneGuard: {
        teaser: ['Un seul défenseur'],
        rule: ['Une pièce qui n’a qu’un défenseur tombe avec lui.', 'Un seul défenseur ? Ajoutes-en un, ou déplace ta pièce.'],
    },
    pinned: {
        teaser: ['Une pièce clouée'],
        rule: ['Une pièce clouée ne protège plus rien.', 'Une pièce clouée ne défend plus : lève d’abord le clouage.'],
    },
    fork: {
        teaser: ['Un double danger', 'Une fourchette à voir'],
        rule: ['Un seul coup peut attaquer deux de tes pièces : guette-le.', 'Cherche ses fourchettes avant les tiennes.', 'Deux pièces sans défenseur finissent souvent en fourchette.'],
    },
    discovery: {
        teaser: ['Un danger caché', 'Une découverte à voir'],
        rule: ['Regarde aussi ce qui se cache derrière ses pièces.', 'Une pièce alignée sur les tiennes attend que la voie s’ouvre.'],
    },
    skewer: {
        teaser: ['Un danger en ligne', 'Une enfilade à voir'],
        rule: ['Deux de tes pièces sur une même ligne : c’est une cible.'],
    },
    attack: {
        teaser: ['Un danger de plus'],
        rule: ['Avant de jouer, cherche ce qu’il pourra attaquer.'],
    },
    trapped: {
        teaser: ['Une pièce sans issue'],
        rule: ['Garde toujours une case de repli à tes pièces.', 'Avant d’avancer une pièce, prévois son chemin de retour.'],
    },
    king: {
        teaser: ['Ton roi au grand air'],
        rule: ['Un roi sans pions devant lui, c’est la première cible.', 'Ton roi est exposé ? Échange les dames, ou ferme les lignes.'],
    },
    time: {
        teaser: ['Un coup de perdu'],
        rule: ['Une pièce chassée, c’est un coup perdu.', 'Pose tes pièces là où rien ne peut les chasser.', 'Développe-toi sans offrir de cible à ses pièces.'],
    },
    endgame: { teaser: ['Une finale à mener'], rule: ['En finale, le roi passe devant son pion.'] },
    subtle: { teaser: ['Un coup à revoir'], rule: ['À chaque coup, regarde les échecs, les prises, puis les attaques.'] },
};

/** `done`: the title of a fine move; `missed`: what there was to find; « * »: the piece it is about. */
const FINDS: Readonly<Record<Find, { done: Told; missed: Told; rule: Told }>> = {
    loose: {
        done: ['Rien ne * défendait'],
        missed: ['* à prendre'],
        rule: ['À chaque coup, cherche ce qui n’est pas défendu.', 'Une pièce sans défenseur est une cible : repère-les toutes.'],
    },
    counted: {
        done: ['Un échange gagnant'],
        missed: ['* à prendre'],
        rule: ['Avant de prendre, compte les attaquants et les défenseurs.', 'Plus d’attaquants que de défenseurs : la prise gagne.'],
    },
    cheaper: {
        done: ['Le petit prend le gros'],
        missed: ['* à prendre'],
        rule: ['Un petit prend un gros : même défendu, c’est gagné.'],
    },
    retake: {
        done: ['Il avait mal compté'],
        missed: ['* à reprendre'],
        rule: ['Après une prise, regarde d’abord qui peut reprendre.'],
    },
    defender: {
        done: ['Le défenseur d’abord'],
        missed: ['Un défenseur à prendre'],
        rule: ['Une pièce qui n’a qu’un défenseur tombe avec lui.', 'Repère l’unique défenseur, puis élimine-le.'],
    },
    fork: {
        done: ['Deux cibles d’un coup', 'La fourchette'],
        missed: ['Deux cibles d’un coup', 'Une fourchette à jouer'],
        rule: ['Cherche le coup qui attaque deux pièces à la fois.', undefined, 'Deux cibles sans défenseur : cherche la case qui les relie.'],
    },
    discovery: {
        done: ['L’attaque cachée', 'Attaque à la découverte'],
        missed: ['Une attaque cachée', 'Une découverte à jouer'],
        rule: ['Ta pièce de devant s’en va, celle de derrière attaque.'],
    },
    skewer: {
        done: ['Deux pièces en ligne', 'L’enfilade'],
        missed: ['Deux pièces en ligne', 'Une enfilade à jouer'],
        rule: ['Deux pièces sur la même ligne ? Attaque celle de devant.'],
    },
    pin: {
        done: ['Il ne peut plus bouger', 'Le clouage'],
        missed: ['* à clouer', 'Un clouage à jouer'],
        rule: ['Une pièce clouée ne peut plus fuir : attaque-la encore.'],
    },
    trap: {
        done: ['Plus aucune case', 'Pièce piégée'],
        missed: ['* à enfermer'],
        rule: ['Une pièce sans case de repli est déjà à toi.', 'Compte ses cases de fuite avant d’attaquer une pièce.'],
    },
    attack: {
        done: ['Un coup de gagné', 'Un temps de gagné'],
        missed: ['* à attaquer'],
        rule: ['Un coup qui attaque te fait gagner du temps.', undefined, 'Avant de développer, cherche le coup qui gagne un temps.'],
    },
    chase: {
        done: ['Un coup de gagné', 'Un temps de gagné'],
        missed: ['Un coup à gagner', 'Un temps à gagner'],
        rule: ['Un coup qui attaque te fait gagner du temps.', undefined, 'Avant de développer, cherche le coup qui gagne un temps.'],
    },
    checks: {
        done: ['Son roi sans abri'],
        missed: ['Son roi sans abri'],
        rule: ['Un roi sans abri ? Cherche les échecs d’abord.', 'Roi à découvert : calcule les échecs avant tout le reste.'],
    },
    shelter: {
        done: ['Son abri est ouvert'],
        missed: ['Un abri à ouvrir'],
        rule: ['Un roi sans abri ? Cherche les échecs d’abord.', 'Casse les pions devant son roi, puis fais entrer tes pièces.'],
    },
    promotion: { done: ['Droit vers la dame'], missed: ['Un pion à pousser'], rule: ['Un pion que plus rien n’arrête vaut une dame.'] },
    mate: { done: ['Échec et mat'], missed: ['Un mat à jouer'], rule: LOOK },
    checkFirst: { done: ['Un échec d’abord'], missed: ['Un échec d’abord'], rule: LOOK },
    nextMove: {
        done: ['Un coup d’avance'],
        missed: ['Un coup en deux temps'],
        rule: ['Avant de jouer, cherche ce que tu pourras prendre ensuite.', 'Prépare la prise : un coup d’abord, le gain ensuite.'],
    },
    parry: { done: ['Bien défendu'], missed: ['Une menace à parer'], rule: SLIPS.threat.rule },
    castles: { done: ['Le roi à l’abri'], missed: ['Le roi à l’abri'], rule: ['Roque tôt : ton roi à l’abri, ta tour en jeu.'] },
};

/** The capture that answers the move takes back on its square: the threat is still there. */
const isTakenBack = ({ took, moved, blow }: Mistake): boolean => !!took && blow?.line.moves[0]?.slice(2, 4) === moved.square;

/** Still in the middle, on its own side: it has not castled. */
const isAtHome = ({ square, side }: Actor): boolean => rankOf(square) === (side === 'w' ? 0 : 7) && fileOf(square) >= 2 && fileOf(square) <= 5;

export function slipRule(key: Slip, mistake: Mistake, { level }: Voice): string {
    const { blow, uncastled, fault } = mistake;
    const king = blow?.targets.find(({ role }) => role === 'k');
    if (key === 'threat' && level === 'confirme' && isTakenBack(mistake)) return 'Un échange ne répond pas à une menace.';
    if (key === 'pinned' && fault === 'unpinned') return level === 'debutant' ? 'Avant de bouger une pièce, regarde ce qu’elle cache.' : 'Avant de bouger une pièce clouée, regarde ce qu’elle découvre.';
    if (key === 'king' && level === 'debutant' && (uncastled || (king && isAtHome(king)))) return 'Un roi resté au centre est la première cible : roque tôt.';
    if (key === 'time' && level === 'intermediaire' && blow?.striker.role === 'p') return 'Pose tes pièces là où un pion ne peut pas les chasser.';
    return told(SLIPS[key].rule, level);
}

export const findRule = (key: Find, { level }: Voice): string => told(FINDS[key].rule, level);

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
    promotion: ['promotion', 'promotions'], endgame: ['endgame', 'les finales'],
};
export const trainingFor = (key: Slip | Find): Training | null => TRAINING[key] ?? null;

// —— The titles ——

/** Before the player has looked at a mistake, or a chance missed. */
export function teaserOf(mistake: Mistake, san: string, voice: Voice): string {
    if (voice.level === 'confirme') return `Trouve mieux que ${frenchMove(san)}`;
    if (mistake.cause === 'chance') return voice.level === 'debutant' || !mistake.blow ? 'Une occasion manquée' : problem(mistake.blow);
    return told(SLIPS[slipOf(mistake)].teaser, voice.level);
}

/** The lesson of a mistake: what happened, in a few words. */
export function slipTitle(mistake: Mistake, san: string, voice: Voice): string {
    const { blow, moved, fault } = mistake;
    const key = slipOf(mistake);
    const target = blow ? preyOf(blow) : moved;
    const [beginner, strong] = [voice.level === 'debutant', voice.level === 'confirme'];
    if (strong && key === 'threat') return `${frenchMove(san)} ne pare rien`;
    if (strong && key !== 'mate' && blow?.toll && isClear(blow.toll)) return `${frenchMove(san)} perd ${lossTitle(blow.toll.lost)}`;
    switch (key) {
        case 'mate': return blow && blow.line.moves.length <= 1 ? 'Il mate en un coup' : 'Ton roi est perdu';
        case 'wasted': return 'La victoire s’envole';
        case 'enPrise': return `${capital(own(moved, voice))} est ${beginner ? 'à prendre' : 'en prise'}`;
        case 'exchange': return 'Un échange perdant';
        case 'threat': return menaced(mistake, target, voice);
        case 'guard': return fault === 'opened' ? 'La voie est ouverte' : 'Un défenseur de moins';
        case 'loneGuard': return beginner ? 'Un seul défenseur' : 'Élimination du défenseur';
        case 'pinned': return beginner ? 'Une pièce clouée' : 'Le clouage oublié';
        case 'fork': return beginner ? 'Deux cibles à la fois' : 'La fourchette';
        case 'discovery': return beginner ? 'Une attaque cachée' : 'Attaque à la découverte';
        case 'skewer': return beginner ? 'Deux pièces en ligne' : 'L’enfilade';
        case 'attack': return `${capital(own(target, voice))} est ${agreed(target, 'attaqué')}`;
        case 'trapped': return `${capital(own(target, voice))} est ${agreed(target, 'enfermé')}`;
        case 'king': return 'Ton roi est à découvert';
        case 'time': return `Il ${blow?.motif === 'attack' ? 'attaque' : 'chasse'} ${own(target, voice)}`;
        case 'endgame': return 'Le roi d’abord';
        case 'subtle': return 'Un coup à revoir';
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
export function allowedTitle(blow: Blow, { fault }: Mistake, san: string): string | null {
    const prey = preyOf(blow);
    if (blow.motif === 'mate') return `${san} permet le mat`;
    if (fault === 'put' || fault === 'took') return blow.toll?.lost.length ? `${san} perd ${lossTitle(blow.toll.lost)}` : null;
    return `${san} lâche ${prey.role === 'p' ? prey.square : `${it(prey)} ${NOUN[prey.role]}`}`;
}

/** What he was threatening: a piece attacked already, or a blow still to come. */
function menaced({ blow, pressed }: Mistake, target: Actor, voice: Voice): string {
    switch (blow?.motif) {
        case 'mate': return 'Il menaçait mat';
        case 'fork': return voice.level === 'debutant' ? 'Il menaçait deux pièces' : 'Il menaçait la fourchette';
        case 'guard': return 'Il visait ton défenseur';
        case 'skewer': return voice.level === 'debutant' ? 'Deux pièces en ligne' : 'Il menaçait l’enfilade';
        default: return pressed ? `${capital(own(target, voice))} reste ${agreed(target, 'attaqué')}` : `Il menaçait ${own(target, voice)}`;
    }
}

/** What there was to find. */
export function missedTitle(blow: Blow, best: string, voice: Voice): string {
    const key = findOf(blow);
    const target = preyOf(blow);
    return voice.level === 'debutant' ? capital(FINDS[key].missed[0].replace('*', one(target))) : missedByMove(blow, key, target, frenchMove(best));
}
/** The same for a club player before he has looked: the name of the problem. */
const problem = (blow: Blow): string => capital(told(FINDS[findOf(blow)].missed, 'intermediaire').replace('*', one(preyOf(blow))));

/** « d5 gagne un temps », « Cd5, la fourchette ». */
function missedByMove(blow: Blow, key: Find, target: Actor, best: string): string {
    const the = (piece: Pick<Actor, 'role'>) => `${it(piece)} ${NOUN[piece.role]}`;
    const strikes = frenchMove(blow.line.sans[blow.at] ?? best);
    switch (key) {
        case 'chase': return `${best} gagne un temps`;
        case 'attack': return `${best} attaque ${the(target)}`;
        case 'loose': case 'counted': case 'cheaper': return blow.toll?.lost.length && !blow.toll.won.length ? `${best} gagne ${piecesText(blow.toll.lost)}` : `${best} gagne au change`;
        case 'retake': return 'Il fallait reprendre';
        case 'defender': return `${strikes}, et ${target.square} tombe`;
        case 'fork': return blow.next ? `${strikes} menace la fourchette` : `${strikes}, la fourchette`;
        case 'discovery': return `${strikes} découvre ${the(blow.striker)}`;
        case 'skewer': return `${strikes}, l’enfilade`;
        case 'pin': return `${strikes} cloue ${the(target)}`;
        case 'trap': return `${strikes} enferme ${the(target)}`;
        case 'checks': return `${best} ouvre l’attaque`;
        case 'shelter': return `${best} casse l’abri`;
        case 'promotion': return `${best}, et le pion passe`;
        case 'mate': return `${best}, et mat`;
        case 'checkFirst': case 'nextMove': return `${best} d’abord`;
        default: return told(FINDS[key].missed, 'confirme');
    }
}

/** The title of a fine move: what it saw. */
export function doneTitle(key: Find, blow: Blow | null, voice: Voice): string {
    const target = blow && preyOf(blow);
    if (key === 'counted' && blow?.odds && blow.odds.attackers > blow.odds.guards) {
        const { attackers, guards } = blow.odds;
        return `${capital(NUMBER[attackers] ?? String(attackers))} contre ${guards === 1 ? 'un' : NUMBER[guards] ?? guards}`;
    }
    if (key === 'pin' && target && voice.level === 'debutant') return `${agreed(target, 'Cloué')} sur place`;
    if (key === 'mate' && blow && blow.line.moves.length > 1) return 'Le mat arrive';
    return told(FINDS[key].done, voice.level).replace('*', target ? it(target) : 'le');
}

/** Whether the piece that a better move saves is attacked where it stands; otherwise the danger is still to come. */
const isAttacked = ({ by, line }: Remedy): boolean => Position.fromFen(line.fen).attackers(other(by), line.moves[0]!.slice(0, 2)).length > 0;

/** What to do instead, as an order one can follow. */
export function remedyTitle({ cause, blow, moved, from, took, remedy }: Mistake, best: string | null, voice: Voice): string {
    if (voice.level === 'confirme' && best) return `${frenchMove(best)} d’abord`;
    if (cause === 'chance' && blow) return seized(blow, voice);
    const piece = remedy?.piece;
    switch (remedy?.does) {
        case 'saves': return !piece ? 'Mets-la à l’abri' : isAttacked(remedy) ? `Sauve d’abord ${own(piece, voice)}` : `Mets ${own(piece, voice)} à l’abri`;
        case 'guards': return piece ? `Défends ${own(piece, voice)}` : 'Défends d’abord';
        case 'takes': return piece ? `Prends ${own(piece, voice)}` : 'Prends d’abord';
        case 'retakes': return 'Reprends';
        case 'retakesWith': return piece ? `Reprends avec ${own(piece, voice)}` : 'Reprends autrement';
        case 'removes': return 'Prends l’attaquant';
        case 'covers': return 'Barre-lui la route';
        case 'castles': return 'Mets ton roi à l’abri';
        case 'queens': return 'Échange les dames';
        case 'check': return 'Un échec d’abord';
        case 'mate': return 'Donne le mat';
        case 'strikes': return remedy.blow ? strikesFirst(remedy.blow, voice) : 'Attaque d’abord';
    }
    switch (cause) {
        case 'enPrise': return `Garde ${own(moved, voice)} à l’abri`;
        case 'exchange': return took ? `Laisse ${isFeminine(took.piece) ? 'cette' : 'ce'} ${NOUN[took.piece.role]}` : 'Laisse cet échange';
        case 'mate': return 'Pare le mat d’abord';
        case 'wasted': return 'Laisse-lui une case';
        case 'guard': return `Laisse ${own(moved, voice)} en ${from}`;
        case 'time': return blow && preyOf(blow).square === moved.square ? 'Choisis une case sûre' : 'Ne lui offre pas ce coup';
        case 'double': return AVOIDED[blow?.motif ?? 'attack'] ?? 'Un coup plus sûr';
        case 'threat': return 'Occupe-toi de sa menace';
        case 'king': return 'Protège ton roi';
        case 'trapped': return `Garde une case à ${own(blow ? preyOf(blow) : moved, voice)}`;
        case 'pinned': return 'Lève d’abord le clouage';
        default: return 'Ce qu’il fallait jouer';
    }
}

/** The blow that the move to play does not let in. */
const AVOIDED: Readonly<Partial<Record<Blow['motif'], string>>> = { fork: 'Évite la fourchette', discovery: 'Évite l’attaque cachée', skewer: 'Évite l’enfilade' };

/** What the better move goes after. */
function strikesFirst(blow: Blow, voice: Voice): string {
    const target = own(blow.targets[0] ?? blow.striker, voice);
    switch (blow.motif) {
        case 'mate': return 'Menace mat';
        case 'trap': return `Enferme ${target}`;
        case 'pin': return `Cloue ${target}`;
        case 'fork': return 'Attaque deux pièces';
        default: return `Attaque ${target}`;
    }
}

/** The order for a chance: « Chasse sa dame ». */
function seized(blow: Blow, voice: Voice): string {
    const target = own(preyOf(blow), voice);
    switch (findOf(blow)) {
        case 'loose': case 'counted': case 'cheaper': return `Prends ${target}`;
        case 'retake': return `Reprends ${target}`;
        case 'defender': return 'Prends son défenseur';
        case 'fork': return blow.next ? 'Prépare la fourchette' : voice.level === 'debutant' ? 'Attaque deux pièces' : 'Joue la fourchette';
        case 'discovery': return `Ouvre la voie à ${own(blow.striker, voice)}`;
        case 'skewer': case 'attack': return `Attaque ${target}`;
        case 'pin': return `Cloue ${target}`;
        case 'trap': return `Enferme ${target}`;
        case 'chase': return `Chasse ${target}`;
        case 'checks': return 'Poursuis son roi';
        case 'shelter': return 'Casse son abri';
        case 'promotion': return 'Pousse ton pion';
        case 'mate': return 'Donne le mat';
        case 'nextMove': return blow.prelude?.piece ? `${blow.prelude.kind === 'chase' ? 'Chasse' : 'Sauve'} d’abord ${own(blow.prelude.piece, voice)}` : 'Prépare la prise';
        default: return 'Un échec d’abord';
    }
}
