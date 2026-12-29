import type { Move } from 'chess.js';
import { captureGain, enPrise, exposure, isFreeToTake, see } from '../board/Exchange.ts';
import { legalMoves } from '../board/Legal.ts';
import { between, other, Position, type Role, type Side, VALUE } from '../board/Position.ts';
import type { Square, Uci } from '../types.ts';
import { type Blow, type Mistake, oddsOn } from './Mistake.ts';
import type { Hint, Quiz } from './Quiz.ts';
import { actor, type Actor, type Context, lastMove, play, playAll, sideOfFen } from './Scene.ts';
import type { InsightShape, InsightTone } from './Shapes.ts';
import { Sketch } from './Sketch.ts';
import { strike } from './Staging.ts';
import type { Toll } from './Toll.ts';
import { agreed, capital, FEMININE, he, isMine, it, lossText, move as moveText, nameOf, NUMBER, one, own, PLURAL, speaker, times, toneFor, type Voice } from './Voice.ts';

/**
 * The beginner's questions: seeing what stands on the board. He touches a piece, never a move: the one in danger, the one
 * that can take, the one a guard was holding. Each has an answer the board alone gives, checked there (attacks, exchanges,
 * pins): where two pieces could be right, or none, there is no question. Both coaches ask it of the same board: Michel says
 * where to look, Véra asks what there is to see.
 */
export function look(context: Context, mistake: Mistake, voice: Voice): Quiz | null {
    const { blow, cause, fault, moved } = mistake;
    const { uci } = context.ply;
    const say = speaker(voice);
    if (cause === 'endgame' && !blow) return theKing(context, voice);
    if (!blow || blow.next) return null;
    const first = blow.line.moves[0]!;
    const taken = blow.motif === 'take' || blow.motif === 'retake';
    if (cause === 'chance') return blow.at > 0 ? null : blow.motif === 'take' ? prize(context, blow, voice) : blow.motif === 'retake' ? mineToRetake(context, blow, voice) : null;
    if (blow.motif === 'mate') return blow.line.moves.length === 1 ? mating(context, voice) : null;
    if (fault === 'took') return takers(context, mistake, voice);
    const pressed = fault === 'before' && mistake.pressed ? danger(context, blow, voice, { after: [], ...menace(context, blow, voice) }) : null;
    if (pressed || blow.at > 0) return pressed;
    if (taken && fault === 'put') return takers(context, mistake, voice);
    if (taken && (fault === 'left' || fault === 'opened' || fault === 'unpinned')) return danger(context, blow, voice, {
        after: [uci],
        title: say('Qui est en danger ?', 'Qu’as-tu laissé ?'),
        text: say(`${capital(own(moved, voice))} a quitté ${mistake.from}. Quelle pièce a-t-${he(moved)} laissée en danger ? Touche-la.`, `${capital(own(moved, voice))} a quitté ${mistake.from}. Qui n’est plus à l’abri ? Touche la pièce en danger.`),
        why: (target, striker) => say(
            `${capital(own(moved, voice))} ${fault === 'left' ? `${it(target)} défendait` : 'fermait la voie'}. Maintenant, ${nameOf(striker, voice)} ${it(target)} prend.`,
            `Qui ${fault === 'left' ? `${it(target)} défendait` : 'fermait la voie'} ? ${capital(own(moved, voice))}. Maintenant, ${nameOf(striker, voice)} ${it(target)} prend.`,
        ),
    });
    if (blow.motif === 'promotion') return runner(context, blow, voice);
    if (cause === 'time' && blow.targets[0]?.square === moved.square) return chasers(context, first, moved, voice);
    return later(context, blow, voice);
}

// —— The board a question is asked on ——

interface Stand {
    fen: string;
    board: Position;
    me: Side;
    moves: Move[];
}

function stand(context: Context, after: readonly Uci[]): Stand | null {
    const moves = playAll(context.ply.fen, after);
    if (moves.length < after.length) return null;
    const fen = moves.at(-1)?.after ?? context.ply.fen;
    return { fen, board: Position.fromFen(fen), me: sideOfFen(context.ply.fen), moves };
}

type Asked = Pick<Quiz, 'side' | 'after' | 'title' | 'text' | 'answers' | 'hints' | 'tell'> & { all?: boolean; wrong: (piece: Actor) => string };

