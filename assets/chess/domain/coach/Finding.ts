import type { Move } from 'chess.js';
import { see } from '../board/Exchange.ts';
import { legalMoves } from '../board/Legal.ts';
import { Position, VALUE } from '../board/Position.ts';
import type { Uci } from '../types.ts';
import { type Find, findOf, it, own, preyOf } from './Lessons.ts';
import type { Blow, Mistake, Remedy } from './Mistake.ts';
import type { Quiz, Said } from './Quiz.ts';
import { actor, type Actor, type Context, lastMove, play, sideOfFen } from './Scene.ts';
import { Sketch } from './Sketch.ts';
import { aside, capital, frenchMove, move as moveText, nameOf, NUMBER, type Voice } from './Voice.ts';

/**
 * The questions answered by a move. A club player is told what the problem is, a threat to parry, a fork to play, a move of
 * his that has to be punished, and finds the move; a strong one only gets the board. The answer is played out as Michel
 * shows it when he is asked (Demonstration.ts).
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
    const piece = `C’est ${nameOf(pieceOf(best), voice)} qui joue.`;
    return {
        does: 'play',
        side: best.color,
        after: [],
        title,
        text,
        answers: [best.lan],
        hints: [{ text: hint, marks }, { text: piece, marks: [best.from] }],
        shown: 'play',
        tell: () => SILENT,
        wrong: (uci) => notThat(moveOf(ply.fen, uci), best, 'Il y a plus fort.', hint),
    };
}

/** « Fxd5 ? Il y a plus fort. … »; the right thing taken with the wrong piece is half the answer. */
const notThat = (tried: Move | null, best: Move, more: string, hint: string): string =>
    `${moveText(tried?.san ?? '')} ? ${tried?.captured && best.captured && tried.to === best.to ? 'La bonne cible, mais pas avec cette pièce.' : `${more} ${hint}`}`;

// —— For a strong player: the board, and nothing else ——

/** « Trouve mieux que Cc3 » */
export function better(context: Context, mistake: Mistake, voice: Voice): Quiz | null {
    const { ply } = context;
    const last = lastMove(context);
    const strong = voice.level === 'confirme';
    return instead(context, voice, {
        title: `Trouve mieux que ${frenchMove(play(ply.fen, ply.uci)?.san ?? '')}`,
        text: `${last ? `Il vient de jouer ${moveText(last.san)}. ` : ''}Joue ton coup sur l’échiquier.`,
        hint: strong && mistake.cause === 'chance' && mistake.blow ? AIMS[findOf(mistake.blow)] : wayOf(context, mistake),
    });
}

/** What the better move does, without saying which it is. */
const WAYS: Readonly<Record<Remedy['does'], string>> = {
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
};
const CENTRE: ReadonlySet<string> = new Set(['d4', 'e4', 'd5', 'e5']);

/** The way, and where it has no name, what the move itself does. */
function wayOf({ ply }: Context, { remedy, cause }: Mistake): string {
    const best = remedy && remedy.does !== 'plain' ? null : moveOf(ply.fen, ply.evidence?.best?.moves[0]);
    if (!best) return WAYS[remedy?.does ?? 'plain'];
    if (best.san.includes('+')) return WAYS.check;
    if (best.captured) return 'Regarde d’abord tes prises.';
    if (cause === 'enPrise' || cause === 'exchange') {
        // Nothing to parry: any sound move would have done.
        if (best.piece === 'p' && CENTRE.has(best.to)) return 'Un de tes pions peut occuper le centre.';
        if ((best.piece === 'n' || best.piece === 'b') && best.from[1] === (best.color === 'w' ? '1' : '8')) return 'Une de tes pièces attend encore de sortir.';
        return 'Un coup calme suffit : rien ne pressait.';
    }
    const after = Position.fromFen(best.after);
    const pressed = after.attackedEnemies(best.to).some(([square, { role, side }]) => VALUE[role] > VALUE[best.piece] || !after.attackers(side, square).length);
    return pressed ? 'Un de tes coups attaque à son tour.' : WAYS.plain;
}

