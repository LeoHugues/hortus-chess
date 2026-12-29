import type { Move } from 'chess.js';
import { legalMoves } from '../board/Legal.ts';
import { ALL_SQUARES, distance, fileOf, other, Position, rankOf, type Role, type Side } from '../board/Position.ts';
import type { Square } from '../types.ts';
import type { Service } from './Glance.ts';
import type { Blow, Odds } from './Mistake.ts';
import { exposed, mateName, strike } from './MistakeWords.ts';
import type { Parry } from './Parry.ts';
import { type Actor, actor } from './Scene.ts';
import { net, type Toll, WORTH } from './Toll.ts';
import { capital, FEMININE, givenText, isMine, key, list, lossText, move, nameOf, NOUN, NUMBER, oneMove, onto, piecesText, says, supposing, type Voice, winText } from './Voice.ts';

/**
 * Michel's words while he plays an answer out (Demonstration.ts): each sentence is about the board it is said on, the move
 * just played there, and the last one says what it comes to. In the past for a chance missed: it is no longer there.
 */

const feminine = (piece: { role: Role }) => FEMININE.has(piece.role);
const e = (piece: { role: Role }) => (feminine(piece) ? 'e' : '');
const le = (piece: { role: Role }) => (feminine(piece) ? 'la' : 'le');
const times = (n: number) => (n === 1 ? 'une seule fois' : `${NUMBER[n] ?? n} fois`);
/** « ce pion », « cette tour »: a piece just named, or just played. */
const that = (piece: { role: Role }) => `${feminine(piece) ? 'cette' : 'ce'} ${NOUN[piece.role]}`;

/** A clause as a sentence. Its first letter comes after the tag of a word in colour; a move keeps its own (« c5 attaque… »). */
export const sentenceOf = (clause: string): string => (clause ? `${clause.replace(/^(<b [^>]+>)?(\p{L})/u, (_, tag: string | undefined, first: string) => (tag ?? '') + first.toUpperCase())}.` : '');
/** What an answer leads to: « tu reprends (gxf6), et Fxg4 prend ton fou », « sur Fc5, Fxf7+ prend ton pion ». */
export const leadingTo = (answer: string, next: string): string => `${answer}${/^(si |s’il |sur |même )/.test(answer) ? ',' : ', et'} ${next}`;

/** What it comes to: « … : une pièce de perdue », « …, mais il prendra ta dame ». */
export const comingTo = (clause: string, closing: string): string => `${clause}${!closing ? '' : /^(mais|et) /.test(closing) ? `, ${closing}` : ` : ${closing}`}`;

/** Attacked more often than it is guarded, and guarded all the same: what the eye has to count. */
export const outnumbered = (odds: Odds | undefined): boolean => !!odds && odds.guards > 0 && odds.attackers > odds.guards;

