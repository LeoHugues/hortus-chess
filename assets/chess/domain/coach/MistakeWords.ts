import { between, fileOf, other, rankOf, type Role, type Side } from '../board/Position.ts';
import type { Square } from '../types.ts';
import type { Cause } from './Causes.ts';
import type { Blow, Mistake, Remedy } from './Mistake.ts';
import type { Actor } from './Scene.ts';
import type { Theme } from './Tagger.ts';
import type { Toll } from './Toll.ts';
import { capital, FEMININE, givenText, isMine, key, list, move, nameOf, NUMBER, oneMove, onto, piecesText, PLURAL, says, supposing, THEME_NAMES, type Voice } from './Voice.ts';

/**
 * Michel's words for a mistake (Mistake.ts), as one comes to it: the reason, with the pieces and the moves that show it.
 * Whole, short sentences: the bubble of the review cuts between two of them. While it is played out, move by move, the words
 * are BeatWords.ts's; a chance missed has no other.
 *
 * The same sentence serves both sides (« ton fou h4 était déjà attaqué par son pion g5 », « son fou h4 était déjà attaqué
 * par ton pion g5 »). A piece is named with its square only if it stands there on the board shown.
 */

const feminine = (piece: Pick<Actor, 'role'>) => FEMININE.has(piece.role);
/** « le prend », « la prend ». */
const le = (piece: Pick<Actor, 'role'>) => (feminine(piece) ? 'la' : 'le');
const il = (piece: Pick<Actor, 'role'>) => (feminine(piece) ? 'elle' : 'il');
const lui = (piece: Pick<Actor, 'role'>) => (feminine(piece) ? 'elle' : 'lui');
const e = (piece: Pick<Actor, 'role'>) => (feminine(piece) ? 'e' : '');
const times = (n: number) => (n === 1 ? 'une seule fois' : `${NUMBER[n] ?? n} fois`);

const PRICE: Readonly<Record<Role, number>> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

// —— Pieces ——

/** A target of the blow, with its square if it is still there on the board shown. */
function aimed(blow: Blow, i: number, voice: Voice): string {
    const piece = blow.targets[i]!;
    return nameOf(piece, voice, !blow.marks || blow.marks[i] === piece.square);
}

/** « ta dame et ton fou e7 », « tes deux tours », « tes pions b7 et f7 ». */
function allAimed(blow: Blow, voice: Voice): string {
    const [a, b] = blow.targets;
    if (a && b && a.role === b.role && a.side === b.side) {
        const both = voice.viewer === null ? 'les' : isMine(a.side, voice) ? 'tes' : 'ses';
        return a.role === 'p' ? `${both} pions ${[a.square, b.square].sort().join(' et ')}` : `${both} deux ${PLURAL[a.role]}`;
    }
    return list(blow.targets.map((_, i) => aimed(blow, i, voice)));
}

/** « la diagonale », « la colonne », « la rangée » between two squares. */
function lineBetween(a: Square, b: Square): string {
    return fileOf(a) === fileOf(b) ? 'la colonne' : rankOf(a) === rankOf(b) ? 'la rangée' : 'la diagonale';
}

/** « ta dame contre un cavalier », when both sides give something. */
function bargain(toll: Toll | undefined, side: Side, voice: Voice, twin = false): string {
    return toll?.lost.length && toll.won.length ? `${givenText(toll.lost, side, voice, twin)} contre ${piecesText(toll.won)}` : '';
}

/** « Tu perds ta dame contre un cavalier. »: when it says more than the blow does. */
function outcome(blow: Blow, voice: Voice): string[] {
    const loser = other(blow.by);
    const { toll } = blow;
    // Past three pieces, nobody counts any more.
    if (!toll?.lost.length || blow.takes === undefined || toll.lost.length + toll.won.length > 3) return [];
    // « tes deux fous »: one of them falls.
    const twin = blow.targets.filter((t) => t.role === toll.lost[0]).length > 1;
    const deal = bargain(toll, loser, voice, twin);
    if (!deal && (blow.motif === 'guard' || !toll.lost.some((role) => blow.targets.some((t) => t.role === role)))) return [];
    return [`${capital(loses(loser, voice))} ${deal || givenText(toll.lost, loser, voice, twin)}.`];
}

