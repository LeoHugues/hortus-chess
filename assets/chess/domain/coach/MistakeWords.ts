import { between, fileOf, other, rankOf, type Role, type Side } from '../board/Position.ts';
import type { Square, Uci } from '../types.ts';
import type { Cause } from './Causes.ts';
import type { Blow, Mistake, Remedy } from './Mistake.ts';
import type { Actor } from './Scene.ts';
import type { InsightShape, InsightTone } from './Shapes.ts';
import type { Theme } from './Tagger.ts';
import type { Toll } from './Toll.ts';
import { capital, FEMININE, givenText, isMine, list, move, nameOf, NUMBER, piecesText, PLURAL, says, THEME_NAMES, toneTag, type Voice } from './Voice.ts';

/**
 * Michel's words for a mistake (Mistake.ts): the reason first, with the pieces and the moves that show it, then the move
 * that was better and what it does. Whole, short sentences: the bubble of the review cuts between two of them.
 *
 * The same sentence serves both sides (« ton fou h4 était déjà attaqué par son pion g5 », « son fou h4 était déjà attaqué
 * par ton pion g5 »), and a chance missed is the same blow told in the past (« Cd5 attaquait sa dame et son fou »). A piece
 * is named with its square only if it stands there on the board shown.
 */

const feminine = (piece: Pick<Actor, 'role'>) => FEMININE.has(piece.role);
/** « le prend », « la prend ». */
const le = (piece: Pick<Actor, 'role'>) => (feminine(piece) ? 'la' : 'le');
const il = (piece: Pick<Actor, 'role'>) => (feminine(piece) ? 'elle' : 'il');
const lui = (piece: Pick<Actor, 'role'>) => (feminine(piece) ? 'elle' : 'lui');
const e = (piece: Pick<Actor, 'role'>) => (feminine(piece) ? 'e' : '');
const times = (n: number) => (n === 1 ? 'une seule fois' : `${NUMBER[n] ?? n} fois`);
const danger = (text: string) => toneTag('threat', text);
const MATE = danger('mat');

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

/** « Tu perds ta dame contre un cavalier. », « Tu gagnais son fou. »: when it says more than the blow does. */
function outcome(blow: Blow, voice: Voice, past: boolean): string[] {
    const loser = other(blow.by);
    const { toll } = blow;
    // Past three pieces, nobody counts any more.
    if (!toll?.lost.length || blow.takes === undefined || toll.lost.length + toll.won.length > 3) return [];
    // « tes deux fous »: one of them falls.
    const twin = blow.targets.filter((t) => t.role === toll.lost[0]).length > 1;
    const deal = bargain(toll, loser, voice, twin);
    if (!deal && (blow.motif === 'guard' || !toll.lost.some((role) => blow.targets.some((t) => t.role === role)))) return [];
    const subject = past ? says(blow.by, voice, { tu: 'gagnais', il: 'gagnait', ils: 'gagnaient' }) : loses(loser, voice);
    return [`${capital(subject)} ${deal || givenText(toll.lost, loser, voice, twin)}.`];
}

const loses = (side: Side, voice: Voice) => says(side, voice, { tu: 'perds', il: 'perd', ils: 'perdent' });
const threatens = (side: Side, voice: Voice) => says(side, voice, { tu: 'menaçais', il: 'menaçait', ils: 'menaçaient' });

/** « si tu reprends », « s’il reprend », « si les Blancs reprennent ». */
function ifTakenBack(blow: Blow, voice: Voice): string {
    const verb = says(other(blow.by), voice, { tu: 'reprends', il: 'reprend', ils: 'reprennent' });
    return verb.startsWith('il ') ? `s’${verb}` : `si ${verb}`;
}

// —— The blow ——

/** The moves before the blow: « Tcd1 chasse ta dame, puis », « Après hxg6+ Txg6, ». */
function opening(blow: Blow, voice: Voice, past: boolean): string {
    const sans = blow.line.sans;
    if (blow.branch && sans[1]) return `${move(sans[0]!)}, et ${ifTakenBack(blow, voice)} (${move(sans[1])}), `;
    if (!blow.prelude || blow.at < 2 || !sans[0]) return '';
    switch (blow.prelude.kind) {
        case 'check': case 'trade': return `Après ${sans.slice(0, blow.at).map(move).join(' ')}, `;
        case 'chase': return `${move(sans[0])} ${past ? 'chassait' : 'chasse'} ${nameOf(blow.prelude.piece!, voice)}, puis `;
        default: return `${move(sans[0])}, puis `;
    }
}