/** The piece a move plays, where it stood. */
const mover = (played: Move): Actor => ({ square: played.from, role: played.piece, side: played.color });
/** The piece a move takes. */
const victimOf = (played: Move): Actor => ({ square: played.flags.includes('e') ? `${played.to[0]}${played.from[1]}` : played.to, role: played.captured!, side: other(played.color) });
export const gives = (played: Move): boolean => /[+#]/.test(played.san);

/** « tu prends », « il prend », « les Noirs prennent »; and what they did. */
type Verb = readonly [now: readonly [string, string, string], then: readonly [string, string, string]];
const TAKES: Verb = [['prends', 'prend', 'prennent'], ['prenais', 'prenait', 'prenaient']];
const TAKES_IT: Verb = [['la prends', 'la prend', 'la prennent'], ['la prenais', 'la prenait', 'la prenaient']];
const RETAKES: Verb = [['reprends', 'reprend', 'reprennent'], ['reprenais', 'reprenait', 'reprenaient']];
const RECOVERS: Verb = [['récupères', 'récupère', 'récupèrent'], ['récupérais', 'récupérait', 'récupéraient']];
const PARRIES: Verb = [['pares', 'pare', 'parent'], ['parais', 'parait', 'paraient']];
const MUST: Verb = [['dois', 'doit', 'doivent'], ['devais', 'devait', 'devaient']];
const ANSWERS: Verb = [['réponds', 'répond', 'répondent'], ['répondais', 'répondait', 'répondaient']];
const PLAYS: Verb = [['joues', 'joue', 'jouent'], ['jouais', 'jouait', 'jouaient']];
const HAS: Verb = [['n’as', 'n’a', 'n’ont'], ['n’avais', 'n’avait', 'n’avaient']];
const CANNOT: Verb = [['ne peux pas', 'ne peut pas', 'ne peuvent pas'], ['ne pouvais pas', 'ne pouvait pas', 'ne pouvaient pas']];
const DOES: Verb = [['ne fais', 'ne fait', 'ne font'], ['ne faisais', 'ne faisait', 'ne faisaient']];
const THREATENS: Verb = [['menaces', 'menace', 'menacent'], ['menaçais', 'menaçait', 'menaçaient']];
const HAS_JUST: Verb = [['viens', 'vient', 'viennent'], ['venais', 'venait', 'venaient']];
const LOSES: Verb = [['perds', 'perd', 'perdent'], ['perdais', 'perdait', 'perdaient']];
const WINS: Verb = [['gagnes', 'gagne', 'gagnent'], ['gagnais', 'gagnait', 'gagnaient']];

/** A blow told move after move: who strikes, who listens, whether it is still there to be struck. */
export class Telling {
    /** @param named the moves are named rather than the pieces that play them: the one to play is what the reader has asked for */
    constructor(private readonly by: Side, private readonly voice: Voice, private readonly past = false, private readonly named = false) {}

    // —— The one who strikes ——

    /** « son pion prend ton fou »; « Cxg5 prend sa dame, que rien ne défend » */
    takes(played: Move, odds?: Odds): string {
        const victim = victimOf(played);
        const why = !odds ? '' : outnumbered(odds) ? `, attaqué${e(victim)} ${times(odds.attackers)} et défendu${e(victim)} ${times(odds.guards)}` : this.named && !odds.guards ? `, que rien ne ${this.when('défend', 'défendait')}` : '';
        return `${this.who(played)} ${this.when('prend', 'prenait')} ${this.name(victim, false)}${played.flags.includes('e') ? ' en passant' : ''}${why}${this.crowned(played)}`;
    }

    /** The piece just talked about: « ton fou le prend », « ton pion prend ce cavalier » */
    takesIt(played: Move, odds: Odds | undefined): string {
        const victim = victimOf(played);
        return `${this.who(played)} ${!odds?.guards || outnumbered(odds) ? `${le(victim)} ${this.when('prend', 'prenait')}` : `${this.when('prend', 'prenait')} ${that(victim)}`}${this.crowned(played)}`;
    }

    /** « sa dame reprend » */
    retakes = (played: Move): string => `${this.who(played)} ${this.when('reprend', 'reprenait')}`;
    /** « ton pion prend son fou en échange » */
    trades = (played: Move): string => `${this.takes(played)} en échange`;
    /** « il reprend aussi (Dxf4) » */
    retakesToo = (played: Move): string => `${this.does(this.by, RETAKES)} aussi (${move(played.san)})`;
    /** Less than has just been lost: « tu récupères un fou pour ta tour » */
    recovers = ({ lost, won }: Toll): string => `${this.does(this.by, RECOVERS)} ${lost[0] === 'q' && lost.length === 1 ? 'une dame' : piecesText(lost)} pour ${givenText(won, this.by, this.voice)}`;

    /** What comes next: « Fxg4 prend ton fou », « Dd3+ donne échec », « Dg5 menace mat (Dg7#) »; nothing when it says nothing. */
    follows(played: Move, mate?: string | null): string {
        if (gives(played)) return this.checks(played);
        if (played.captured) return `${move(played.san)} ${this.when('prend', 'prenait')} ${this.name(victimOf(played), false)}`;
        return mate ? this.menaces(played, mate) : played.promotion ? this.queens(played) : '';
    }

    /** « De3+ donne échec », « Txg5+ prend ton pion avec échec », « a8=D+ : ton pion devient une dame, et donne échec » */
    checks = (played: Move, again = false): string => (played.captured
        ? `${move(played.san)} ${this.when('prend', 'prenait')} ${this.name(victimOf(played), false)} avec ${this.key('échec')}`
        : `${this.playing(played)} ${again ? this.when('redonne', 'redonnait') : this.when('donne', 'donnait')} ${this.key('échec')}`);

    /** The move that prepares the blow: a check, a capture, a piece chased, saved, aimed at or offered; nothing when it cannot be told. */
    sets(played: Move, reply: Move, then: Move, { prelude }: Blow): string {
        if (gives(played)) return this.checks(played);
        if (played.captured) return this.takes(played);
        if (prelude?.kind === 'chase') return this.attacks(played, prelude.piece!);
        if (prelude?.kind === 'saves') return `${move(played.san)} ${this.when('met', 'mettait')} ${this.name(prelude.piece!, false)} à l’abri`;
        const board = Position.fromFen(played.after);
        const aimed = board.attacks(played.to).includes(then.to) ? actor(board, then.to) : null;
        if (aimed && aimed.side !== this.by) return this.attacks(played, aimed);
        // Offered, with something behind it to take back.
        return reply.to === played.to && then.to === played.to ? `${move(played.san)} : ${this.name(mover(then))} ${this.when('protège', 'protégeait')} ${that({ role: played.piece })}` : '';
    }

    attacks = (played: Move, target: Actor): string => `${this.playing(played)} ${this.when('attaque', 'attaquait')} ${this.name(target)}`;
    prepares = (played: Move, next: Move): string => `${this.playing(played)} ${this.when('prépare', 'préparait')} ${move(next.san)}`;
    /** « Cxd5 prend ton pion et menace Cxc7+ », « Dh5 menace mat (Dxf7#) » */
    menaces(played: Move, next: string): string {
        const taking = played.captured ? `${move(played.san)} ${this.when('prend', 'prenait')} ${this.name(victimOf(played), false)} et` : this.playing(played);
        return `${taking} ${this.when('menace', 'menaçait')} ${next.includes('#') ? `${this.key('mat')} (${move(next)})` : move(next)}`;
    }
    /** « Dh6 prépare le mat » */
    closesIn = (played: Move): string => `${move(played.san)} ${this.when('prépare', 'préparait')} ${this.key('le mat')}`;
    /** « De3, puis Txg5+ donne échec »: a move with nothing to say of its own. */
    puts = (played: Move, next: string): string => `${move(played.san)}, puis ${next}`;

    /**
     * The blow itself (MistakeWords.ts), with what it takes on its way: « Cxf7 prend ton pion et attaque ta dame et ta tour
     * h8 en même temps ». @param again its target has just been named @param back it takes back: « Dxc3 reprend et attaque… »
     */
    strikes(blow: Blow, played: Move, again = false, back = false): string {
        const told = strike(blow, this.voice, this.past, again);
        const san = move(played.san);
        if (!(played.captured || played.promotion) || !told.startsWith(san)) return told;
        const rest = told.slice(san.length);
        if (!played.captured) return `${this.playing(played)}${rest.startsWith(' :') ? rest.slice(2) : rest}`;
        return `${san} ${back ? this.when('reprend', 'reprenait') : `${this.when('prend', 'prenait')} ${this.name(victimOf(played), false)}`}${rest.startsWith(' :') ? rest : ` et${rest}`}`;
    }

    /** « son fou prend ton cavalier, le défenseur de ton fou g4 », « d3 chasse ton fou e4, le défenseur de ton pion d5 » */
    disarms(played: Move, next: Move | undefined, { through, targets }: Blow): string {
        const guard = through!;
        const does = played.to === guard.square ? `${this.who(played)} ${this.when('prend', 'prenait')} ${this.name(guard, false)}`
            : `${move(played.san)} ${next?.to === played.to ? this.when('attire', 'attirait') : this.when('chasse', 'chassait')} ${this.name(guard)}`;
        return `${does}, ${this.key('le défenseur')} de ${this.name(targets[0]!)}`;
    }

    /** Taken back, the piece it was after is attacked still: « il reprend, et son pion e5 attaque toujours ton fou f4 » */
    attacksStill = ({ striker, targets }: Blow): string => `${this.does(this.by, RETAKES)}, et ${this.name(striker)} ${this.when('attaque', 'attaquait')} ${this.key('toujours')} ${this.name(targets[0]!)}`;
    /** « Tg8 attaque encore ta dame » */
    chasesOn = (played: Move, target: Actor): string => `${move(played.san)} ${this.when('attaque', 'attaquait')} ${this.key('encore')} ${this.name(target, false)}`;
    /** « ton fou b5 cloue sa tour d7 sur son roi », then « Td1 l’attaque à son tour : elle ne peut pas s’en aller » */
    nails = (pinner: Actor, pinned: Actor, behind: Actor): string => `${this.name(pinner)} ${this.key(this.when('cloue', 'clouait'))} ${this.name(pinned)} sur ${this.name(behind)}`;
    attacksNailed = (played: Move, pinned: Actor): string => `${move(played.san)} l’${this.when('attaque', 'attaquait')} aussi, et ${feminine(pinned) ? 'elle' : 'il'} ${this.when('ne peut', 'ne pouvait')} ${this.key('pas s’en aller')}`;

    /** « b3 : plus rien n’arrête son pion », « b1=D+ : son pion devient une dame » */
    runs = (played: Move): string => `${move(played.san)} : plus rien ${this.when('n’arrête', 'n’arrêtait')} ${this.name(mover(played), false)}`;
    queens = (played: Move): string => `${move(played.san)} : ${this.becomes(played)}`;
    /** « ton pion devient une dame » */
    becomes = (played: Move): string => `${this.name(mover(played), false)} ${this.when('devient', 'devenait')} ${this.crown(played)}`;
    /** « ton pion a7 n’a plus qu’une case à franchir » */
    nearsTheEnd = (played: Move): string => `${this.name(mover(played))} ${this.when('n’a', 'n’avait')} plus ${this.key('qu’une case')} à franchir`;
    /** The new queen is taken at once: « …, mais il la prend (Txa8) »; « il prend cette dame (Txa8), et tu reprends (Fxa8) » */
    losesQueen = (played: Move, reply: Move): string => `${this.queens(played)}, mais ${this.does(reply.color, TAKES_IT)} (${move(reply.san)})`;
    takesBack = (played: Move): string => `${this.does(this.by, RETAKES)} (${move(played.san)})`;

    // —— The one who is struck ——

    /**
     * What he answers, before what comes of it: « tu reprends (gxf6) », « ta dame s’en va (Dc7) », « sur Fc5 » or, to a
     * beginner, « si tu joues Fc5 ».
     * @param supposed he need not take: « si tu reprends (gxf6) »
     */
    answers(reply: Move, last: Move, supposed = false): string {
        const san = `(${move(reply.san)})`;
        const { color } = reply;
        const said = (clause: string) => `${supposed ? supposing(clause) : clause} ${san}`;
        if (reply.captured && reply.to === last.to) return said(last.captured ? this.does(color, RETAKES) : `${this.does(color, TAKES)} ${that({ role: last.promotion ?? last.piece })}`);
        if (reply.captured) return said(`${this.does(color, TAKES)} ${this.name(victimOf(reply), false)}`);
        if (gives(last)) return `${reply.piece === 'k' ? `${this.name(mover(reply), false)} ${this.when('s’écarte', 's’écartait')}` : `${this.does(color, PARRIES)} l’échec`} ${san}`;
        const chased = reply.piece !== 'k' && reply.piece !== 'p' && Position.fromFen(last.after).attackers(this.by, reply.from).length > 0;
        return chased ? `${this.name(mover(reply), false)} ${this.when('s’en va', 's’en allait')} ${san}` : this.on(reply);
    }

    private on = (reply: Move): string => onto(reply.san, reply.color, this.voice, this.past);

    /** « il n’a qu’un coup : Re7 », « ton roi s’écarte (Re7) » */
    isForced(reply: Move, last: Move): string {
        if (legalMoves(last.after).length === 1) return `${this.does(this.loser, HAS)} ${this.key('qu’un coup')} : ${move(reply.san)}`;
        const answer = this.answers(reply, last);
        return answer === this.on(reply) ? `${this.does(this.loser, PLAYS)} ${move(reply.san)}` : answer;
    }

    /**
     * Nothing stops the mate any more: « tu n’as qu’un coup : Cxb8, et Td8# est mat », « le mat est inévitable : après Rh1,
     * Dxg2# est mat ». @param mate the move that gives it, when it comes next
     */
    seals(played: Move, mate: string | null): string {
        const san = move(played.san);
        if (!mate) return `le ${this.key('mat')} est inévitable : ${san} ne fait que le retarder`;
        const next = `${move(mate)} est ${this.key('mat')}`;
        return legalMoves(played.before).length === 1 ? `${this.does(this.loser, HAS)} ${this.key('qu’un coup')} : ${san}, et ${next}` : `le mat est inévitable : après ${san}, ${next}`;
    }

    /** « si tu ne fais rien »: the threat is played as if it were not answered. */
    idle(): string {
        return supposing(`${this.does(this.loser, DOES)} rien`);
    }

    /** « tu ne peux pas reprendre » */
    cannotRetake = (): string => `${this.does(this.loser, CANNOT)} reprendre`;
    /** Two targets; a strong player knows what that means. */
    mustChoose = (): string => (this.voice.level === 'confirme' ? '' : `Deux menaces à la fois, et ${this.key('un seul coup')} pour y répondre.`);
    /** « il ne peut plus bouger »: pinned to its king; or to something worth more, « si son cavalier s’en va, sa dame tombe » */
    isNailed = (pinned: Actor, behind: Actor): string => (behind.role === 'k' ? `${feminine(pinned) ? 'elle' : 'il'} ${this.when('ne peut', 'ne pouvait')} ${this.key('plus bouger')}` : this.uncovers(pinned, behind));
    /** « et il reprendra »: what falls next on that square is not shown. */
    willRetake = (): string => says(this.loser, this.voice, { tu: 'reprendras', il: 'reprendra', ils: 'reprendront' });
    /**
     * What is got back elsewhere with the next move. @param how « tu prendras son pion c4 en échange »; « mais il prendra ta
     * dame », when it is worth more; « et tu prendras ensuite son pion c4 », once the captures that come before are over
     */
    willTake(played: Move, how: 'even' | 'more' | 'then'): string {
        const victim = this.name(victimOf(played));
        const takes = says(played.color, this.voice, { tu: 'prendras', il: 'prendra', ils: 'prendront' });
        return how === 'even' ? `${takes} ${victim} ${this.key('en échange')}` : `${played.color === this.by ? 'et' : 'mais'} ${takes} ${how === 'then' ? 'ensuite ' : ''}${this.key(victim)}`;
    }
    /** « mais son pion h2 deviendra une dame » */
    willQueen = (played: Move): string => `mais ${this.name(mover(played))} deviendra ${this.key(`un${e({ role: played.promotion! })} ${NOUN[played.promotion!]}`)}`;
    /** « Txc3 prend son cavalier avant que ta tour ne tombe »: it was lost where it stood. */
    takesFirst = (played: Move): string => `${this.takes(played)} ${this.key('avant')} que ${this.name(mover(played), false)} ne tombe`;
    /** « Td1 attaque sa tour, clouée sur son roi » */
    attacksPinned = (played: Move, pinned: Actor, behind: Actor): string => `${move(played.san)} ${this.when('attaque', 'attaquait')} ${this.name(pinned, false)}, ${this.key(`cloué${e(pinned)}`)} sur ${this.name(behind, false)}`;
    /** « C’est un sacrifice : tu donnes ta tour contre un cavalier, mais ton attaque vaut plus. » @param toll what the other side makes of it */
    sacrifices({ lost, won }: Toll): string {
        const own = this.voice.viewer === null ? 'leur' : isMine(this.by, this.voice) ? 'ton' : 'son';
        return `C’est ${this.key('un sacrifice')} : ${says(this.by, this.voice, { tu: 'donnes', il: 'donne', ils: 'donnent' })} ${lossText({ lost: won, won: lost }, 1, this.by, this.voice)}, mais ${own} attaque vaut plus.`;
    }
    /** « tu dois t’en occuper tout de suite » */
    mustSee = (): string => `${says(this.loser, this.voice, this.past ? { tu: 'devais t’en occuper', il: 'devait s’en occuper', ils: 'devaient s’en occuper' } : { tu: 'dois t’en occuper', il: 'doit s’en occuper', ils: 'doivent s’en occuper' })} ${this.key('tout de suite')}`;
    /** « ton fou doit fuir : un coup de perdu pour toi » */
    mustFlee = (piece: Actor): string => `${this.name(piece, false)} ${this.when('doit', 'devait')} fuir : ${this.tempo()}`;
    /** « ton fou doit fuir quand même : ton échange n’a rien réglé » */
    mustFleeStill = (piece: Actor): string => `${this.name(piece, false)} ${this.when('doit', 'devait')} fuir quand même : ${isMine(this.loser, this.voice) ? 'ton ' : this.voice.viewer === null ? 'l’' : 'son '}échange ${this.when('n’a', 'n’avait')} ${this.key('rien réglé')}`;
    /** « un coup de perdu pour toi », « un temps de gagné » */
    tempo = (): string => this.key(`${oneMove(this.voice)} de ${isMine(this.by, this.voice) ? 'gagné' : 'perdu'}${this.voice.viewer === null || this.voice.level === 'confirme' ? '' : ' pour toi'}`);

    /** « si ta dame s’en va, ta tour b8 tombe » */
    uncovers = (front: Actor, behind: Actor): string => `si ${this.name(front, false)} ${this.when('s’en va', 's’en allait')}, ${this.name(behind)} ${this.key(this.when('tombe', 'tombait'))}`;
    /** « ton roi est resté au centre », « ton roi n’a plus d’abri ». @param known it has just been named: « il est resté au centre » */
    bare(king: Actor, known = false): string {
        const home = rankOf(king.square) === (king.side === 'w' ? 0 : 7) && [3, 4].includes(fileOf(king.square));
        return `${known ? 'il' : this.name(king)} ${home ? `${this.when('est', 'était')} resté ${this.key('au centre')}` : `${this.when('n’a', 'n’avait')} ${this.key('plus d’abri')}`}`;
    }
    /** « ton roi n’a plus ses pions pour l’abriter » */
    unshelters = (king: Actor): string => `${this.name(king)} ${this.when('n’a', 'n’avait')} ${this.key('plus ses pions')} pour l’abriter`;

    // —— What it comes to ——

    /** « une pièce de perdue », « tu perds ta tour contre un cavalier », « tu gagnais la dame ». @param verb a verb in any case */
    tally({ lost, won }: Toll, verb = false): string {
        const mine = isMine(this.by, this.voice);
        const [only] = lost;
        const single = lost.length === 1 && !won.length;
        const minor = single && (only === 'n' || only === 'b');
        // There is only one queen: « tu perds ta dame », and not « une dame de perdue ».
        if (single && only !== 'q' && !verb && !this.past && this.voice.viewer !== null) return this.key(`${minor ? 'une pièce' : `un${e({ role: only! })} ${NOUN[only!]}`} de ${mine ? 'gagné' : 'perdu'}${minor ? 'e' : e({ role: only! })}`);
        const gain = Math.max(1, Math.round(net({ lost, won })));
        const what = minor ? 'une pièce' : mine || this.voice.viewer === null ? winText({ won: lost, lost: won }, gain) : lossText({ lost, won }, gain, this.loser, this.voice);
        return this.key(`${mine ? this.does(this.by, WINS) : this.does(this.loser, LOSES)} ${what}`);
    }

    /** « au bout du compte, tu perds ta dame contre une tour »: more than the board shows yet. */
    inTheEnd = (toll: Toll): string => `au bout du compte, ${this.tally(toll, true)}`;

    /** « les comptes sont bons »: what has just been lost is got back elsewhere. */
    settles = (): string => `les comptes ${this.when('sont', 'étaient')} ${this.key('bons')}`;
    /** « c’est (un simple échange) » */
    comes = (): string => this.when('c’est', 'c’était');
    /** « un simple échange »; for a move that has taken something itself, « au bout du compte, tu n’as rien gagné » */
    evens = (took: boolean): string => (took ? `au bout du compte, ${this.does(this.loser, HAS)} ${this.key('rien gagné')}` : `un ${this.key('simple échange')}`);

    /**
     * A check, and no square left: « Td8# : ton roi est en échec, et tes propres pions l’enferment. C’est le mat du couloir. »
     * What makes it one is what the eye has to find: the piece it cannot take, its own pieces around it, or squares all guarded.
     */
    mates(played: Move, theme: Blow['theme']): string[] {
        const board = Position.fromFen(played.after);
        const king = actor(board, board.king(this.loser)!)!;
        const [checker] = board.checkers();
        const backer = checker && distance(checker, king.square) === 1 ? board.attackers(this.by, checker)[0] : undefined;
        const around = ALL_SQUARES.filter((square) => distance(square, king.square) === 1 && square !== checker);
        const walls = around.flatMap((square) => (board.at(square)?.side === this.loser ? [board.at(square)!] : []));
        const why = backer ? `il ne ${this.when('peut', 'pouvait')} pas prendre ${this.name(actor(board, checker!)!, false)}, que ${this.name(actor(board, backer)!)} ${this.when('protège', 'protégeait')}`
            : walls.length > 1 && walls.length * 2 >= around.length ? `${isMine(this.loser, this.voice) ? 'tes' : 'ses'} propres ${walls.every(({ role }) => role === 'p') ? 'pions' : 'pièces'} l’${this.when('enferment', 'enfermaient')}`
                : `toutes ses cases ${this.when('sont', 'étaient')} gardées`;
        return [`${move(played.san)} : ${this.name(king, false)} ${this.when('est', 'était')} en échec, et ${why}.`, `C’${this.when('est', 'était')} ${theme ? `le ${this.key(mateName(theme))}` : this.key('mat')}.`];
    }

    // —— The game drawn ——

    /**
     * « Son roi ne peut aller nulle part : ta dame garde g7, g8 et h7. Il n’est pas en échec : c’est pat, partie nulle. »
     * @param guard the piece that keeps all of these squares by itself
     */
    stalemates(king: Actor, free: readonly Square[], guard: Actor | null): string[] {
        const where = free.length && free.length <= 3 ? `ne peut aller ${free.length === 1 ? 'qu’' : ''}${free.map((square) => `${free.length === 1 ? '' : 'ni '}en ${square}`).join(', ')}` : '';
        const shut = guard && free.length > 1 ? `${this.name(king)} ne peut aller ${this.key('nulle part')} : ${this.name(guard, false)} garde ${list([...free].sort())}`
            : !free.length ? `${this.name(king)} est enfermé par ses propres pièces` : free.length === 1 ? `${this.name(king)} n’aurait que la case ${free[0]}, et elle est ${this.key('gardée')}` : where ? `${this.name(king)} ${where} : ces cases sont ${this.key('gardées')}` : `toutes les cases autour de ${this.name(king)} sont ${this.key('gardées')}`;
        return [sentenceOf(shut), `Il n’est pas en échec : c’est ${this.key('pat')}, partie nulle.`];
    }
    /** Not enough left to mate with. */
    runsOut = (): string => `Il ne reste plus assez de pièces pour faire ${this.key('mat')} : partie nulle.`;
    isDrawn = (): string => `La partie est ${this.key('nulle')}.`;
    /** « Rd6 : ton roi passe devant ton pion e4, et lui ouvre la route. » */
    leads = (played: Move, pawn: Actor): string => sentenceOf(`${move(played.san)} : ${this.name(mover(played), false)} ${this.key('passe devant')} ${this.name(pawn)}, et lui ouvre la route`);
    /** « Re7 : son roi se met devant ton pion e5, et lui barre la route. » */
    blocks = (played: Move, pawn: Actor): string => sentenceOf(`${move(played.san)} : ${this.name(mover(played))} se met devant ${this.name(pawn)}, et lui ${this.key('barre la route')}`);

    // —— What there is to see before a move ——

    /** « son fou g4 n’est pas défendu », « ton pion e5 attaque son cavalier f6 » */
    exposes(victim: Actor, taker: Actor, odds: Odds | undefined): string {
        if (!odds?.guards) return `${this.name(victim)} ${this.when('n’est', 'n’était')} ${this.key(`pas défendu${e(victim)}`)}`;
        if (outnumbered(odds)) return `${this.name(victim)} ${this.when('est', 'était')} attaqué${e(victim)} ${times(odds.attackers)}, et défendu${e(victim)} ${this.key(times(odds.guards))}`;
        return `${this.name(taker)} ${this.key(this.when('attaque', 'attaquait'))} ${this.name(victim)}`;
    }

    /** « il vient de prendre ton pion en d4 » */
    hasTaken = (last: Move): string => `${this.does(this.loser, HAS_JUST)} de prendre ${this.name(victimOf(last), false)} en ${this.key(last.to)}`;
    /** « son pion vient de devenir une dame en a8 » */
    hasCrowned = (last: Move): string => `${this.name(mover(last), false)} vient de devenir ${this.crown(last)} en ${last.to}`;
    /** « son cavalier f6 protège son fou g4 » */
    guards = (guard: Actor, guarded: Actor): string => `${this.name(guard)} ${this.key(this.when('protège', 'protégeait'))} ${this.name(guarded)}`;

    /** « son pion e5 attaque ton fou f4 », « il menace mat (Dxf7#) », « il menace Dh4+ », « il menace Txd2, puis Dxc4 » */
    threatens(passed: Move, then: Move | null = null): string {
        if (then) return `${this.does(this.by, THREATENS)} ${move(passed.san)}, puis ${move(then.san)}`;
        if (passed.san.includes('#')) return `${this.does(this.by, THREATENS)} ${this.key('mat')} (${move(passed.san)})`;
        if (!passed.captured) return passed.promotion ? `${this.name(mover(passed))} ${this.when('va', 'allait')} devenir ${this.crown(passed)}` : `${this.does(this.by, THREATENS)} ${move(passed.san)}`;
        return `${this.name(mover(passed))} ${this.key(this.when('attaque', 'attaquait'))} ${this.name(victimOf(passed))}`;
    }

    /**
     * What a move does about a threat: « ton cavalier prend ce pion », « ton fou lui barre la route », « maintenant, sur
     * Txd2, Cxd2 reprend ». @param parry nothing on the board stops it: the move threatens something itself, told next
     */
    parries(played: Move, menace: readonly Move[], parry: Parry | null): string {
        const [passed] = menace as [Move];
        const who = this.name({ ...mover(played), role: played.promotion ?? played.piece }, false);
        const prize = () => this.name(victimOf(played), false);
        if (!parry) return `${played.captured ? `${this.takes(played)}, et ` : ''}${this.does(this.by, ANSWERS)} par ${isMine(this.by, this.voice) ? 'ta' : 'sa'} ${this.key('propre menace')}`;
        switch (parry.how) {
            case 'takes': return `${who} prend ${that({ role: passed.piece })}`;
            case 'leaves': return parry.traded ? (WORTH[played.piece] - WORTH[played.captured!] < 1 ? `${who} s’échange contre ${prize()}` : `${who} prend ${prize()} ${this.key('avant de tomber')}`) : `${who} se met ${this.key('à l’abri')}${played.captured ? ` en prenant ${prize()}` : gives(played) ? ` avec ${this.key('échec')}` : ''}`;
            case 'castles': return `${move(played.san)} met ${this.name(victimOf(passed), false)} ${this.key('à l’abri')}`;
            case 'covers': return `${who} lui ${this.key('barre la route')}`;
            case 'offers': return `${who} s’en va, et ${this.on(parry.on)}, ${move(parry.by.san)} ${this.key('reprend')}`;
            case 'guards': return menace.length > 1 ? `${who} ${this.key('défend')} ${this.name(parry.piece)}` : `${who} ${le(parry.piece)} ${this.key('défend')}`;
            case 'checks': return `${this.checks(played)} : ${this.does(this.loser, MUST)} ${this.key('d’abord')} y répondre`;
            case 'flight': return `maintenant, après ${move(parry.on.san)}, ${this.name({ square: parry.to, role: 'k', side: this.by }, false)} peut ${this.key('fuir')} en ${parry.to}`;
            case 'quiet': return `maintenant, ${move(parry.on.san)} ${this.key('ne donne plus échec')}`;
            case 'retakes': return `maintenant, ${this.on(parry.on)}, ${move(parry.by.san)} ${parry.on.captured ? this.key('reprend') : `${this.key('prend')} ${that({ role: parry.on.promotion ?? parry.on.piece })}`}`;
            case 'counters': return `maintenant, ${this.on(parry.on)}, ${move(parry.by.san)} ${this.key('prend')} ${this.name(victimOf(parry.by), false)}`;
            case 'settles': return `${this.takes(played)} : ${this.on(parry.on)}, ${this.settles()}`;
            case 'stops': return `${played.captured ? `${this.takes(played)}, et ` : ''}maintenant, ${move(passed.san)} n’est ${this.key('plus possible')}`;
            default: return `${played.captured ? `${this.takes(played)}, et ` : ''}maintenant, ${move(passed.san)} ne gagne ${this.key('plus rien')}`;
        }
    }

    /**
     * The same for the move to play, by its name: « Fg3 met ton fou à l’abri », « avec O-O-O, sur Cxd3+, Txd3 reprend »,
     * « avec Fg2, axb4 ne gagne plus rien ».
     */
    answersTo(played: Move, menace: readonly Move[], parry: Parry): string {
        const [passed] = menace as [Move];
        const san = move(played.san);
        const own = () => this.name({ ...mover(played), role: played.promotion ?? played.piece }, false);
        const prize = () => this.name(victimOf(played), false);
        switch (parry.how) {
            case 'takes': return `${san} prend ${this.name(mover(passed))}, qui ${passed.captured ? `attaquait ${this.name(victimOf(passed))}` : `menaçait ${passed.san.includes('#') ? 'mat' : move(passed.san)}`}`;
            case 'leaves': return parry.traded ? `${san} prend ${prize()} en échange` : `${san} met ${own()} ${this.key('à l’abri')}${played.captured ? ` en prenant ${prize()}` : gives(played) ? ' avec échec' : ''}`;
            case 'castles': return `${san} met ${this.name(victimOf(passed), false)} ${this.key('à l’abri')}`;
            case 'covers': return `${san} barre la route à ${this.name(mover(passed))}`;
            case 'offers': return `${san} ${this.key('sauve')} ${own()} : ${this.on(parry.on)}, ${move(parry.by.san)} reprend`;
            case 'guards': return `${san} ${this.key('défend')} ${this.name(parry.piece)}`;
            case 'checks': return this.checks(played);
            case 'flight': return `${san} donne une ${this.key('fuite')} à ${this.name({ square: parry.to, role: 'k', side: this.by }, false)} (${parry.to})`;
            case 'quiet': return `avec ${san}, ${move(parry.on.san)} ${this.key('ne donne plus échec')}`;
            case 'retakes': return `avec ${san}, ${this.on(parry.on)}, ${move(parry.by.san)} ${parry.on.captured ? this.key('reprend') : `${this.key('prend')} ${that({ role: parry.on.promotion ?? parry.on.piece })}`}`;
            case 'counters': return `avec ${san}, ${this.on(parry.on)}, ${move(parry.by.san)} ${this.key('prend')} ${this.name(victimOf(parry.by), false)}`;
            case 'settles': return `${san} prend ${prize()} : ${this.on(parry.on)}, ${this.settles()}`;
            case 'stops': return `avec ${san}, ${move(passed.san)} n’est ${this.key('plus possible')}`;
            default: return `avec ${san}, ${move(parry.on.san)} ${passed.san.includes('#') ? this.key('ne fait plus mat') : `ne gagne ${this.key('plus rien')}`}`;
        }
    }
    /** « la menace disparaît »: with the piece that made it, when what is taken comes to nothing that can be counted. */
    vanishes = (): string => `la menace ${this.key('disparaît')}`;
    /** « (le) mat est paré » */
    parried = (): string => this.key('mat est paré');

    /** « Rb8 pare l’échec », « c3 prépare b4 », « e6 ouvre la route à ton fou f8 », « c4 met la pression sur son pion d5 » */
    serves(played: Move, service: Service): string {
        const san = move(played.san);
        switch (service.does) {
            case 'evades': return `${san} ${this.key('pare')} l’échec`;
            case 'prepares': return this.prepares(played, service.next);
            case 'frees': return `${san} ${this.key('ouvre la route')} à ${this.name(service.bishop)}`;
            case 'presses': return `${san} met ${this.key('la pression')} sur ${this.name(service.target)}`;
            case 'centre': return `${san} ${this.key('contrôle')} ${service.square}, au centre`;
            default: return `${san} met ${this.name(mover(played), false)} sur une ${this.key('colonne ouverte')}`;
        }
    }

    private get loser(): Side {
        return other(this.by);
    }

    /** « Td7+ », « f8=D+ : ton pion devient une dame, et »: what a move does besides. */
    private playing = (played: Move): string => (played.promotion ? `${this.queens(played)}, et` : move(played.san));
    /** « …, et devient une dame »: what a pawn becomes by the piece it takes. */
    private crowned = (played: Move): string => (!played.promotion ? '' : this.named ? `, et ${this.becomes(played)}` : `, et ${this.when('devient', 'devenait')} ${this.crown(played)}`);
    private crown = ({ promotion = 'q' }: Move): string => this.key(`un${e({ role: promotion })} ${NOUN[promotion]}`);

    private who = (played: Move): string => (this.named ? move(played.san) : this.name(mover(played), false));
    private name = (piece: Actor, square = true): string => nameOf(piece, this.voice, square);
    private key = (text: string): string => key(text, this.by, this.voice);
    private when = (now: string, then: string): string => (this.past ? then : now);
    private does = (side: Side, verb: Verb): string => {
        const [tu, il, ils] = verb[this.past ? 1 : 0];
        return says(side, this.voice, { tu, il, ils });
    };
}

// —— A chance missed, as one comes to it ——

/**
 * A chance missed, as one comes to it: what there was to see, and not the move, which is there to be found.
 * « Il y avait mat en un coup. », « Son fou c4 n’était pas défendu. », « Une fourchette était possible. »
 */
export function hinted(blow: Blow, voice: Voice): string {
    const { by, motif, at } = blow;
    const word = (text: string) => key(text, by, voice);
    const could = capital(says(by, voice, { tu: 'pouvais', il: 'pouvait', ils: 'pouvaient' }));
    /** Where it stands, and not where the blow catches it. */
    const target = (i: number) => nameOf({ ...blow.targets[i]!, square: blow.marks?.[i] ?? blow.targets[i]!.square }, voice);
    const loose = () => `${capital(target(0))} n’était ${word(`pas défendu${feminine(blow.targets[0]!) ? 'e' : ''}`)}.`;
    switch (motif) {
        case 'mate': {
            if (blow.next) return `${could} menacer ${word('mat')}.`;
            const moves = Math.ceil((at + 1) / 2);
            return `Il y avait ${word(moves === 1 ? 'mat en un coup' : `mat en ${NUMBER[moves] ?? moves} coups`)}.`;
        }
        case 'retake': return `${capital(says(other(by), voice, { tu: 'venais', il: 'venait', ils: 'venaient' }))} de prendre en ${blow.targets[0]!.square} : il fallait ${word('reprendre')}.`;
        case 'take': return at === 0 && blow.odds?.guards === 0 ? loose() : `${capital(target(0))} était ${word('à prendre')}.`;
        case 'fork': return blow.next ? `${could} menacer une ${word('fourchette')}.` : `Une ${word('fourchette')} était possible.`;
        case 'discovery': return `Une ${word('attaque à la découverte')} était possible.`;
        case 'skewer': return `Une ${word('enfilade')} était possible.`;
        case 'pin': return `${could} ${word('clouer')} ${target(0)} sur ${nameOf(blow.through!, voice, false)}.`;
        case 'trap': return `${capital(target(0))} n’avait ${word('aucune fuite')}.`;
        case 'guard': return `${capital(nameOf(blow.through!, voice))} était ${word('le seul défenseur')} de ${target(0)}.`;
        case 'checks': case 'shelter': return `${capital(nameOf(blow.targets[0]!, voice))} n’avait plus ${word('d’abri')}.`;
        case 'promotion': return `${capital(nameOf(blow.striker, voice))} pouvait aller ${word('à dame')}.`;
        default: return exposed(blow) ? loose() : `${could} ${word(`gagner ${oneMove(voice)}`)} en attaquant ${target(0)}.`;
    }
}