const loses = (side: Side, voice: Voice) => says(side, voice, { tu: 'perds', il: 'perd', ils: 'perdent' });
const threatens = (side: Side, voice: Voice) => says(side, voice, { tu: 'menaçais', il: 'menaçait', ils: 'menaçaient' });

/** « si tu reprends », « s’il reprend », « si les Blancs reprennent ». */
const ifTakenBack = (blow: Blow, voice: Voice): string => supposing(says(other(blow.by), voice, { tu: 'reprends', il: 'reprend', ils: 'reprennent' }));

// —— The blow ——

/** The moves before the blow: « Tcd1 chasse ta dame, puis », « Après hxg6+ Txg6, ». */
function opening(blow: Blow, voice: Voice): string {
    const sans = blow.line.sans;
    if (blow.branch && sans[1]) return `${move(sans[0]!)}, et ${ifTakenBack(blow, voice)} (${move(sans[1])}), `;
    if (!blow.prelude || blow.at < 2 || !sans[0]) return '';
    switch (blow.prelude.kind) {
        case 'check': case 'trade': return `Après ${sans.slice(0, blow.at).map(move).join(' ')}, `;
        case 'chase': return `${move(sans[0])} chasse ${nameOf(blow.prelude.piece!, voice)}, puis `;
        default: return `${move(sans[0])}, puis `;
    }
}

/** The piece chased by the first move has just been named. */
const chasedAgain = (blow: Blow) => blow.prelude?.kind === 'chase' && blow.marks?.[0] === blow.prelude.piece!.square;

/**
 * The move that strikes and what it does: « Cd5 attaque ta dame et ton fou e7 en même temps ».
 * @param again its first target has just been named: « Fg3 l’attaque »
 */
export function strike(blow: Blow, voice: Voice, past: boolean, again = chasedAgain(blow)): string {
    const say = (now: string, then: string) => (past ? then : now);
    const san = move(blow.line.sans[blow.at]!);
    const [a, b] = blow.targets;
    if (blow.next) {
        const next = move(blow.next.san);
        return blow.motif === 'mate' ? `${san} ${say('menace', 'menaçait')} ${key('mat', blow.by, voice)} (${next})` : `${san} ${say('menace', 'menaçait')} ${next}, une ${key('fourchette', blow.by, voice)} sur ${allAimed(blow, voice)}`;
    }
    const attacks = again ? `${san} l’${say('attaque', 'attaquait')}` : a ? `${san} ${say('attaque', 'attaquait')} ${aimed(blow, 0, voice)}` : san;
    switch (blow.motif) {
        case 'fork':
            return `${san} ${say('attaque', 'attaquait')} ${allAimed(blow, voice)} ${key('en même temps', blow.by, voice)}`;
        case 'discovery': {
            const aside = blow.through!;
            const slider = nameOf(blow.striker, voice, false);
            const also = b ? `, et ${il(aside)} ${say('attaque', 'attaquait')} ${aimed(blow, 1, voice)}` : '';
            const steps = `${san} : ${nameOf(aside, voice, false)} ${say('s’écarte', 's’écartait')}`;
            const checked = `${steps}, ${slider} ${say('donne', 'donnait')} ${key('échec', blow.by, voice)}`;
            if (a!.role === 'k') return `${checked}${also}`;
            const behind = blow.front ? `, avec ${aimed(blow, 0, voice)} ${key('juste derrière', blow.by, voice)}` : '';
            if (blow.front?.role === 'k') return `${checked}${behind}`;
            return `${steps}${b ? ',' : ' et'} ${slider} ${say('vise', 'visait')} ${blow.front ? nameOf(blow.front, voice) : aimed(blow, 0, voice)}${behind}${also}`;
        }
        case 'skewer':
            return `${attacks}, avec ${aimed(blow, 1, voice)} ${key('juste derrière', blow.by, voice)}`;
        case 'pin':
            return `${san} ${say('cloue', 'clouait')} ${aimed(blow, 0, voice)} sur ${nameOf(blow.through!, voice)}${b ? ` : ${il(a!)} ne ${say('défend', 'défendait')} plus ${aimed(blow, 1, voice)}` : ''}`;
        case 'trap':
            // Attacked already by another piece.
            if (blow.striker.square !== blow.line.moves[blow.at]!.slice(2, 4)) return `${san} : ${aimed(blow, 0, voice)} ${say('n’a', 'n’avait')} ${key('aucune fuite', blow.by, voice)}`;
            return `${attacks}, qui ${say('n’a', 'n’avait')} ${key('aucune fuite', blow.by, voice)}`;
        case 'guard': {
            const guard = blow.through!;
            const { moves, sans } = blow.line;
            const to = moves[blow.at]!.slice(2, 4);
            // The guard taken, lured by a bait it takes, or driven away.
            const does = to === guard.square ? say('prend', 'prenait') : moves[blow.at + 1]?.slice(2, 4) === to ? say('attire', 'attirait') : say('chasse', 'chassait');
            const falls = blow.takes !== undefined && blow.takes > blow.at ? ` : ${move(sans[blow.takes]!)} ${le(a!)} ${say('prend', 'prenait')} ensuite` : '';
            return `${san} ${does} ${nameOf(guard, voice)}, qui ${say('défend', 'défendait')} ${aimed(blow, 0, voice)}${falls}`;
        }
        case 'chase':
        case 'attack':
            return `${attacks}${exposed(blow) ? `, que rien ne ${say('défend', 'défendait')}` : ''}`;
        default:
            return san;
    }
}