/** The move that strikes and what it does: « Cd5 attaque ta dame et ton fou e7 en même temps ». */
function strike(blow: Blow, voice: Voice, past: boolean): string {
    const say = (now: string, then: string) => (past ? then : now);
    const san = move(blow.line.sans[blow.at]!);
    const [a, b] = blow.targets;
    if (blow.next) {
        const next = move(blow.next.san);
        return blow.motif === 'mate' ? `${san} ${say('menace', 'menaçait')} ${MATE} (${next})` : `${san} ${say('menace', 'menaçait')} ${next}, une ${danger('fourchette')} sur ${allAimed(blow, voice)}`;
    }
    // The piece chased by the first move has just been named.
    const again = blow.prelude?.kind === 'chase' && blow.marks?.[0] === blow.prelude.piece!.square;
    const attacks = again ? `${san} l’${say('attaque', 'attaquait')}` : a ? `${san} ${say('attaque', 'attaquait')} ${aimed(blow, 0, voice)}` : san;
    switch (blow.motif) {
        case 'fork':
            return `${san} ${say('attaque', 'attaquait')} ${allAimed(blow, voice)} ${danger('en même temps')}`;
        case 'discovery': {
            const aside = blow.through!;
            const slider = nameOf(blow.striker, voice, false);
            const also = b ? `, et ${il(aside)} ${say('attaque', 'attaquait')} ${aimed(blow, 1, voice)}` : '';
            const steps = `${san} : ${nameOf(aside, voice, false)} ${say('s’écarte', 's’écartait')}`;
            const checked = `${steps}, ${slider} ${say('donne', 'donnait')} ${danger('échec')}`;
            if (a!.role === 'k') return `${checked}${also}`;
            const behind = blow.front ? `, avec ${aimed(blow, 0, voice)} ${danger('juste derrière')}` : '';
            if (blow.front?.role === 'k') return `${checked}${behind}`;
            return `${steps}${b ? ',' : ' et'} ${slider} ${say('vise', 'visait')} ${blow.front ? nameOf(blow.front, voice) : aimed(blow, 0, voice)}${behind}${also}`;
        }
        case 'skewer':
            return `${attacks}, avec ${aimed(blow, 1, voice)} ${danger('juste derrière')}`;
        case 'pin':
            return `${san} ${say('cloue', 'clouait')} ${aimed(blow, 0, voice)} sur ${nameOf(blow.through!, voice)}${b ? ` : ${il(a!)} ne ${say('défend', 'défendait')} plus ${aimed(blow, 1, voice)}` : ''}`;
        case 'trap':
            return `${attacks}, qui ${say('n’a', 'n’avait')} ${danger('aucune fuite')}`;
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

/** Attacked by a piece worth as much or more: it only matters because nothing guards it. */
const exposed = (blow: Blow) => blow.odds?.guards === 0 && PRICE[blow.striker.role] >= PRICE[blow.targets[0]!.role];

/** The same blow, once threatened: « Cd5+, une fourchette sur ton roi et ta dame ». */
function threatened(blow: Blow, voice: Voice): string {
    const san = move(blow.line.sans[blow.at]!);
    const fork = `une ${danger('fourchette')} sur ${allAimed(blow, voice)}`;
    if (blow.next) return `${san}, puis ${move(blow.next.san)}, ${blow.motif === 'mate' ? MATE : fork}`;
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

function lossSentences(mistake: Mistake, blow: Blow, voice: Voice): string[] {
    const san = (i: number) => move(blow.line.sans[i]!);
    switch (blow.motif) {
        case 'take':
        case 'retake':
            return takenSentences(mistake, blow, voice);
        case 'checks':
            return [hunted(blow, voice, false)];
        case 'shelter':
            return [`${capital(opening(blow, voice, false))}${san(blow.at)} casse les pions devant ${nameOf(blow.targets[0]!, voice)}.`];
        case 'promotion':
            return [`Plus rien n’arrête ${nameOf(blow.striker, voice)} : ${says(blow.by, voice, { tu: 'fais', il: 'fait', ils: 'font' })} une dame (${san(blow.at)}).`];
        default:
            return struckSentences(mistake, blow, voice);
    }
}

/** « De3+, puis Dd3+ : ton roi est resté au centre, sous les échecs. » */
function hunted(blow: Blow, voice: Voice, past: boolean): string {
    const king = blow.targets[0]!;
    const checks = blow.line.sans.filter((s, i) => i >= blow.at && (i - blow.at) % 2 === 0 && s.includes('+')).slice(0, 2);
    const lead = blow.branch ? opening(blow, voice, past) : blow.at > 0 ? `${move(blow.line.sans[0]!)}, puis ` : '';
    const home = rankOf(king.square) === (king.side === 'w' ? 0 : 7) && [3, 4].includes(fileOf(king.square));
    const how = home ? (past ? 'était resté au centre' : 'est resté au centre') : past ? 'n’avait plus d’abri' : 'n’a plus d’abri';
    return `${capital(`${lead}${checks.map(move).join(', puis ')}`)} : ${nameOf(king, voice)} ${how}, sous les ${danger('échecs')}.`;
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
            return [`${capital(nameOf(piece, voice))} était ${danger(`défendu${e(piece)}`)}${who ? ` par ${who}` : ''}.`, `Après ${moves}, ${loses(by, voice)} ${deal || givenText(blow.toll?.lost ?? [victim.role], by, voice)}.`];
        }
        case 'put':
            return blow.takes === 0 ? [`${puts(mistake, voice)}, où ${nameOf(blow.striker, voice)} ${le(victim)} prend (${move(blow.line.sans[0]!)}).`, ...after] : [`${puts(mistake, voice)} : ${falls(blow)}.`, ...after];
        case 'before':
            return [`${capital(name)} était ${danger('déjà')} ${thereToTake(blow, voice)} : ${falls(blow)}.`, ...after];
        case 'left':
            // Left with no guard, or with one less than it needs.
            return [`${leaving(mistake, voice)} défendait ${name} : ${blow.odds?.guards ? `sans ${lui(moved)}` : `en partant, ${il(moved)} l’abandonne, et`} ${falls(blow)}.`, ...after];
        case 'unpinned':
            return [`${leaving(mistake, voice)} était ${danger(`cloué${e(moved)}`)} devant ${name} : en partant, ${il(moved)} ${le(victim)} laisse en prise (${move(blow.line.sans[blow.takes!]!)}).`, ...after];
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
    const told = `${opening(blow, voice, false)}${strike(blow, voice, false)}`;
    const after = outcome(blow, voice, false);

    // The guard taken: what happens if it is taken back.
    if (blow.branch && blow.motif === 'guard' && blow.takes !== undefined) {
        const guard = `${nameOf(blow.through!, voice)} protège ${aimed(blow, 0, voice)}`;
        const then = `${capital(ifTakenBack(blow, voice))} (${move(sans[1]!)}), ${move(sans[blow.takes]!)} prend ${nameOf(victim!, voice, false)}.`;
        return fault === 'before' ? [`${capital(threatens(blow.by, voice))} ${move(sans[0]!)} : ${guard}.`, then] : [`${capital(guard)}, et ${move(sans[0]!)} ${le(blow.through!)} prend.`, then];
    }
    if (blow.branch) return [`${capital(told)}.`, ...after];
    if (fault === 'before') {
        if (mistake.pressed && (blow.motif === 'chase' || blow.motif === 'attack')) {
            const retakes = mistake.took && blow.line.moves[0]!.slice(2, 4) === moved.square;
            const back = says(blow.by, voice, { tu: 'reprends', il: 'reprend', ils: 'reprennent' });
            return [retakes ? `${capital(back)} (${move(sans[0]!)}), et ${aimed(blow, 0, voice)} est ${danger('toujours attaqué')}${e(victim!)}.` : `${capital(aimed(blow, 0, voice))} était ${danger('déjà')} attaqué${e(victim!)}, et ${move(sans[0]!)} l’attaque encore.`];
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
        const tempo = toneTag('idea', isMine(blow.by, voice) ? 'un coup de gagné pour toi' : 'un coup de perdu');
        if (fault === 'put') return [`${puts(mistake, voice)}, où ${move(sans[0]!)} l’attaque aussitôt : ${tempo}.`];
        const flees = exposed(blow) ? ` : ${il(victim!)} doit fuir,` : ', qui doit fuir :';
        return [`${capital(told)}${blow.motif === 'chase' ? `${flees} ${tempo}` : ''}.`];
    }
    // The piece moved walked into it.
    const walked = fault === 'put' && !mistake.took && !blow.prelude ? `Avec ${nameOf(moved, voice, false)} en ${moved.square}, ` : '';
    return [`${capital(`${walked}${told}`)}.`, ...after];
}

// —— The chance missed ——

function chanceSentences(blow: Blow, voice: Voice): string[] {
    const san = (i: number) => move(blow.line.sans[i]!);
    const [victim] = blow.targets;
    const loser = other(blow.by);
    const deal = bargain(blow.toll, loser, voice);
    const cost = deal ? `, ${deal}` : '';
    const told = capital(`${opening(blow, voice, true)}${strike(blow, voice, true)}`);
    switch (blow.motif) {
        case 'mate': {
            if (blow.next) return [`${told}.`];
            const moves = Math.ceil((blow.at + 1) / 2);
            return [`Il y avait ${danger(moves === 1 ? 'mat en un coup' : `mat en ${NUMBER[moves] ?? moves} coups`)} : ${mating(blow).join(', puis ')}${blow.theme ? `, le ${mateName(blow.theme)}` : ''}.`];
        }
        case 'retake':
            return [`${capital(says(loser, voice, { tu: 'venais', il: 'venait', ils: 'venaient' }))} de prendre en ${victim!.square} : il fallait ${toneTag('best', 'reprendre')}, ${san(0)}.`];
        case 'take': {
            if (blow.prelude?.kind === 'saves') return [`${san(0)} mettait ${nameOf(blow.prelude.piece!, voice, false)} à l’abri, et ${aimed(blow, 0, voice)} restait à prendre${cost}.`];
            if (blow.at > 0) return [`${capital(opening(blow, voice, true))}${san(blow.at)} prenait ${aimed(blow, 0, voice)}${cost}.`];
            if (blow.odds?.guards === 0) return [`${capital(aimed(blow, 0, voice))} n’était ${danger(`pas défendu${e(victim!)}`)} : ${san(0)} ${le(victim!)} prenait${cost}.`];
            return [`${capital(aimed(blow, 0, voice))} était ${danger('à prendre')}, ${thereToTake(blow, voice)} : ${san(0)}${cost}.`];
        }
        case 'chase':
            return [`${told}${exposed(blow) ? ` : ${il(victim!)} devait fuir,` : ', qui devait fuir :'} ${toneTag('idea', 'un coup de gagné')}.`];
        case 'checks':
            return [hunted(blow, voice, true)];
        case 'promotion':
            return [`${capital(nameOf(blow.striker, voice))} pouvait aller à dame : ${san(0)}.`];
        default:
            return [`${told}.`, ...outcome(blow, voice, true)];
    }
}

// —— The mate ——

/** The moves of the side that mates, in order. */
const mating = (blow: Blow) => blow.line.sans.filter((_, i) => i % 2 === blow.at % 2).map(move);
/** « mat du couloir », « mat étouffé ». */
const mateName = (theme: Theme) => THEME_NAMES[theme].replace(/^M/, 'm');

function mateSentences(mistake: Mistake, blow: Blow, voice: Voice): string[] {
    const moves = mating(blow);
    const named = blow.theme ? `le ${danger(mateName(blow.theme))}` : '';
    const alone = named ? `${moves[0]}, et c’est ${named}` : `${moves[0]} est ${MATE}`;
    const played = moves.length === 1 ? alone : `${moves.join(', puis ')} : c’est ${named || MATE}`;
    if (blow.branch && moves.length > 1) return [`${capital(opening(blow, voice, false))}${moves.slice(1).join(', puis ')} : c’est ${named || MATE}.`];
    if (mistake.fault === 'before') {
        const many = moves.length > 2 ? `${danger(`mat en ${NUMBER[moves.length] ?? moves.length} coups`)}` : MATE;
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
        return [`C’est ${danger('pat')} : ${king(other(by))} n’a plus un seul coup, et il n’est pas en échec.`, 'Partie nulle.'];
    }
    const uncastled = mistake.uncastled ? [`${capital(king(by))} a bougé : il ne pourra plus ${toneTag('idea', 'roquer')}.`] : [];
    if (cause === 'endgame' && !blow) return [`En finale, ${toneTag('idea', 'le roi passe d’abord')}, le pion suit.`];
    if (!blow) {
        if (uncastled.length) return uncastled;
        if (light) return isMine(by, voice) || voice.viewer === null ? ['Rien de grave.'] : [];
        return [isMine(by, voice) ? 'Coup difficile à voir, passons.' : 'Une erreur difficile à voir.'];
    }
    if (cause === 'mate' || (blow.motif === 'mate' && cause !== 'chance' && !blow.next)) return mateSentences(mistake, blow, voice);
    return [...(cause === 'chance' ? chanceSentences(blow, voice) : lossSentences(mistake, blow, voice)), ...uncastled];
}

/** « Mieux : Fg3, qui met ton fou à l’abri. » `aside`: what the move does, when it has nothing to do with the reason. */
export function remedySentence(mistake: Mistake, voice: Voice, light: boolean, aside = ''): string {
    const { remedy } = mistake;
    const san = remedy?.line.sans[0];
    if (!remedy || !san) return '';
    const does = remedyClause(remedy, voice, mistake.cause) || aside;
    // The opponent's move has just been named the same: « d5 attaque ton cavalier… Mieux : d5 d’abord ».
    const first = mistake.cause !== 'chance' && mistake.blow?.line.sans.some((s, i) => i % 2 === 0 && s === san) ? ' d’abord' : '';
    return `${toneTag('best', light ? 'Un peu plus précis' : 'Mieux')} : ${move(san)}${first}${does ? `, ${does}` : ''}.`;
}

/** What the better move does, or the answer to a mistake, in a clause: « qui met ton fou à l’abri ». */
export function remedyClause(remedy: Remedy, voice: Voice, cause?: Cause): string {
    const { piece, blow, line } = remedy;
    switch (remedy.does) {
        case 'mate': return 'qui fait mat';
        case 'takes': return `qui prend ${nameOf(piece!, voice)}`;
        case 'retakes': return 'qui reprend';
        case 'retakesWith': return `qui reprend avec ${nameOf(piece!, voice, false)}`;
        case 'removes': return `qui prend ${nameOf(piece!, voice)}, l’attaquant`;
        case 'saves': return `qui met ${nameOf(piece!, voice, false)} à l’abri${line.sans[0]!.includes('+') ? ' avec échec' : ''}`;
        case 'guards': return `qui défend ${nameOf(piece!, voice)}`;
        case 'covers': return `qui protège ${nameOf(piece!, voice)}`;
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

/**
 * What Michel draws for a mistake. The move to play is green, whoever made the mistake: the one that was better, or the
 * answer to the opponent's; the opponent's own is orange, or red for what he could have done. The targets in red.
 */
export function mistakeShapes(mistake: Mistake, voice: Voice): InsightShape[] {
    const { blow } = mistake;
    if (!blow) return [];
    const mine = voice.viewer === null ? mistake.cause === 'chance' : isMine(blow.by, voice);
    const [first, then]: [InsightTone, InsightTone] = mine ? ['best', 'idea'] : mistake.cause === 'chance' ? ['threat', 'threat'] : ['reply', 'threat'];
    const shapes: InsightShape[] = [];
    const arrow = (uci: Uci, tone: InsightTone): void => {
        shapes.push({ kind: 'arrow', from: uci.slice(0, 2), to: uci.slice(2, 4), tone, ...(tone === 'best' ? {} : { dashed: true }) });
    };
    const { moves } = blow.line;
    if (moves[0]) arrow(moves[0], first);
    const next = blow.next?.uci ?? (blow.at > 0 ? moves[blow.at] : blow.takes ? moves[blow.takes] : undefined);
    if (next && next !== moves[0]) arrow(next, then);
    for (const square of (blow.marks ?? []).slice(0, 2)) shapes.push({ kind: 'square', square, tone: 'threat' });
    return shapes;
}