/** A question answered by touching a piece of one side. */
function touching(at: Stand, voice: Voice, asked: Asked): Quiz {
    const mine = isMine(asked.side, voice);
    const say = speaker(voice);
    return {
        does: 'touch',
        ...asked,
        shown: null,
        wrong: (square) => {
            const piece = actor(at.board, square);
            if (!piece) return say(`Touche une de ${mine ? 'tes' : 'ses'} pièces.`, `Rien ici. Laquelle de ${mine ? 'tes' : 'ses'} pièces ?`);
            if (piece.side !== asked.side) return say(`Cette pièce est à ${mine ? 'lui' : 'toi'}. Cherche parmi les ${mine ? 'tiennes' : 'siennes'}.`, `Cette pièce est à ${mine ? 'lui' : 'toi'}. Laquelle des ${mine ? 'tiennes' : 'siennes'} ?`);
            return asked.wrong(piece);
        },
    };
}

// —— Words ——

/** How a piece takes, for one who is still learning to see it. */
const TAKES: Readonly<Record<Role, string>> = {
    p: 'un pion prend en diagonale', n: 'un cavalier saute en « L »', b: 'un fou suit ses diagonales', r: 'une tour suit sa ligne et sa colonne', q: 'une dame va dans tous les sens', k: 'un roi prend tout autour de lui',
};
const howItTakes = ({ role }: Pick<Actor, 'role'>): string => TAKES[role];

/** « un de tes fous », « ta dame »: the kind of a piece, not which one. */
function kindOf({ role, side }: Actor, board: Position, voice: Voice): string {
    return isAlone({ role, side }, board) ? own({ role, side }, voice) : `${FEMININE.has(role) ? 'une' : 'un'} de ${isMine(side, voice) ? 'tes' : 'ses'} ${PLURAL[role]}`;
}
const isAlone = ({ role, side }: Pick<Actor, 'role' | 'side'>, board: Position): boolean => board.all(side).filter(([, piece]) => piece.role === role).length <= 1;

/** Which kind of piece it is, the last hint: « C’est un de tes fous. »; « Un de tes fous. Lequel ? ». Then how it takes. */
function kindHint(piece: Actor, board: Position, voice: Voice, takes = false): Hint {
    const kind = kindOf(piece, board, voice);
    const how = howItTakes(piece);
    const which = isAlone(piece, board) ? '' : ` ${FEMININE.has(piece.role) ? 'Laquelle' : 'Lequel'} ?`;
    const asked = which ? `${capital(kind)}.${which}` : `Et ${kind} ?`;
    return { text: speaker(voice)(`C’est ${kind}${takes ? ` : ${how}` : ''}.`, takes ? `${asked} ${capital(how)}.` : asked), marks: takes ? [piece.square] : [] };
}

/** Where to look: « Regarde son pion e5 : un pion prend en diagonale. »; « Un pion prend en diagonale. Que vise son pion e5 ? » */
function lookAt(pieces: readonly Actor[], voice: Voice): Hint {
    const names = pieces.map((piece) => nameOf(piece, voice)).join(' et ');
    const how = howItTakes(pieces[0]!);
    return { text: speaker(voice)(`Regarde ${names} : ${how}.`, `${capital(how)}. Que ${pieces.length > 1 ? 'visent' : 'vise'} ${names} ?`), marks: pieces.map(({ square }) => square) };
}

const titleFor = (piece: Actor, found: boolean, voice: Voice): string => (found ? speaker(voice)(`Oui, ${own(piece, voice)} !`, `Exact : ${own(piece, voice)}`) : `C’était ${own(piece, voice)}`);
/** Not that one: back to the board. */
const again = (voice: Voice): string => speaker(voice)('Cherche encore.', 'Et les autres ?');

/** Why a piece falls: nothing guards it, it is worth more than what takes it, or it is attacked more often than it is guarded. */
function whyTaken(board: Position, target: Actor, striker: Actor, voice: Voice): string {
    const say = speaker(voice);
    const { attackers, guards } = oddsOn(board, target.square, striker.square);
    if (!guards) return say(`Rien ne ${it(target)} défend.`, `Qui ${it(target)} défend ? Personne.`);
    if (VALUE[striker.role] < VALUE[target.role]) {
        const dearer = `${one(target)} vaut plus qu’${one(striker)}`;
        return say(`${capital(he(target))} est ${agreed(target, 'défendu')}, mais ${dearer}.`, `${capital(he(target))} est ${agreed(target, 'défendu')} ? Oui. À l’abri ? Non : ${dearer}.`);
    }
    if (attackers <= guards) return '';
    return say(`${capital(he(target))} est ${agreed(target, 'attaqué')} ${times(attackers)} et ${agreed(target, 'défendu')} ${times(guards)}.`, `${capital(NUMBER[attackers] ?? String(attackers))} attaquants, ${guards === 1 ? 'un seul défenseur' : `${NUMBER[guards] ?? guards} défenseurs`} : ${he(target)} tombe.`);
}