/** A blow told to the one who has just struck it: « Cxf7 : ton cavalier s’écarte, ton fou vise son fou d6, et il attaque sa tour d8. » */
export function strikeSentence(blow: Blow, voice: Voice): string {
    if (blow.motif === 'mate' && !blow.next) return `${mating(blow).join(', puis ')} : c’est ${blow.theme ? `le ${key(mateName(blow.theme), blow.by, voice)}` : key('mat', blow.by, voice)}.`;
    if (blow.motif === 'checks') return hunted(blow, voice);
    if (blow.motif === 'shelter') return breaking(blow, voice);
    if (blow.motif === 'promotion') return running(blow, voice);
    if ((blow.motif === 'take' || blow.motif === 'retake') && blow.takes !== undefined) {
        const first = blow.takes > 0 ? `${move(blow.line.sans[0]!)} d’abord${blow.branch ? ` : ${ifTakenBack(blow, voice)} (${move(blow.line.sans[1]!)}), ` : ', puis '}` : '';
        return `${first}${move(blow.line.sans[blow.takes]!)} prend ${nameOf(blow.targets[0]!, voice, false)}.`;
    }
    if (blow.motif === 'guard' && blow.branch && blow.takes !== undefined) return `${capital(nameOf(blow.through!, voice))} protégeait ${aimed(blow, 0, voice)}. ${takenBack(blow, voice)}`;
    const { sans } = blow.line;
    // The check, or the capture, that comes first has its answer: « hxg6+ d’abord ; sur Txg6, Cxe5 attaque … ».
    const first = blow.at === 2 && (blow.prelude?.kind === 'check' || blow.prelude?.kind === 'trade') ? `${move(sans[0]!)} d’abord ; ${onto(sans[1]!, other(blow.by), voice)}, ` : opening(blow, voice);
    return `${capital(`${first}${strike(blow, voice, false)}`)}.`;
}

/** « Si tu reprends (gxf6), Fxg4 prend ton fou. »: what taking back the guard comes to. */
const takenBack = (blow: Blow, voice: Voice): string => `${capital(ifTakenBack(blow, voice))} (${move(blow.line.sans[1]!)}), ${move(blow.line.sans[blow.takes!]!)} prend ${nameOf(blow.targets[0]!, voice, false)}.`;

/** Attacked by a piece worth as much or more: it only matters because nothing guards it. */
export const exposed = (blow: Blow) => blow.odds?.guards === 0 && PRICE[blow.striker.role] >= PRICE[blow.targets[0]!.role];

