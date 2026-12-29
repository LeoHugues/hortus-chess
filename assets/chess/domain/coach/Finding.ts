import type { Move } from 'chess.js';
import { see } from '../board/Exchange.ts';
import { legalMoves } from '../board/Legal.ts';
import { Position, VALUE } from '../board/Position.ts';
import type { Square, Uci } from '../types.ts';
import { type Find, findOf, preyOf } from './Lessons.ts';
import type { Blow, Mistake, Remedy } from './Mistake.ts';
import type { Hint, Problem, Quiz, Said } from './Quiz.ts';
import { actor, type Actor, type Context, lastMove, play, sideOfFen } from './Scene.ts';
import { Sketch } from './Sketch.ts';
import { aside, capital, type Each, frenchMove, it, move as moveText, nameOf, NUMBER, own, speaker, speaking, type Voice } from './Voice.ts';

/**
 * The questions answered by a move. A club player is told what the problem is, a threat to parry, a fork to play, a move of
 * his that has to be punished, and finds the move; a strong one only gets the board. The answer is played out as the coach
 * shows it when he is asked (Demonstration.ts).
 *
 * Michel says what there is to find; Véra asks for it.
 */

const SILENT: Said = { title: '', text: '', shapes: [] };

const moveOf = (fen: string, uci: Uci | undefined): Move | null => (uci ? play(fen, uci) : null);
const pieceOf = ({ before, from }: Move): Actor => actor(Position.fromFen(before), from)!;

interface Found {
    title: string;
    text: string;
    /** Where to look: the first hint. The second one is the piece that plays. */
    hint: string;
    marks?: string[];
}

/** A move of the player's own, in place of the one played. */
function instead(context: Context, voice: Voice, { title, text, hint, marks = [] }: Found): Quiz | null {
    const { ply } = context;
    const best = moveOf(ply.fen, ply.evidence?.best?.moves[0]);
    if (!best || best.lan === ply.uci) return null;
    return {
        does: 'play',
        side: best.color,
        after: [],
        title,
        text,
        answers: [best.lan],
        hints: [{ text: hint, marks }, whoPlays(best, voice)],
        shown: 'play',
        tell: () => SILENT,
        wrong: (uci) => notThat(moveOf(ply.fen, uci), best, speaker(voice)('Il y a plus fort.', 'Il y a mieux.'), hint, voice),
    };
}

/** The last hint: the piece that plays. */
const whoPlays = (best: Move, voice: Voice): Hint => ({ text: speaker(voice)(`C’est ${nameOf(pieceOf(best), voice)} qui joue.`, `Qui joue ? ${capital(nameOf(pieceOf(best), voice))}.`), marks: [best.from] });

/** Where to look, when the move says no more of itself. */
const TAKES: Each<string> = { michel: 'Regarde d’abord tes prises.', vera: 'Quelles prises as-tu ?' };