/** A line from a piece to another, and the ring around it. */
function drawn(fen: string, from: Square, to: Square, tone: InsightTone): InsightShape[] {
    const sketch = new Sketch(fen);
    sketch.line(from, to, tone);
    sketch.ring(to, tone);
    return sketch.done();
}

/** The pieces that win something by taking on a square, the cheapest first. */
const winners = (board: Position, side: Side, square: Square): Actor[] =>
    board.attackers(side, square).filter((from) => see(board, from, square, true) > 0).map((from) => actor(board, from)!).sort((a, b) => VALUE[a.role] - VALUE[b.role]);

// —— One of mine in danger ——

interface Danger {
    after: Uci[];
    title: string;
    text: string;
    /** Where to look, instead of the attacker. */
    hint?: Hint;
    why?: (target: Actor, striker: Actor) => string;
}

/** The threat there was before the move: « Il vient de jouer e5. Laquelle de tes pièces est en danger ? » */
function menace(context: Context, blow: Blow, voice: Voice): Omit<Danger, 'after'> {
    const last = lastMove(context);
    const fresh = last && Position.fromFen(context.ply.fen).attacks(last.to).includes(blow.marks?.[0] ?? blow.targets[0]!.square);
    const say = speaker(voice);
    return {
        title: say('Que menace-t-il ?', 'Que veut-il ?'),
        text: say(`${fresh ? `Il vient de jouer ${moveText(last.san)}. ` : ''}Laquelle de tes pièces est en danger ? Touche-la.`, `${fresh ? `Il joue ${moveText(last.san)}. ` : ''}Avant de répondre : qu’attaque-t-il ? Touche la pièce en danger.`),
        why: (_, striker) => say(`${capital(nameOf(striker, voice))} l’attaque.`, `${capital(one(striker))} l’attaque.`),
    };
}

/** Which piece of mine can he win? The one the mistake costs, if it is the one most in danger there. */
function danger(context: Context, blow: Blow, voice: Voice, { after, title, text, hint, why }: Danger): Quiz | null {
    const at = stand(context, after);
    if (!at) return null;
    const { board, me, fen } = at;
    const wanted = blow.marks?.[0] ?? blow.targets[0]?.square;
    const [worst, ...rest] = enPrise(board, me);
    // One answer, and one only: two pieces in danger, and the question is another one.
    if (!worst || worst.square !== wanted || rest.some(({ loss }) => loss >= worst.loss)) return null;
    const target = actor(board, worst.square)!;
    const last = at.moves.at(-1) ?? lastMove(context);
    const able = winners(board, other(me), target.square);
    const striker = able.find(({ square }) => square === last?.to) ?? able[0];
    if (!striker) return null;
    const say = speaker(voice);
    const said = [why?.(target, striker) ?? `${capital(nameOf(striker, voice))} l’attaque.`, after.length === 1 ? '' : whyTaken(board, target, striker, voice)].filter(Boolean).join(' ');
    const shapes = drawn(fen, striker.square, target.square, toneFor(other(me), voice));
    return touching(at, voice, {
        side: me,
        after,
        title,
        text,
        answers: [target.square],
        hints: [hint ?? lookAt([striker], voice), kindHint(target, board, voice)],
        tell: (found) => ({ title: titleFor(target, !!found, voice), text: said, shapes }),
        wrong: (piece) => safeOne(board, piece, voice) ?? say(`Rien n’attaque ${nameOf(piece, voice)}. Regarde ${nameOf(striker, voice)} : ${howItTakes(striker)}.`, `Qui attaque ${nameOf(piece, voice)} ? Personne. Que vise ${nameOf(striker, voice)} ?`),
    });
}

/** Why a piece that is attacked is not the one to worry about; null when nothing attacks it. */
function safeOne(board: Position, piece: Actor, voice: Voice): string | null {
    const name = capital(nameOf(piece, voice));
    // In check: there is no denying it.
    if (piece.role === 'k' && board.attackers(other(piece.side), piece.square).length) return speaker(voice)(`${name} est en échec, oui, mais une autre pièce est visée. Cherche encore.`, `${name} ? En échec, oui. Mais qui d’autre est visé ?`);
    if (exposure(board, piece.square) > 0) return speaker(voice)(`${name} est en danger aussi, mais tu as plus à perdre.`, `${name} ? En danger aussi, mais tu as plus à perdre.`) + ` ${again(voice)}`;
    return board.attackers(other(piece.side), piece.square).length ? isHeld(piece, voice) : null;
}
/** « Son pion e5 est attaqué, mais bien défendu. » */
const isHeld = (piece: Actor, voice: Voice): string =>
    `${capital(nameOf(piece, voice))} ${speaker(voice)(`est ${agreed(piece, 'attaqué')}`, `? ${agreed(piece, 'Attaqué')}, oui`)}, mais bien ${agreed(piece, 'défendu')}. ${again(voice)}`;