/** The same blow, once threatened: « Cd5+, une fourchette sur ton roi et ta dame ». */
function threatened(blow: Blow, voice: Voice): string {
    const san = move(blow.line.sans[blow.at]!);
    const fork = `une ${key('fourchette', blow.by, voice)} sur ${allAimed(blow, voice)}`;
    if (blow.next) return `${san}, puis ${move(blow.next.san)}, ${blow.motif === 'mate' ? key('mat', blow.by, voice) : fork}`;
    if (blow.motif === 'fork') return `${san}, ${fork}`;
    const told = strike(blow, voice, false);
    return blow.motif === 'discovery' || !told.startsWith(`${san} `) ? told : `${san}, qui ${told.slice(san.length + 1)}`;
}

/** Why the piece was there to take: a cheaper piece on it, nothing to guard it, more attackers than guards. */
function thereToTake(blow: Blow, voice: Voice): string {
    const victim = blow.targets[0]!;
    const { odds, striker } = blow;
    const by = `attaqué${e(victim)} par ${nameOf(striker, voice)}`;
    if (PRICE[striker.role] < PRICE[victim.role] || !odds) return by;
    if (odds.guards === 0) return `attaqué${e(victim)}, et sans défense`;
    return odds.attackers > odds.guards ? `attaqué${e(victim)} ${times(odds.attackers)} et défendu${e(victim)} ${times(odds.guards)}` : by;
}

/** « exf5 la prend », « Txg5+ d’abord, puis Txb1 la prend ». */
function falls(blow: Blow): string {
    const [victim] = blow.targets;
    const san = (i: number) => move(blow.line.sans[i]!);
    return `${blow.takes! > 0 ? `${san(0)} d’abord, puis ` : ''}${san(blow.takes!)} ${le(victim!)} prend`;
}

// —— The move that lets the opponent strike ——

const breaking = (blow: Blow, voice: Voice): string => `${capital(opening(blow, voice))}${move(blow.line.sans[blow.at]!)} casse les pions devant ${nameOf(blow.targets[0]!, voice)}.`;
const running = (blow: Blow, voice: Voice): string => `Plus rien n’arrête ${nameOf(blow.striker, voice)} : ${says(blow.by, voice, { tu: 'fais', il: 'fait', ils: 'font' })} une dame (${move(blow.line.sans[blow.at]!)}).`;

function lossSentences(mistake: Mistake, blow: Blow, voice: Voice): string[] {
    switch (blow.motif) {
        case 'take':
        case 'retake':
            return takenSentences(mistake, blow, voice);
        case 'checks':
            return [hunted(blow, voice)];
        case 'shelter':
            return [breaking(blow, voice)];
        case 'promotion':
            return [running(blow, voice)];
        default:
            return struckSentences(mistake, blow, voice);
    }
}

/** « De3+, puis Dd3+ : ton roi est resté au centre, sous les échecs. » */
function hunted(blow: Blow, voice: Voice): string {
    const king = blow.targets[0]!;
    const checks = blow.line.sans.filter((s, i) => i >= blow.at && (i - blow.at) % 2 === 0 && s.includes('+')).slice(0, 2);
    const lead = blow.branch ? opening(blow, voice) : blow.at > 0 ? `${move(blow.line.sans[0]!)}, puis ` : '';
    const home = rankOf(king.square) === (king.side === 'w' ? 0 : 7) && [3, 4].includes(fileOf(king.square));
    const told = `${nameOf(king, voice)} ${home ? 'est resté au centre' : 'n’a plus d’abri'}, sous les ${key('échecs', blow.by, voice)}.`;
    // Four moves and a cause make two sentences: the bubble has a page for each.
    return `${capital(`${lead}${checks.map(move).join(', puis ')}`)}${blow.branch ? `. ${capital(told)}` : ` : ${told}`}`;
}

/** The piece that moved, where it stood: what it was doing there. */
const leaving = (mistake: Mistake, voice: Voice) => capital(nameOf({ ...mistake.moved, square: mistake.from }, voice));
const puts = (mistake: Mistake, voice: Voice) =>
    capital(`${mistake.moved.role === 'p' ? says(mistake.by, voice, { tu: 'pousses', il: 'pousse', ils: 'poussent' }) : says(mistake.by, voice, { tu: 'poses', il: 'pose', ils: 'posent' })} ${nameOf(mistake.moved, voice, false)} en ${mistake.moved.square}`);