/** What there is to look for, for a chance. */
const AIMS: Readonly<Record<Find, string>> = {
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
};

// —— For a club player: the problem has a name ——

/** « Il vient de jouer e5 et attaque ton fou f4. Trouve la parade. » */
export function parry(context: Context, mistake: Mistake, voice: Voice): Quiz | null {
    const { blow, pressed } = mistake;
    if (!blow) return better(context, mistake, voice);
    const board = Position.fromFen(context.ply.fen);
    const last = lastMove(context);
    const home = blow.marks?.[0] ?? blow.targets[0]?.square;
    const target = home ? actor(board, home) : null;
    const me = sideOfFen(context.ply.fen);
    const hunters = target?.side === me ? board.attackers(blow.by, target.square) : [];
    const striker = hunters.includes(last?.to ?? '') ? last!.to : hunters.sort((a, b) => VALUE[board.at(a)!.role] - VALUE[board.at(b)!.role])[0];
    const threat = pressed && target && striker
        ? `${striker === last?.to ? `Il vient de jouer ${moveText(last.san)} et` : capital(nameOf(actor(board, striker)!, voice))} attaque ${nameOf(target, voice)}.`
        : blow.motif === 'mate' ? 'Il menace mat.' : `Il menace ${moveText(blow.line.sans[0]!)}${blow.at >= 2 ? `, puis ${moveText(blow.line.sans[blow.at]!)}` : ''}${NAMES[blow.motif] ? ` : ${NAMES[blow.motif]}` : ''}.`;
    return instead(context, voice, { title: 'À toi de parer', text: `${threat} Trouve la parade.`, hint: wayOf(context, mistake), marks: target?.side === me ? [target.square] : [] });
}

const NAMES: Readonly<Partial<Record<Blow['motif'], string>>> = {
    fork: 'une fourchette', discovery: 'une attaque à la découverte', skewer: 'une enfilade', pin: 'un clouage', guard: 'ton seul défenseur est visé', promotion: 'une dame', shelter: 'l’abri de ton roi',
};

/** What is asked, for a chance: in plain words, or by its name. */
const TASKS: Readonly<Partial<Record<Find, readonly [beginner: string, club: string]>>> = {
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
    nextMove: ['Une de ses pièces tombe en deux coups. Trouve le premier.', 'Une de ses pièces tombe en deux coups. Trouve le premier.'],
};

/** A blow that the first move only brings nearer: « Un de tes coups menace une fourchette. Trouve-le. » */
const COMING: Readonly<Partial<Record<Blow['motif'], string>>> = { fork: 'une fourchette', discovery: 'une découverte', skewer: 'une enfilade', pin: 'un clouage', guard: 'son seul défenseur', trap: 'une pièce sans issue' };

/** « Un de tes coups attaque sa dame. Trouve-le. » */
export function seize(context: Context, mistake: Mistake, voice: Voice): Quiz | null {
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
    const task = ahead && coming ? (blow.next ? `Un de tes coups menace ${coming}. Trouve-le.` : `Il y a ${coming} à jouer, en deux coups. Trouve le premier.`)
        : key === 'mate' ? (mates > 1 ? `Tu peux mater en ${NUMBER[mates] ?? mates} coups. Trouve le premier.` : 'Tu peux mater tout de suite. Trouve comment.')
        : key === 'chase' ? (plain ? `Un de tes coups attaque ${target}. Trouve-le.` : `Un de tes coups gagne un temps sur ${target}. Trouve-le.`)
        : key === 'attack' ? `Un de tes coups attaque ${target}. Trouve-le.`
        : key === 'trap' ? `${capital(target)} n’a presque plus de cases. Enferme-${it(prey)}.`
        : TASKS[key]?.[plain ? 0 : 1] ?? 'Une de ses pièces est en prise. Prends-la.';
    const seen = Position.fromFen(context.ply.fen);
    const at = blow.marks?.[0] ?? prey.square;
    const there = seen.at(at)?.side === prey.side && prey.role !== 'k' ? at : null;
    return instead(context, voice, { title: key === 'retake' ? 'À toi de reprendre' : 'À toi de trouver', text: task, hint: there ? `La cible est ${nameOf(actor(seen, there)!, voice)}.` : AIMS[key], marks: there ? [there] : [] });
}