// —— What he does next ——

/** The answer to the move, played on the board: what does it attack? */
function later(context: Context, blow: Blow, voice: Voice): Quiz | null {
    const reply = blow.line.moves[0]!;
    const after = [context.ply.uci, reply];
    const played = `Il joue ${moveText(blow.line.sans[0]!)}`;
    if (blow.motif === 'guard') return guarded(context, blow, after, voice);
    if ((blow.motif === 'fork' || blow.motif === 'discovery') && blow.targets.length > 1) return both(context, blow, after, played, voice);
    if (blow.motif === 'skewer') return behind(context, blow, after, played, voice);
    if (!['attack', 'chase', 'trap', 'discovery', 'pin'].includes(blow.motif)) return null;
    const uncovered = blow.motif === 'discovery';
    return danger(context, { ...blow, marks: undefined }, voice, {
        after,
        title: speaker(voice)('Que vise-t-il ?', 'Que veut-il ?'),
        text: `${played}${uncovered ? ' et ouvre une ligne' : ''}. ${speaker(voice)('Laquelle de tes pièces est en danger ? Touche-la.', 'Qu’attaque-t-il ? Touche la pièce en danger.')}`,
    });
}

/** Two targets at once: both are to be found. */
function both(context: Context, blow: Blow, after: Uci[], played: string, voice: Voice): Quiz | null {
    const at = stand(context, after);
    if (!at) return null;
    const { board, me, fen } = at;
    const targets = blow.targets.slice(0, 2).map(({ square }) => actor(board, square));
    const [a, b] = targets;
    if (!a || !b || a.side !== me || b.side !== me || a.square === b.square) return null;
    const sketch = new Sketch(fen);
    strike(sketch, { ...blow, marks: undefined }, toneFor(other(me), voice));
    const hunters = blow.motif === 'discovery' && blow.through ? [blow.striker, blow.through] : [blow.striker];
    const names = `${nameOf(a, voice)} et ${nameOf(b, voice)}`;
    const say = speaker(voice);
    const text = a.role === 'k' ? say(`Tu dois répondre à l’échec, et ${nameOf(b, voice)} tombe.`, `Il y a échec : tu dois répondre. Et ${nameOf(b, voice)} ? ${capital(he(b))} tombe.`) : say('Deux menaces, et un seul coup pour y répondre.', 'Combien de coups pour répondre ? Un seul.');
    return touching(at, voice, {
        side: me,
        after,
        title: say('Deux cibles à la fois', 'Combien de cibles ?'),
        text: say(`${played}. Quelles pièces attaque-t-il ? Touche les deux.`, `${played}. Il attaque deux pièces. Lesquelles ? Touche les deux.`),
        answers: [a.square, b.square],
        all: true,
        hints: [lookAt(hunters, voice), { text: say(`L’une des deux est ${own(a, voice)}.`, `${capital(own(a, voice))}, déjà. Et l’autre ?`), marks: [] }],
        tell: (found) => ({ title: found ? say('Oui, les deux !', 'Exact : les deux') : say('Deux cibles à la fois', 'Il y en avait deux'), text: found ? text : `C’étaient ${names}. ${text}`, shapes: sketch.done() }),
        wrong: (piece) => safeOne(board, piece, voice) ?? `${say(`Il n’attaque pas ${nameOf(piece, voice)}.`, `${capital(nameOf(piece, voice))} ? Il ne l’attaque pas.`)} ${again(voice)}`,
    });
}