/** A piece that is simply taken: what the move had to do with it. */
function takenSentences(mistake: Mistake, blow: Blow, voice: Voice): string[] {
    const { fault, moved, by } = mistake;
    const victim = blow.targets[0]!;
    const name = aimed(blow, 0, voice);
    const deal = bargain(blow.toll, by, voice);
    const after = deal ? [`${capital(loses(by, voice))} ${deal}.`] : [];
    switch (fault) {
        case 'took': {
            const { piece, guards } = mistake.took!;
            const who = list(guards.slice(0, 2).map((g) => nameOf(g, voice)));
            const moves = blow.line.sans.slice(0, blow.takes! + 1).map(move).join(' ');
            return [`${capital(nameOf(piece, voice))} était ${key(`défendu${e(piece)}`, blow.by, voice)}${who ? ` par ${who}` : ''}.`, `Après ${moves}, ${loses(by, voice)} ${deal || givenText(blow.toll?.lost ?? [victim.role], by, voice)}.`];
        }
        case 'put':
            return blow.takes === 0 ? [`${puts(mistake, voice)}, où ${nameOf(blow.striker, voice)} ${le(victim)} prend (${move(blow.line.sans[0]!)}).`, ...after] : [`${puts(mistake, voice)} : ${falls(blow)}.`, ...after];
        case 'before':
            return [`${capital(name)} était ${key('déjà', blow.by, voice)} ${thereToTake(blow, voice)} : ${falls(blow)}.`, ...after];
        case 'left':
            // Left with no guard, or with one less than it needs.
            return [`${leaving(mistake, voice)} défendait ${name} : ${blow.odds?.guards ? `sans ${lui(moved)}` : `en partant, ${il(moved)} l’abandonne, et`} ${falls(blow)}.`, ...after];
        case 'unpinned':
            return [`${leaving(mistake, voice)} était ${key(`cloué${e(moved)}`, blow.by, voice)} devant ${name} : en partant, ${il(moved)} ${le(victim)} laisse en prise (${move(blow.line.sans[blow.takes!]!)}).`, ...after];
        case 'opened':
            return [`${leaving(mistake, voice)} fermait ${lineBetween(blow.striker.square, victim.square)} : sans ${lui(moved)}, ${falls(blow)}.`, ...after];
        case 'cut':
            return [`${capital(nameOf(moved, voice))} coupe ${name} de sa défense : ${falls(blow)}.`, ...after];
        default: {
            const moves = blow.line.sans.slice(0, blow.takes! + 1).map(move);
            return [moves.length === 1 ? `${moves[0]} prend ${name}.` : `Après ${moves.join(' ')}, ${loses(by, voice)} ${deal || givenText(blow.toll?.lost ?? [victim.role], by, voice)}.`, ...(moves.length === 1 ? after : [])];
        }
    }
}