/** « Fxd5 ? Il y a plus fort. … »; the right thing taken with the wrong piece is half the answer, and so is a look in the right place. */
function notThat(tried: Move | null, best: Move, more: string, hint: string, voice: Voice): string {
    const say = speaker(voice);
    const half = tried?.captured && best.captured && tried.to === best.to ? say('La bonne cible, mais pas avec cette pièce.', 'Bonne cible, mauvaise pièce.')
        : hint === WAYS[speaking(voice)].check && /[+#]/.test(tried?.san ?? '') ? say('Un échec, oui, mais pas celui-là.', 'Un échec, oui. Mais est-ce le bon ?')
        : hint === TAKES[speaking(voice)] && tried?.captured ? say('Une prise, oui, mais pas celle-là.', 'Une prise, oui. Mais est-ce la bonne ?') : null;
    return `${moveText(tried?.san ?? '')} ? ${half ?? `${more} ${hint}`}`;
}

// —— For a strong player: the board, and nothing else ——

/** « Trouve mieux que Cc3 » */
export function better(context: Context, mistake: Problem, voice: Voice): Quiz | null {
    const { ply } = context;
    const last = lastMove(context);
    const strong = voice.level === 'confirme';
    const say = speaker(voice);
    const played = frenchMove(play(ply.fen, ply.uci)?.san ?? '');
    return instead(context, voice, {
        title: say(`Trouve mieux que ${played}`, `Mieux que ${played} ?`),
        text: `${last ? `Il ${say('vient de jouer', 'joue')} ${moveText(last.san)}. ${say('', 'Que réponds-tu ? ')}` : ''}Joue ton coup sur l’échiquier.`,
        hint: strong && mistake.cause === 'chance' && mistake.blow ? aimOf(mistake.blow, voice) : wayOf(context, mistake, voice),
    });
}

/** What the better move does, without saying which it is. */
const WAYS: Each<Readonly<Record<Remedy['does'], string>>> = {
    michel: {
        takes: 'Il y a quelque chose à prendre.',
        retakes: 'Il vient de prendre : reprends.',
        retakesWith: 'Reprends, mais pas avec cette pièce.',
        removes: 'La pièce qui attaque peut être prise.',
        saves: 'Une de tes pièces doit se mettre à l’abri.',
        guards: 'Une de tes pièces a besoin d’un défenseur.',
        covers: 'Une de ses lignes peut être fermée.',
        castles: 'Pense à ton roi.',
        queens: 'Avec les dames en moins, son attaque s’éteint.',
        check: 'Regarde d’abord tes échecs.',
        mate: 'Regarde d’abord tes échecs.',
        strikes: 'Le meilleur coup attaque quelque chose.',
        plain: 'Cherche le coup après lequel son idée ne marche plus.',
    },
    vera: {
        takes: 'Que peux-tu prendre ?',
        retakes: 'Il vient de prendre. Avec quoi reprendre ?',
        retakesWith: 'Reprendre, oui. Mais avec quelle autre pièce ?',
        removes: 'Peux-tu prendre la pièce qui attaque ?',
        saves: 'Laquelle de tes pièces doit se mettre à l’abri ?',
        guards: 'Laquelle de tes pièces a besoin d’un défenseur ?',
        covers: 'Quelle ligne peux-tu lui fermer ?',
        castles: 'Et ton roi, est-il à l’abri ?',
        queens: 'Que vaut son attaque sans les dames ?',
        check: 'Quels échecs peux-tu donner ?',
        mate: 'Quels échecs peux-tu donner ?',
        strikes: 'Que peux-tu attaquer ?',
        plain: 'Après quel coup son idée ne marche-t-elle plus ?',
    },
};
const CENTRE: ReadonlySet<string> = new Set(['d4', 'e4', 'd5', 'e5']);

/** The way, and where it has no name, what the move itself does. */
function wayOf({ ply }: Context, { remedy, cause, blow, drawn }: Problem, voice: Voice): string {
    const say = speaker(voice);
    const ways = WAYS[speaking(voice)];
    const first = moveOf(ply.fen, ply.evidence?.best?.moves[0]);
    if (drawn && first && !/[+#]/.test(first.san)) return drawn === 'stalemate' ? say('Laisse-lui un coup à jouer.', 'Après quel coup peut-il encore jouer ?') : say('Garde de quoi faire mat.', 'Avec quoi pourras-tu mater ?');
    if (remedy?.does === 'strikes' && remedy.blow?.motif === 'mate') return say('Un de tes coups menace mat.', 'Quel coup menace mat ?');
    const best = remedy && remedy.does !== 'plain' ? null : first;
    if (!best) return ways[remedy?.does ?? 'plain'];
    if (/[+#]/.test(best.san)) return ways.check;
    if (best.captured) return TAKES[speaking(voice)];
    if (cause === 'chance' && blow) return aimOf(blow, voice);
    if (cause === 'enPrise' || cause === 'exchange') {
        // Nothing to parry: any sound move would have done.
        if (best.piece === 'p' && CENTRE.has(best.to)) return say('Un de tes pions peut occuper le centre.', 'Lequel de tes pions peut occuper le centre ?');
        if ((best.piece === 'n' || best.piece === 'b') && best.from[1] === (best.color === 'w' ? '1' : '8')) return say('Une de tes pièces attend encore de sortir.', 'Laquelle de tes pièces attend encore de sortir ?');
        return say('Un coup calme suffit : rien ne pressait.', 'Y avait-il urgence ? Non, un coup calme suffit.');
    }
    const after = Position.fromFen(best.after);
    const pressed = after.attackedEnemies(best.to).some(([square, { role, side }]) => VALUE[role] > VALUE[best.piece] || !after.attackers(side, square).length);
    return pressed ? say('Un de tes coups attaque à son tour.', 'Et si tu attaquais à ton tour ?') : ways.plain;
}

/** What there is to look for, for a chance. */
const AIMS: Each<Readonly<Record<Find, string>>> = {
    michel: {
        loose: 'Une de ses pièces n’est pas défendue.',
        counted: 'Compte les attaquants et les défenseurs.',
        cheaper: 'Une de tes petites pièces en vise une grosse.',
        retake: 'Il vient de prendre : reprends.',
        defender: 'Une de ses pièces n’a qu’un défenseur.',
        fork: 'Une case attaque deux de ses pièces à la fois.',
        discovery: 'Une de tes pièces en cache une autre.',
        skewer: 'Deux de ses pièces sont sur la même ligne.',
        pin: 'Une de ses pièces peut être clouée.',
        trap: 'Une de ses pièces n’a presque plus de cases.',
        attack: 'Une de ses pièces peut être attaquée.',
        chase: 'Une de ses pièces peut être chassée.',
        checks: 'Son roi manque d’abri : regarde tes échecs.',
        shelter: 'Les pions devant son roi peuvent sauter.',
        promotion: 'Un de tes pions a la voie libre.',
        mate: 'Regarde tous tes échecs.',
        checkFirst: 'Commence par un échec.',
        nextMove: 'Un coup d’abord, et une pièce tombe ensuite.',
        parry: 'Regarde d’abord ce qu’il menace.',
        castles: 'Pense à ton roi.',
    },
    vera: {
        loose: 'Laquelle de ses pièces n’est pas défendue ?',
        counted: 'Combien attaquent, combien défendent ?',
        cheaper: 'Laquelle de tes petites pièces en vise une grosse ?',
        retake: 'Il vient de prendre. Avec quoi reprendre ?',
        defender: 'Laquelle de ses pièces n’a qu’un défenseur ?',
        fork: 'Quelle case attaque deux de ses pièces à la fois ?',
        discovery: 'Laquelle de tes pièces en cache une autre ?',
        skewer: 'Lesquelles de ses pièces sont sur la même ligne ?',
        pin: 'Laquelle de ses pièces peux-tu clouer ?',
        trap: 'Laquelle de ses pièces n’a presque plus de cases ?',
        attack: 'Laquelle de ses pièces peux-tu attaquer ?',
        chase: 'Laquelle de ses pièces peux-tu chasser ?',
        checks: 'Son roi manque d’abri. Quels échecs as-tu ?',
        shelter: 'Que valent les pions devant son roi ?',
        promotion: 'Lequel de tes pions a la voie libre ?',
        mate: 'Quels échecs as-tu ? Regarde-les tous.',
        checkFirst: 'Et si tu commençais par un échec ?',
        nextMove: 'Quel coup d’abord, pour qu’une pièce tombe ensuite ?',
        parry: 'Avant tout : que veut-il ?',
        castles: 'Et ton roi, est-il à l’abri ?',
    },
};

/** What there is to look for, by its name alone. */
export const lookFor = (key: Find, voice: Voice): string => AIMS[speaking(voice)][key];

/** A mate that starts with a quiet move. */
const NO_WAY_OUT: Each<string> = { michel: 'Son roi n’a presque plus de cases.', vera: 'Où son roi peut-il encore aller ?' };
/** A pawn that another piece has to help through. */
const HELD_UP: Each<string> = { michel: 'Cherche ce qui arrête ton pion.', vera: 'Qu’est-ce qui arrête ton pion ?' };
const isHeldUp = ({ line }: Blow): boolean => !/^[a-h]/.test(line.sans[0] ?? '');

/** « Un de ses pions est en prise. Prends-le. »: a pawn is no piece. */
const ofPawn = (text: string): string => text
    .replace('Une de ses pièces', 'Un de ses pions').replace('Laquelle de ses pièces', 'Lequel de ses pions').replace('une de ses pièces', 'un de ses pions').replace('une pièce', 'un pion')
    .replace(/(défendu|attaqué|chassé|cloué)e\b/, '$1').replace('Prends-la', 'Prends-le').replace('Lequel ?', 'Quel échec ?').replace(/((?:Trouve|Quel est) le premier)(?=\.| \?)/, '$1 coup');
/** The same words, whatever falls. */
const fitting = (text: string, { falls, targets }: Blow): string => ((falls ?? targets[0])?.role === 'p' ? ofPawn(text) : text);

function aimOf(blow: Blow, voice: Voice): string {
    const key = findOf(blow);
    if (key === 'mate' && !/[+#]/.test(blow.line.sans[0] ?? '')) return NO_WAY_OUT[speaking(voice)];
    if (key === 'promotion' && isHeldUp(blow)) return HELD_UP[speaking(voice)];
    // Nothing is hidden yet: the first move puts it there.
    return fitting(lookFor(key === 'discovery' && blow.at >= 2 ? 'nextMove' : key, voice), blow);
}

// —— For a club player: the problem has a name ——

/** The blows that are after the king himself. */
const HUNTS: ReadonlySet<Blow['motif']> = new Set<Blow['motif']>(['mate', 'checks', 'shelter']);

/**
 * Where the piece a blow is after stands as its line starts: of a king and another piece attacked at once, it is the other that
 * falls. What is attacked on the way, two moves ahead, is not what one is after.
 */
function aimedAt({ motif, at, targets, marks, falls }: Blow): Square | undefined {
    if (HUNTS.has(motif)) return marks?.[0] ?? targets[0]?.square;
    if (falls && at >= 2) return falls.square;
    const i = Math.max(0, targets.findIndex(({ role }) => role !== 'k'));
    return marks?.[i] ?? targets[i]?.square;
}

/** « La cible est sa tour b7. », when it is a piece of the side attacked, and not the king. */
export function targetOf(context: Context, blow: Blow, voice: Voice): Hint | null {
    const at = aimedAt(blow);
    const target = at ? actor(Position.fromFen(context.ply.fen), at) : null;
    return target && target.side !== blow.by && target.role !== 'k' ? { text: speaker(voice)(`La cible est ${nameOf(target, voice)}.`, `Ta cible ? ${capital(nameOf(target, voice))}.`), marks: [target.square] } : null;
}

/** « Il vient de jouer e5 et attaque ton fou f4. Trouve la parade. » */
export function parry(context: Context, mistake: Problem, voice: Voice): Quiz | null {
    const { blow, pressed } = mistake;
    if (!blow) return better(context, mistake, voice);
    const board = Position.fromFen(context.ply.fen);
    const last = lastMove(context);
    const home = aimedAt(blow);
    const target = home ? actor(board, home) : null;
    const say = speaker(voice);
    const me = sideOfFen(context.ply.fen);
    const hunters = target?.side === me ? board.attackers(blow.by, target.square) : [];
    const striker = hunters.includes(last?.to ?? '') ? last!.to : hunters.sort((a, b) => VALUE[board.at(a)!.role] - VALUE[board.at(b)!.role])[0];
    const threat = pressed && target && striker
        ? `${striker === last?.to ? `Il ${say('vient de jouer', 'joue')} ${moveText(last.san)} et` : capital(nameOf(actor(board, striker)!, voice))} attaque ${nameOf(target, voice)}.`
        : blow.motif === 'mate' ? 'Il menace mat.' : `Il menace ${moveText(blow.line.sans[0]!)}${blow.at >= 2 ? `, puis ${moveText(blow.line.sans[blow.at]!)}` : ''}${NAMES[blow.motif] ? ` : ${NAMES[blow.motif]}` : ''}.`;
    return instead(context, voice, { title: say('À toi de parer', 'Que veut-il ?'), text: `${threat} ${say('Trouve la parade.', 'Que réponds-tu ?')}`, hint: wayOf(context, mistake, voice), marks: target?.side === me ? [target.square] : [] });
}

const NAMES: Readonly<Partial<Record<Blow['motif'], string>>> = {
    fork: 'une fourchette', discovery: 'une attaque à la découverte', skewer: 'une enfilade', pin: 'un clouage', guard: 'ton seul défenseur est visé', promotion: 'une dame', shelter: 'l’abri de ton roi',
};

/** What is asked, for a chance: in plain words, or by its name. */
const TASKS: Each<Readonly<Partial<Record<Find, readonly [beginner: string, club: string]>>>> = {
    michel: {
        defender: ['Une de ses pièces n’a qu’un défenseur. Fais-le disparaître.', 'Une de ses pièces n’a qu’un défenseur. Élimine-le.'],
        fork: ['Un de tes coups attaque deux pièces à la fois. Trouve-le.', 'Il y a une fourchette. Trouve-la.'],
        discovery: ['Un de tes coups ouvre la voie à une autre de tes pièces. Trouve-le.', 'Il y a une attaque à la découverte. Trouve-la.'],
        skewer: ['Deux de ses pièces sont sur la même ligne. Attaque celle de devant.', 'Il y a une enfilade. Trouve-la.'],
        pin: ['Un de tes coups empêche une de ses pièces de bouger. Trouve-le.', 'Il y a un clouage. Trouve-le.'],
        checks: ['Son roi n’a plus d’abri. Trouve l’échec qui fait mal.', 'Son roi n’a plus d’abri. Trouve le premier échec.'],
        shelter: ['Son roi se cache derrière ses pions. Casse son abri.', 'Son roi se cache derrière ses pions. Trouve la percée.'],
        promotion: ['Un de tes pions peut aller à dame. Pousse-le.', 'Un de tes pions peut aller à dame. Pousse-le.'],
        checkFirst: ['Un échec d’abord, et une de ses pièces tombe. Lequel ?', 'Un échec d’abord, et une de ses pièces tombe. Lequel ?'],
        retake: ['Il vient de prendre. Reprends.', 'Il vient de prendre. Trouve la bonne reprise.'],
    },
    vera: {
        defender: ['Laquelle de ses pièces n’a qu’un défenseur ? Fais-le disparaître.', 'Laquelle de ses pièces n’a qu’un défenseur ? Élimine-le.'],
        fork: ['Quel coup attaque deux pièces à la fois ?', 'Il y a une fourchette. Où ?'],
        discovery: ['Quel coup ouvre la voie à une autre de tes pièces ?', 'Il y a une attaque à la découverte. Laquelle ?'],
        skewer: ['Deux de ses pièces sont sur la même ligne. Comment attaquer celle de devant ?', 'Il y a une enfilade. Où ?'],
        pin: ['Quel coup empêche une de ses pièces de bouger ?', 'Il y a un clouage. Où ?'],
        checks: ['Son roi n’a plus d’abri. Quel échec fait mal ?', 'Son roi n’a plus d’abri. Quel échec d’abord ?'],
        shelter: ['Son roi se cache derrière ses pions. Comment entrer ?', 'Son roi se cache derrière ses pions. Par où percer ?'],
        promotion: ['Lequel de tes pions peut aller à dame ? Pousse-le.', 'Lequel de tes pions peut aller à dame ? Pousse-le.'],
        checkFirst: ['Un échec d’abord, et une de ses pièces tombe. Lequel ?', 'Un échec d’abord, et une de ses pièces tombe. Lequel ?'],
        retake: ['Il vient de prendre. Avec quoi reprends-tu ?', 'Il vient de prendre. Quelle est la bonne reprise ?'],
    },
};

/** A blow that the first move only brings nearer: « Un de tes coups menace une fourchette. Trouve-le. » */
const COMING: Readonly<Partial<Record<Blow['motif'], string>>> = { fork: 'une fourchette', discovery: 'une découverte', skewer: 'une enfilade', pin: 'un clouage', guard: 'son seul défenseur', trap: 'une pièce sans issue' };

/** « Un de tes coups attaque sa dame. Trouve-le. » */
export function seize(context: Context, mistake: Problem, voice: Voice): Quiz | null {
    const { blow } = mistake;
    if (!blow) return better(context, mistake, voice);
    const plain = voice.level === 'debutant';
    const key = findOf(blow);
    // Two moves ahead: more than a beginner is asked for.
    const ahead = (blow.at >= 2 || !!blow.next) && !['mate', 'checkFirst', 'checks'].includes(key);
    if (ahead && plain) return null;
    const prey = preyOf(blow);
    const target = own(prey, voice);
    const mates = Math.ceil(blow.line.moves.length / 2);
    const coming = COMING[blow.motif];
    const say = speaker(voice);
    const first = say('Trouve le premier.', 'Quel est le premier ?');
    const inMoves = (at: number) => `en ${NUMBER[at / 2 + 1] ?? at / 2 + 1} coups`;
    const task = key === 'mate' && blow.next ? say('Un de tes coups menace mat. Trouve-le.', 'Quel coup menace mat ?')
        : key === 'nextMove' || (ahead && !blow.next && (key === 'defender' || key === 'trap')) ? `Une de ses pièces tombe ${inMoves(blow.takes ?? blow.at)}. ${first}`
        : key === 'promotion' && isHeldUp(blow) ? `${say('Un de tes pions peut aller à dame.', 'Lequel de tes pions peut aller à dame ?')} Ouvre-lui la voie.`
        : ahead && coming ? (blow.next ? say(`Un de tes coups menace ${coming}. Trouve-le.`, `Quel coup menace ${coming} ?`) : `Il y a ${coming} à jouer, ${inMoves(blow.at)}. ${first}`)
        : key === 'mate' ? (mates > 1 ? `Tu peux mater en ${NUMBER[mates] ?? mates} coups. ${first}` : `Tu peux mater tout de suite. ${say('Trouve comment.', 'Comment ?')}`)
        : key === 'attack' || (key === 'chase' && plain) ? say(`Un de tes coups attaque ${target}. Trouve-le.`, `Quel coup attaque ${target} ?`)
        : key === 'chase' ? say(`Un de tes coups gagne un temps sur ${target}. Trouve-le.`, `Quel coup gagne un temps sur ${target} ?`)
        : key === 'trap' ? `${capital(target)} n’a presque plus de cases. ${say(`Enferme-${it(prey)}.`, 'Comment l’enfermer ?')}`
        : TASKS[speaking(voice)][key]?.[plain ? 0 : 1] ?? say('Une de ses pièces est en prise. Prends-la.', 'Laquelle de ses pièces est en prise ? Prends-la.');
    const hint = targetOf(context, blow, voice) ?? { text: aimOf(blow, voice), marks: [] };
    return instead(context, voice, {
        title: key === 'retake' ? say('À toi de reprendre', 'Avec quoi reprendre ?') : say('À toi de trouver', 'Que joues-tu ?'),
        text: key === 'retake' ? task : fitting(task, blow),
        hint: hint.text,
        marks: hint.marks,
    });
}

const yes = ({ san }: Move, voice: Voice): string => speaker(voice)(`Oui, ${frenchMove(san)} !`, `Exact : ${frenchMove(san)}`);

/**
 * « Comment punit-il Cf4 ? »: the move the opponent has now, on his side of the board.
 * @param rival another one, as good
 */
export function punish(context: Context, { blow }: Mistake, rival: Uci | null, voice: Voice): Quiz | null {
    const { ply } = context;
    const played = moveOf(ply.fen, ply.uci);
    const best = played && moveOf(played.after, blow?.line.moves[0]);
    if (!played || !best || !blow || played.after !== blow.line.fen) return null;
    const board = Position.fromFen(played.after);
    const home = aimedAt(blow);
    const target = home ? actor(board, home) : null;
    const say = speaker(voice);
    const hint = target?.side === played.color ? say(`Ce qu’il vise : ${nameOf(target, voice)}.`, `Que vise-t-il ? ${capital(nameOf(target, voice))}.`) : say('Regarde ses échecs, puis ses prises.', 'Quels échecs a-t-il ? Et quelles prises ?');
    // Another piece that takes as well, another move that mates, the engine's own choice, and its second when it is as good: right too.
    const engine = ply.evidence?.reply?.moves[0];
    const takes = best.captured && (blow.motif === 'take' || blow.motif === 'retake') && blow.at === 0;
    const as = takes ? see(board, best.from, best.to, true) : 0;
    const also = legalMoves(played.after).filter(({ lan, san, from, to, captured }) => lan !== best.lan && (best.san.includes('#') ? san.includes('#') : lan === rival || lan === engine || (takes && captured && to === best.to && see(board, from, to, true) >= as - 0.5)));
    return {
        does: 'play',
        side: best.color,
        after: [ply.uci],
        title: say(`Comment punit-il ${frenchMove(played.san)} ?`, `Et après ${frenchMove(played.san)} ?`),
        text: say('Mets-toi à sa place : joue son coup sur l’échiquier.', 'À sa place, que jouerais-tu ? Joue son coup sur l’échiquier.'),
        answers: [best.lan, ...also.map(({ lan }) => lan)],
        hints: [{ text: hint, marks: target?.side === played.color ? [target.square] : [] }, whoPlays(best, voice)],
        shown: 'why',
        tell: (found) => {
            const other = also.find(({ lan }) => lan === found);
            if (!other) return SILENT;
            const text = best.san.includes('#') ? `${moveText(other.san)} mate aussi, comme ${moveText(best.san)}.`
                : other.lan === engine ? `${moveText(other.san)} est fort aussi. ${say('Le plus simple :', 'Plus simple ?')} ${moveText(best.san)}.` : `${moveText(other.san)} est presque aussi fort. ${say('Le plus précis :', 'Plus précis ?')} ${moveText(best.san)}.`;
            return { title: yes(other, voice), text, shapes: [] };
        },
        wrong: (uci) => notThat(moveOf(played.after, uci), best, 'Il a mieux.', hint, voice),
    };
}

// —— The rest of a combination ——

/** What the player had to have seen before playing a combination: the answer that does not take back. */
export function followUp(context: Context, voice: Voice): Quiz | null {
    const { ply } = context;
    const [answer, next] = ply.evidence?.reply?.moves ?? [];
    const played = moveOf(ply.fen, ply.uci);
    const reply = played && moveOf(played.after, answer);
    const best = reply && moveOf(reply.after, next);
    if (!played || !reply || !best || reply.to === played.to || !reply.captured || !best.captured || best.to === reply.to) return null;
    const board = Position.fromFen(best.after);
    const target = board.attacks(best.to).map((square) => actor(board, square)).filter((piece): piece is Actor => !!piece && piece.side !== best.color && VALUE[piece.role] >= 5)[0];
    if (!target) return null;
    const sketch = new Sketch(best.after);
    sketch.line(best.to, target.square, 'idea');
    sketch.ring(target.square, 'idea');
    const say = speaker(voice);
    const text = say(`${moveText(best.san)} d’abord : tu prends en attaquant ${nameOf(target, voice)}, et tu reprendras en ${reply.to} ensuite.`, `${moveText(best.san)} d’abord : tu prends en attaquant ${nameOf(target, voice)}. Et ${reply.to} ? Tu reprendras ensuite.`);
    const taken = actor(Position.fromFen(reply.before), reply.to)!;
    const hint = say('Avant de reprendre, cherche une prise qui attaque.', 'Avant de reprendre : quelle autre prise attaque ?');
    return {
        does: 'play',
        side: best.color,
        after: [ply.uci, reply.lan],
        title: say(`Et sur ${aside(reply.san, reply.color)} ?`, `Et après ${aside(reply.san, reply.color)} ?`),
        text: say(`${moveText(played.san)} est fort si tu as vu la suite. Il prend ${nameOf(taken, voice)} : que joues-tu ?`, `${moveText(played.san)} est fort si tu as vu la suite. L’as-tu vue ? Il prend ${nameOf(taken, voice)} : à toi.`),
        answers: [best.lan],
        hints: [{ text: hint, marks: [] }, whoPlays(best, voice)],
        shown: null,
        tell: (found) => ({ title: found ? yes(best, voice) : `C’était ${frenchMove(best.san)}`, text, shapes: sketch.done() }),
        wrong: (uci) => notThat(moveOf(reply.after, uci), best, say('Il y a plus fort.', 'Il y a mieux.'), hint, voice),
    };
}