/** Two pieces on one line: the one behind falls once the first has moved. */
function behind(context: Context, blow: Blow, after: Uci[], played: string, voice: Voice): Quiz | null {
    const at = stand(context, after);
    const [front, back] = at ? blow.targets.map(({ square }) => actor(at.board, square)) : [];
    if (!at || !front || !back || front.side !== at.me || back.side !== at.me) return null;
    const sketch = new Sketch(at.fen);
    strike(sketch, { ...blow, marks: undefined }, toneFor(other(at.me), voice));
    const say = speaker(voice);
    const text = say(`Quand ${own(front, voice)} s’en va, il prend ${nameOf(back, voice)}.`, `${capital(own(front, voice))} s’en va ? Il prend ${nameOf(back, voice)}.`);
    return touching(at, voice, {
        side: at.me,
        after,
        title: say('Et derrière ?', 'Qui est derrière ?'),
        text: say(`${played} et attaque ${own(front, voice)}. Quelle pièce est juste derrière ? Touche-la.`, `${played} et attaque ${own(front, voice)}. ${capital(he(front))} s’écarte : quelle pièce est juste derrière ? Touche-la.`),
        answers: [back.square],
        hints: [{ text: say(`Prolonge la ligne de ${nameOf(blow.striker, voice)} à travers ${own(front, voice)}.`, `La ligne de ${nameOf(blow.striker, voice)} traverse ${own(front, voice)}. Où va-t-elle ?`), marks: [blow.striker.square, front.square] }, kindHint(back, at.board, voice)],
        tell: (found) => ({ title: titleFor(back, !!found, voice), text, shapes: sketch.done() }),
        wrong: (piece) => {
            if (piece.square === front.square) return `${capital(own(front, voice))} est devant. ${say('Regarde plus loin sur la même ligne.', 'Et plus loin, sur la même ligne ?')}`;
            const name = capital(nameOf(piece, voice));
            if (!between(blow.striker.square, piece.square).includes(front.square)) return say(`${name} n’est pas sur cette ligne.`, `${name} ? Pas sur cette ligne.`);
            return say(`${name} est plus loin. Regarde juste derrière ${own(front, voice)}.`, `${name} est plus loin. Qui est juste derrière ${own(front, voice)} ?`);
        },
    });
}

/** The guard taken, or driven away: what was it holding? */
function guarded(context: Context, blow: Blow, after: Uci[], voice: Voice): Quiz | null {
    const at = stand(context, after);
    const guard = blow.through;
    const target = at && actor(at.board, blow.targets[0]!.square);
    if (!at || !guard || !target || target.side !== at.me) return null;
    const taken = at.moves[1]!.to === guard.square;
    const [taker] = winners(at.board, other(at.me), target.square);
    const hunter = taker ?? at.board.attackers(other(at.me), target.square).map((square) => actor(at.board, square)!)[0];
    if (!hunter) return null;
    const before = Position.fromFen(at.moves[1]!.before);
    const say = speaker(voice);
    const text = say(
        `${capital(own(guard, voice))} était ${agreed(guard, 'seul')} à ${it(target)} défendre : ${nameOf(hunter, voice)} peut maintenant ${it(target)} prendre.`,
        `Qui d’autre ${it(target)} défendait ? Personne : ${nameOf(hunter, voice)} peut maintenant ${it(target)} prendre.`,
    );
    return touching(at, voice, {
        side: at.me,
        after,
        title: say(`Que défendait-${he(guard)} ?`, `Que gardait-${he(guard)} ?`),
        text: `${taken ? `Il prend ${nameOf(guard, voice)}` : `Il chasse ${nameOf(guard, voice)}`}. ${say(`Quelle pièce défendait-${he(guard)} ? Touche-la.`, `Quelle pièce n’a plus de défenseur ? Touche-la.`)}`,
        answers: [target.square],
        hints: [lookAt([hunter], voice), kindHint(target, at.board, voice)],
        tell: (found) => ({ title: titleFor(target, !!found, voice), text, shapes: drawn(at.fen, hunter.square, target.square, toneFor(other(at.me), voice)) }),
        wrong: (piece) => {
            if (piece.square === guard.square) return say(`Oui, ${he(guard)} défendait quelque chose. Cherche quoi.`, `Oui, ${he(guard)} défendait quelque chose. Mais quoi ?`);
            if (!before.attackers(at.me, piece.square).includes(guard.square)) return `${capital(own(guard, voice))} ne défendait pas ${nameOf(piece, voice)}. ${again(voice)}`;
            return safeOne(at.board, piece, voice) ?? `${say(`Rien n’attaque ${nameOf(piece, voice)}.`, `Qui attaque ${nameOf(piece, voice)} ? Personne.`)} ${again(voice)}`;
        },
    });
}

// —— One of his that can take ——