/** A blow with a name: two targets, a guard taken, a piece chased… */
function struckSentences(mistake: Mistake, blow: Blow, voice: Voice): string[] {
    const { fault, moved } = mistake;
    const { sans } = blow.line;
    const [victim] = blow.targets;
    const told = `${opening(blow, voice)}${strike(blow, voice, false)}`;
    const after = outcome(blow, voice);

    // The guard taken: what happens if it is taken back.
    if (blow.branch && blow.motif === 'guard' && blow.takes !== undefined) {
        const guard = `${nameOf(blow.through!, voice)} protège ${aimed(blow, 0, voice)}`;
        const then = takenBack(blow, voice);
        return fault === 'before' ? [`${capital(threatens(blow.by, voice))} ${move(sans[0]!)} : ${guard}.`, then] : [`${capital(guard)}, et ${move(sans[0]!)} ${le(blow.through!)} prend.`, then];
    }
    if (blow.branch) return [`${capital(told)}.`, ...after];
    if (fault === 'before') {
        if (mistake.pressed && (blow.motif === 'chase' || blow.motif === 'attack')) {
            const retakes = mistake.took && blow.line.moves[0]!.slice(2, 4) === moved.square;
            const back = says(blow.by, voice, { tu: 'reprends', il: 'reprend', ils: 'reprennent' });
            return [retakes ? `${capital(back)} (${move(sans[0]!)}), et ${aimed(blow, 0, voice)} est ${key(`toujours attaqué${e(victim!)}`, blow.by, voice)}.` : `${capital(aimed(blow, 0, voice))} était ${key('déjà', blow.by, voice)} attaqué${e(victim!)}, et ${move(sans[0]!)} l’attaque encore.`];
        }
        const head = capital(threatens(blow.by, voice));
        // After a check or a trade: the first move was the threat, the blow comes with the next one.
        if (blow.at >= 2 && (blow.prelude?.kind === 'check' || blow.prelude?.kind === 'trade')) {
            const { moves } = blow.line;
            const then = moves[1]?.slice(2, 4) === moves[0]!.slice(2, 4) ? `${ifTakenBack(blow, voice)} (${move(sans[1]!)})` : `après ${sans.slice(1, blow.at).map(move).join(' ')}`;
            return [`${head} ${move(sans[0]!)} : ${then}, ${strike(blow, voice, false)}.`, ...after];
        }
        return [`${head} ${blow.at >= 2 ? `${move(sans[0]!)}, puis ` : ''}${threatened(blow, voice)}.`, ...after];
    }
    if (fault === 'opened') {
        const { from } = mistake;
        const strikes = blow.line.moves[blow.at]!;
        const line = victim && between(blow.striker.square, victim.square).includes(from) ? lineBetween(blow.striker.square, victim.square) : lineBetween(strikes.slice(0, 2), strikes.slice(2, 4));
        return [`${leaving(mistake, voice)} fermait ${line} : sans ${lui(moved)}, ${told}.`, ...after];
    }
    if (fault === 'left') return [`${leaving(mistake, voice)} défendait ${aimed(blow, 0, voice)}.`, `En partant, ${il(moved)} l’abandonne : ${told}.`, ...after];
    if (blow.motif === 'chase' || (blow.motif === 'attack' && blow.takes === undefined)) {
        const tempo = key(`${oneMove(voice)} de ${isMine(blow.by, voice) ? 'gagné pour toi' : 'perdu'}`, blow.by, voice);
        if (fault === 'put') return [`${puts(mistake, voice)}, où ${move(sans[0]!)} l’attaque aussitôt : ${tempo}.`];
        const flees = exposed(blow) ? ` : ${il(victim!)} doit fuir,` : ', qui doit fuir :';
        return [`${capital(told)}${blow.motif === 'chase' ? `${flees} ${tempo}` : ''}.`];
    }
    // The piece moved walked into it.
    const walked = fault === 'put' && !mistake.took && !blow.prelude ? `Avec ${nameOf(moved, voice, false)} en ${moved.square}, ` : '';
    return [`${capital(`${walked}${told}`)}.`, ...after];
}

// —— The mate ——

/** The moves of the side that mates, in order. */
const mating = (blow: Blow) => blow.line.sans.filter((_, i) => i % 2 === blow.at % 2).map(move);
/** « mat du couloir », « mat étouffé ». */
export const mateName = (theme: Theme) => THEME_NAMES[theme].replace(/^M/, 'm');