/** The blows that are after the king himself. */
const HUNTS: ReadonlySet<Blow['motif']> = new Set<Blow['motif']>(['mate', 'checks', 'shelter']);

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
    // Of a king and another piece attacked at once, it is the other that falls.
    const aim = HUNTS.has(blow.motif) ? 0 : Math.max(0, blow.targets.findIndex(({ role }) => role !== 'k'));
    const home = blow.marks?.[aim] ?? blow.targets[aim]?.square;
    const target = home ? actor(board, home) : null;
    const hint = target?.side === played.color ? `Ce qu’il vise : ${nameOf(target, voice)}.` : 'Regarde ses échecs, puis ses prises.';
    // Another piece that takes as well, another move that mates, the engine's own choice, and its second when it is as good: right too.
    const engine = ply.evidence?.reply?.moves[0];
    const takes = best.captured && (blow.motif === 'take' || blow.motif === 'retake') && blow.at === 0;
    const as = takes ? see(board, best.from, best.to, true) : 0;
    const also = legalMoves(played.after).filter(({ lan, san, from, to, captured }) => lan !== best.lan && (best.san.includes('#') ? san.includes('#') : lan === rival || lan === engine || (takes && captured && to === best.to && see(board, from, to, true) >= as - 0.5)));
    return {
        does: 'play',
        side: best.color,
        after: [ply.uci],
        title: `Comment punit-il ${frenchMove(played.san)} ?`,
        text: 'Mets-toi à sa place : joue son coup sur l’échiquier.',
        answers: [best.lan, ...also.map(({ lan }) => lan)],
        hints: [{ text: hint, marks: target?.side === played.color ? [target.square] : [] }, { text: `C’est ${nameOf(pieceOf(best), voice)} qui joue.`, marks: [best.from] }],
        shown: 'why',
        tell: (found) => {
            const other = also.find(({ lan }) => lan === found);
            if (!other) return SILENT;
            const text = best.san.includes('#') ? `${moveText(other.san)} mate aussi, comme ${moveText(best.san)}.`
                : other.lan === engine ? `${moveText(other.san)} est fort aussi. Le plus simple : ${moveText(best.san)}.` : `${moveText(other.san)} est presque aussi fort. Le plus précis : ${moveText(best.san)}.`;
            return { title: `Oui, ${frenchMove(other.san)} !`, text, shapes: [] };
        },
        wrong: (uci) => notThat(moveOf(played.after, uci), best, 'Il a mieux.', hint),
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
    const text = `${moveText(best.san)} d’abord : tu prends en attaquant ${nameOf(target, voice)}, et tu reprendras en ${reply.to} ensuite.`;
    const taken = actor(Position.fromFen(reply.before), reply.to)!;
    const hint = 'Avant de reprendre, cherche une prise qui attaque.';
    return {
        does: 'play',
        side: best.color,
        after: [ply.uci, reply.lan],
        title: `Et sur ${aside(reply.san, reply.color)} ?`,
        text: `${moveText(played.san)} est fort si tu as vu la suite. Il prend ${nameOf(taken, voice)} : que joues-tu ?`,
        answers: [best.lan],
        hints: [{ text: hint, marks: [] }, { text: `C’est ${nameOf(pieceOf(best), voice)} qui joue.`, marks: [best.from] }],
        shown: null,
        tell: (found) => ({ title: found ? `Oui, ${frenchMove(best.san)} !` : `C’était ${frenchMove(best.san)}`, text, shapes: sketch.done() }),
        wrong: (uci) => notThat(moveOf(reply.after, uci), best, 'Il y a plus fort.', hint),
    };
}