/** « Tu viens de prendre en d7. Laquelle de ses pièces peut reprendre ? »; or the square a piece has just been put on. */
function takers(context: Context, mistake: Mistake, voice: Voice): Quiz | null {
    const { moved, took, fault, blow } = mistake;
    const after = [context.ply.uci];
    const at = stand(context, after);
    if (!at) return null;
    const { board, me, fen } = at;
    const target = actor(board, moved.square)!;
    const able = winners(board, other(me), target.square);
    if (!able.length) return null;
    const retakes = fault === 'took' && !!took;
    const best = able.find(({ square }) => square === blow?.line.moves[0]?.slice(0, 2)) ?? able[0]!;
    const say = speaker(voice);
    const lost = retakes && blow?.toll ? lossText(blow.toll, 0, me, voice) : '';
    const cost = lost && say(`Tu perds ${lost}.`, `Que perds-tu ? ${capital(lost)}.`);
    const shapes = (striker: Actor) => drawn(fen, striker.square, target.square, toneFor(other(me), voice));
    return touching(at, voice, {
        side: other(me),
        after,
        title: retakes ? say('Qui peut reprendre ?', 'Et après ta prise ?') : say('Une case sûre ?', 'Sûre, cette case ?'),
        text: retakes ? `Tu viens de prendre en ${target.square}. Laquelle de ses pièces peut reprendre ? Touche-la.` : `${capital(own(target, voice))} est en ${target.square}. Laquelle de ses pièces peut ${it(target)} prendre ? Touche-la.`,
        answers: able.map(({ square }) => square),
        hints: [{ text: say(`Pars de la case ${target.square} : qui la vise, de près ou de loin ?`, `Regarde la case ${target.square}. Qui la vise, de près ou de loin ?`), marks: [target.square] }, kindHint(best, board, voice, true)],
        tell: (found) => {
            const striker = able.find(({ square }) => square === found) ?? best;
            const text = retakes ? `${capital(nameOf(striker, voice))} reprend. ${cost || whyTaken(board, target, striker, voice)}` : `${capital(nameOf(striker, voice))} peut ${it(target)} prendre. ${whyTaken(board, target, striker, voice)}`;
            return { title: titleFor(striker, !!found, voice), text: text.trim(), shapes: shapes(striker) };
        },
        wrong: (piece) => cannotTake(board, piece, target, voice),
    });
}

/** Why a piece touched does not take on a square. */
function cannotTake(board: Position, piece: Actor, target: Actor, voice: Voice): string {
    const name = capital(nameOf(piece, voice));
    const say = speaker(voice);
    if (!board.attackers(piece.side, target.square).includes(piece.square)) return `${name} ne va pas jusqu’en ${target.square}. ${again(voice)}`;
    if (!isFreeToTake(board, piece.square, target.square)) {
        const pinned = `${agreed(piece, 'cloué')} devant ${own({ role: 'k', side: piece.side }, voice)}`;
        return say(`${name} ne peut pas bouger : ${pinned}.`, `${name} peut-${he(piece)} bouger ? Non : ${pinned}.`);
    }
    return say(`${name} pourrait, mais ${he(piece)} serait ${agreed(piece, 'repris')}. Cherche encore.`, `${name} pourrait. Et ensuite ? ${capital(he(piece))} serait ${agreed(piece, 'repris')}.`);
}

/** Where the piece has just been put, it will be driven away: by which one? */
function chasers(context: Context, reply: Uci, moved: Actor, voice: Voice): Quiz | null {
    const after = [context.ply.uci];
    const at = stand(context, after);
    if (!at) return null;
    const { board, me, fen } = at;
    const target = actor(board, moved.square)!;
    // A move that attacks it, and that nothing punishes.
    const chases = legalMoves(fen).filter((move) => {
        if (move.captured || move.promotion) return false;
        const then = Position.fromFen(move.after);
        return then.attackers(other(me), target.square).includes(move.to) && exposure(then, target.square, true) > 0 && exposure(then, move.to, true) <= 0;
    });
    const best = chases.find(({ lan }) => lan === reply);
    if (!best) return null;
    const pieces = [...new Set(chases.map(({ from }) => from))];
    const chaser = actor(board, best.from)!;
    const say = speaker(voice);
    return touching(at, voice, {
        side: other(me),
        after,
        title: say('Une case sûre ?', `Qui peut ${it(target)} chasser ?`),
        text: `${capital(own(target, voice))} est en ${target.square}. Laquelle de ses pièces peut venir l’attaquer ? Touche-la.`,
        answers: pieces,
        hints: [{ text: say(`Cherche un coup à lui qui attaque ${own(target, voice)} sans rien risquer.`, `Lequel de ses coups attaque ${own(target, voice)} sans rien risquer ?`), marks: [target.square] }, { ...kindHint(chaser, board, voice), marks: [chaser.square] }],
        tell: (found) => {
            const move = !found || found === best.from ? best : chases.find(({ from }) => from === found)!;
            const sketch = new Sketch(fen);
            const tone = toneFor(other(me), voice);
            sketch.arrow(move.lan, tone);
            sketch.line(move.to, target.square, tone);
            sketch.ring(target.square, tone);
            return { title: titleFor(actor(board, move.from)!, !!found, voice), text: `${moveText(move.san)} attaque ${own(target, voice)}${say(` : ${he(target)} doit repartir, et c’est un coup de perdu`, `. Que faire ? Repartir : un coup de perdu`)}.`, shapes: sketch.done() };
        },
        wrong: (piece) => `${capital(nameOf(piece, voice))} ne peut pas l’attaquer tout de suite sans risque. ${again(voice)}`,
    });
}