function mateSentences(mistake: Mistake, blow: Blow, voice: Voice): string[] {
    const moves = mating(blow);
    const named = blow.theme ? `le ${key(mateName(blow.theme), blow.by, voice)}` : '';
    const alone = named ? `${moves[0]}, et c’est ${named}` : `${moves[0]} est ${key('mat', blow.by, voice)}`;
    const played = moves.length === 1 ? alone : `${moves.join(', puis ')} : c’est ${named || key('mat', blow.by, voice)}`;
    if (blow.branch && moves.length > 1) return [`${capital(opening(blow, voice))}${moves.slice(1).join(', puis ')} : c’est ${named || key('mat', blow.by, voice)}.`];
    if (mistake.fault === 'before') {
        const many = moves.length > 2 ? `${key(`mat en ${NUMBER[moves.length] ?? moves.length} coups`, blow.by, voice)}` : key('mat', blow.by, voice);
        return [`${capital(threatens(blow.by, voice))} ${many} : ${moves.join(', puis ')}.`];
    }
    const { moved } = mistake;
    if (mistake.fault === 'left') return [`${leaving(mistake, voice)} gardait la case ${blow.line.moves[0]!.slice(2, 4)} : sans ${lui(moved)}, ${played}.`];
    if (mistake.fault === 'opened') return [`${leaving(mistake, voice)} fermait le passage : sans ${lui(moved)}, ${played}.`];
    if (mistake.took) return [`${capital(says(mistake.by, voice, { tu: 'prends', il: 'prend', ils: 'prennent' }))} ${nameOf(mistake.took.piece, voice, false)}, mais ${played}.`];
    return [`${capital(played)}.`];
}

// —— The whole ——

/** Why the move is a mistake, in one to three short sentences. `light`: an inaccuracy. */
export function reasonSentences(mistake: Mistake, voice: Voice, light: boolean): string[] {
    const { blow, cause, by } = mistake;
    const king = (side: Side) => nameOf({ square: 'e1', role: 'k', side }, voice);
    if (cause === 'wasted') {
        if (mistake.drawn === 'material') return ['Il ne reste plus de quoi mater : partie nulle.'];
        return [`C’est ${key('pat', other(by), voice)} : ${king(other(by))} n’a plus un seul coup, et il n’est pas en échec.`, 'Partie nulle.'];
    }
    const uncastled = mistake.uncastled ? [`${capital(king(by))} a bougé : il ne pourra plus ${key('roquer', other(by), voice)}.`] : [];
    if (cause === 'endgame' && !blow) return [`En finale, ${key('le roi passe d’abord', by, voice)}, le pion suit.`];
    if (!blow) {
        if (uncastled.length) return uncastled;
        if (light) return isMine(by, voice) || voice.viewer === null ? ['Rien de grave.'] : [];
        return [isMine(by, voice) ? 'Coup difficile à voir, passons.' : 'Une erreur difficile à voir.'];
    }
    if (cause === 'mate' || (blow.motif === 'mate' && !blow.next)) return mateSentences(mistake, blow, voice);
    return [...lossSentences(mistake, blow, voice), ...uncastled];
}

/** What the better move does, or the answer to a mistake, in a clause: « qui met ton fou à l’abri ». */
export function remedyClause(remedy: Remedy, voice: Voice, cause?: Cause): string {
    const { piece, blow, line } = remedy;
    switch (remedy.does) {
        case 'mate': return 'qui fait mat';
        case 'takes': return `qui prend ${nameOf(piece!, voice)}`;
        case 'retakes': return 'qui reprend';
        case 'retakesWith': return `qui reprend avec ${nameOf(piece!, voice, false)}`;
        case 'removes': return `qui prend ${nameOf(piece!, voice)}, qui attaquait ${nameOf(remedy.against!, voice)}`;
        case 'saves': return `qui met ${nameOf(piece!, voice, false)} à l’abri${line.sans[0]!.includes('+') ? ' avec échec' : ''}`;
        case 'guards': return `qui défend ${nameOf(piece!, voice)}`;
        case 'covers': return `qui barre la route à ${nameOf(remedy.against!, voice)}`;
        case 'castles': return `et ${nameOf({ square: 'e1', role: 'k', side: remedy.by }, voice)} est à l’abri`;
        case 'queens': return `qui échange les dames${cause === 'king' ? ' : sans elles, plus d’attaque' : ''}`;
        case 'check': return line.sans[0]!.includes('x') ? 'qui prend avec échec' : 'avec échec';
        case 'strikes':
            if (blow!.next) return `qui menace ${blow!.motif === 'mate' ? 'mat' : move(blow!.next.san)}`;
            if (blow!.motif === 'pin') return `qui cloue ${aimed(blow!, 0, voice)}`;
            return `qui ${blow!.motif === 'trap' ? 'enferme' : 'attaque'} ${allAimed(blow!, voice)}`;
        default: return '';
    }
}