/** « Il peut mater tout de suite. Avec quelle pièce ? » */
function mating(context: Context, voice: Voice): Quiz | null {
    const after = [context.ply.uci];
    const at = stand(context, after);
    const mates = at ? legalMoves(at.fen).filter(({ san }) => san.endsWith('#')) : [];
    const [best] = mates;
    if (!at || !best) return null;
    const { board, me, fen } = at;
    const king = actor(board, board.king(me)!)!;
    const piece = actor(board, best.from)!;
    const say = speaker(voice);
    return touching(at, voice, {
        side: other(me),
        after,
        title: say('Un danger pour ton roi', 'Que risque ton roi ?'),
        text: 'Il peut mater tout de suite. Avec laquelle de ses pièces ? Touche-la.',
        answers: [...new Set(mates.map(({ from }) => from))],
        hints: [{ text: say('Regarde les cases autour de ton roi : qui peut y donner échec ?', 'Regarde autour de ton roi. Qui peut y donner échec ?'), marks: [king.square] }, { ...kindHint(piece, board, voice), marks: [piece.square] }],
        tell: (found) => {
            const mate = mates.find(({ from }) => from === found) ?? best;
            const sketch = new Sketch(fen);
            const tone = toneFor(other(me), voice);
            sketch.arrow(mate.lan, tone);
            sketch.ring(king.square, tone);
            return { title: titleFor(actor(board, mate.from)!, !!found, voice), text: say(`${moveText(mate.san)} : ton roi n’a plus une seule case.`, `${moveText(mate.san)}. Où peut fuir ton roi ? Nulle part.`), shapes: sketch.done() };
        },
        wrong: (touched) => `${capital(nameOf(touched, voice))} ne mate pas. ${say('Regarde autour de ton roi.', 'Qui peut approcher ton roi ?')}`,
    });
}

/** A pawn nothing stops any more. */
function runner(context: Context, blow: Blow, voice: Voice): Quiz | null {
    const after = [context.ply.uci];
    const at = stand(context, after);
    const pawn = at && actor(at.board, blow.line.moves[blow.at]!.slice(0, 2));
    if (!at || pawn?.role !== 'p' || pawn.side === at.me || blow.at > 0) return null;
    const sketch = new Sketch(at.fen);
    sketch.line(pawn.square, `${pawn.square[0]}${pawn.side === 'w' ? 8 : 1}`, toneFor(pawn.side, voice));
    sketch.ring(pawn.square, toneFor(pawn.side, voice));
    const say = speaker(voice);
    return touching(at, voice, {
        side: pawn.side,
        after,
        title: say('Un pion qui file', 'Qui va faire dame ?'),
        text: 'Un de ses pions va devenir une dame. Lequel ? Touche-le.',
        answers: [pawn.square],
        hints: [{ text: say('Cherche le plus avancé : il ne lui reste qu’un pas.', 'Lequel est le plus avancé ? Il ne lui reste qu’un pas.'), marks: [] }, { text: say('C’est celui-ci.', 'Celui-ci. Touche-le.'), marks: [pawn.square] }],
        tell: (found) => ({ title: found ? say('Oui, ce pion !', 'Exact : ce pion') : 'C’était ce pion', text: say(`Plus rien n’arrête ${nameOf(pawn, voice)} : il fait une dame.`, `Qui arrête ${nameOf(pawn, voice)} ? Personne : il fait une dame.`), shapes: sketch.done() }),
        wrong: (piece) => (piece.role === 'p' ? `${capital(nameOf(piece, voice))} a encore du chemin. ${again(voice)}` : say('Cherche parmi ses pions.', 'C’est un pion. Lequel ?')),
    });
}

/** In a pawn ending, the king goes first. */
function theKing(context: Context, voice: Voice): Quiz | null {
    const at = stand(context, []);
    const king = at && actor(at.board, at.board.king(at.me)!);
    if (!at || !king) return null;
    const sketch = new Sketch(at.fen);
    sketch.ring(king.square, toneFor(at.me, voice));
    const say = speaker(voice);
    return touching(at, voice, {
        side: at.me,
        after: [],
        title: 'Qui passe devant ?',
        text: 'C’est une finale. Quelle pièce doit avancer la première ? Touche-la.',
        answers: [king.square],
        hints: [{ text: say('En finale, il ne risque plus le mat : il devient une pièce forte.', 'En finale, qui ne risque plus le mat ? Il devient une pièce forte.'), marks: [] }, { text: say('C’est ton roi.', 'Ton roi. Touche-le.'), marks: [king.square] }],
        tell: (found) => ({ title: titleFor(king, !!found, voice), text: say('Il ouvre la route au pion et repousse le sien. Le pion suit.', 'Que fait-il devant ? Il ouvre la route au pion et repousse le sien.'), shapes: sketch.done() }),
        wrong: () => say('Le pion ne passera pas tout seul. Qui peut l’accompagner ?', 'Le pion passe-t-il tout seul ? Non. Qui peut l’accompagner ?'),
    });
}

// —— Something to take ——

/** One of his pieces is there to take: which one? */
function prize(context: Context, blow: Blow, voice: Voice): Quiz | null {
    const at = stand(context, []);
    if (!at) return null;
    const { board, me, fen } = at;
    const gains = board.all(other(me)).filter(([, { role }]) => role !== 'k').map(([square]) => ({ square, gain: captureGain(board, me, square, true) })).filter(({ gain }) => gain > 0).sort((a, b) => b.gain - a.gain);
    const [top, next] = gains;
    const target = actor(board, blow.targets[0]!.square);
    const striker = actor(board, blow.striker.square);
    if (!top || !target || !striker || top.square !== target.square || (next && next.gain >= top.gain)) return null;
    const say = speaker(voice);
    return touching(at, voice, {
        side: other(me),
        after: [],
        title: say('Une pièce à prendre', 'Que peux-tu prendre ?'),
        text: 'Une de ses pièces est bonne à prendre. Laquelle ? Touche-la.',
        answers: [target.square],
        hints: [lookAt([striker], voice), kindHint(target, board, voice)],
        tell: (found) => ({ title: titleFor(target, !!found, voice), text: `${capital(nameOf(striker, voice))} peut ${it(target)} prendre. ${whyTaken(board, target, striker, voice)}`.trim(), shapes: drawn(fen, striker.square, target.square, toneFor(me, voice)) }),
        wrong: (piece) => {
            const name = nameOf(piece, voice);
            if (piece.role === 'k') return `Un roi ne se prend pas. ${again(voice)}`;
            if (gains.some(({ square }) => square === piece.square)) return say(`Tu peux prendre ${name} aussi, mais il y a mieux.`, `${capital(name)} ? Tu peux, mais il y a mieux.`);
            return board.attackers(me, piece.square).length ? isHeld(piece, voice) : say(`Aucune de tes pièces n’attaque ${name}.`, `Qui attaque ${name} ? Aucune de tes pièces.`);
        },
    });
}

/** He has just taken: which of mine takes back? */
function mineToRetake(context: Context, blow: Blow, voice: Voice): Quiz | null {
    const at = stand(context, []);
    const last = lastMove(context);
    if (!at || !last?.captured) return null;
    const { board, me, fen } = at;
    const target = actor(board, last.to)!;
    const able = winners(board, me, target.square);
    const best = able.find(({ square }) => square === blow.line.moves[0]!.slice(0, 2));
    if (!best) return null;
    const lost: Toll = { lost: [last.captured], won: [] };
    const say = speaker(voice);
    return touching(at, voice, {
        side: me,
        after: [],
        title: say('À toi de reprendre', 'Avec quoi reprendre ?'),
        text: `Il vient de prendre en ${target.square}. Laquelle de tes pièces peut reprendre ? Touche-la.`,
        answers: able.map(({ square }) => square),
        hints: [{ text: say(`Pars de la case ${target.square} : laquelle des tiennes la vise ?`, `Regarde la case ${target.square}. Laquelle des tiennes la vise ?`), marks: [target.square] }, kindHint(best, board, voice, true)],
        tell: (found) => {
            const piece = able.find(({ square }) => square === found) ?? best;
            return { title: titleFor(piece, !!found, voice), text: `${capital(nameOf(piece, voice))} reprend ${own(target, voice)}. ${say('Sinon, il', 'Et sinon ? Il')} a pris ${lossText(lost, 0, me, voice)} pour rien.`, shapes: drawn(fen, piece.square, target.square, toneFor(me, voice)) };
        },
        wrong: (piece) => cannotTake(board, piece, target, voice),
    });
}
