import { distance, fileOf, rankOf, type Role, type Side } from '../board/Position.ts';
import type { Uci } from '../types.ts';
import { type Cause, LESSONS } from './Causes.ts';
import type { Blow, Mistake, Remedy } from './Mistake.ts';
import type { Actor } from './Scene.ts';
import type { InsightShape } from './Shapes.ts';
import type { Toll } from './Toll.ts';
import { capital, determiner, FEMININE, isMine, list, move, nameOf, NOUN, NUMBER, piecesText, says, toneTag, type Voice } from './Voice.ts';

/**
 * Michel's words for a mistake (Mistake.ts): the reason first, with the pieces and the moves that show it, then the move
 * that was better and what it does. Whole, short sentences: the bubble of the review cuts between two of them.
 *
 * The same sentence serves both sides (« ton fou h4 était attaqué par son pion g5 », « son fou h4 était attaqué par ton
 * pion g5 »), and a chance missed is the same blow told in the past (« Cd5 attaquait sa dame et son fou »).
 */

const it = (piece: Pick<Actor, 'role'>) => (FEMININE.has(piece.role) ? 'la' : 'le');
const they = (piece: Pick<Actor, 'role'>) => (FEMININE.has(piece.role) ? 'elle' : 'il');
const e = (piece: Pick<Actor, 'role'>) => (FEMININE.has(piece.role) ? 'e' : '');
const times = (n: number) => (n === 1 ? 'une seule fois' : `${NUMBER[n] ?? n} fois`);

/** « la diagonale », « la colonne », « la rangée » between two squares. */
function lineBetween(a: string, b: string): string {
    return fileOf(a) === fileOf(b) ? 'la colonne' : rankOf(a) === rankOf(b) ? 'la rangée' : 'la diagonale';
}

/** « ta dame », « deux pièces », « ta tour et un pion »: what a side gives. */
function given(roles: readonly Role[], side: Side, voice: Voice): string {
    if (roles.length === 1) return `${determiner({ role: roles[0]!, side }, voice)} ${NOUN[roles[0]!]}`;
    if (roles.length === 2 && roles.every((r) => r === 'n' || r === 'b')) return 'deux pièces';
    return piecesText(roles);
}

/** « ta dame contre un cavalier », when both sides give something. */
function tradeText(toll: Toll | undefined, side: Side, voice: Voice): string {
    return toll?.lost.length && toll.won.length ? `${given(toll.lost, side, voice)} contre ${piecesText(toll.won)}` : '';
}

/** « Tu perds ta dame contre un cavalier. », « Tu gagnais son fou. » */
function outcome(blow: Blow, voice: Voice, past: boolean): string {
    const loser: Side = blow.by === 'w' ? 'b' : 'w';
    if (!blow.toll?.lost.length || blow.takes === undefined) return '';
    const what = tradeText(blow.toll, loser, voice) || given(blow.toll.lost, loser, voice);
    const subject = past ? says(blow.by, voice, { tu: 'gagnais', il: 'gagnait', ils: 'gagnaient' }) : says(loser, voice, { tu: 'perds', il: 'perd', ils: 'perdent' });
    return `${capital(subject)} ${what}.`;
}

/** The first moves, when the blow comes later: « Tcd1 chasse ta dame, puis ». */
function opening(blow: Blow, voice: Voice, past: boolean): string {
    const sans = blow.line.sans;
    if (!blow.prelude || blow.at < 2 || !sans[0]) return '';
    if (blow.branch) return `${capital(ifTakenBack(blow, voice))} (${move(sans[1]!)}), `;
    const first = move(sans[0]);
    switch (blow.prelude.kind) {
        case 'check': case 'trade': return `Après ${sans.slice(0, blow.at).map(move).join(' ')}, `;
        case 'chase': return `${first} ${past ? 'chassait' : 'chasse'} ${nameOf(blow.prelude.piece!, voice)}, puis `;
        default: return `${first}, puis `;
    }
}

function ifTakenBack(blow: Blow, voice: Voice): string {
    const taker: Side = blow.by === 'w' ? 'b' : 'w';
    const verb = says(taker, voice, { tu: 'reprends', il: 'reprend', ils: 'reprennent' });
    return verb.startsWith('il ') ? `s’${verb}` : `si ${verb}`;
}

const undefended = (blow: Blow) => blow.odds?.guards === 0;

/** What the blow does: « Cd5 attaque ta dame et ton fou e7 en même temps ». No capital: the opening may come first. */
function strike(blow: Blow, voice: Voice, past: boolean): string {
    const verb = (now: string, then: string) => (past ? then : now);
    const san = move(blow.line.sans[blow.at]!);
    const [a, b] = blow.targets;
    const name = (piece: Actor) => nameOf(piece, voice);
    const both = b ? `${name(a!)} et ${name(b)}` : a ? name(a) : '';
    if (blow.next) {
        const next = move(blow.next.san);
        if (blow.motif === 'mate') return `${san} ${verb('menace', 'menaçait')} ${next}, ${toneTag('threat', 'mat')}`;
        return `${san} ${verb('menace', 'menaçait')} ${next}, une ${toneTag('threat', 'fourchette')} sur ${both}`;
    }
    switch (blow.motif) {
        case 'fork':
            return `${san} ${verb('attaque', 'attaquait')} ${both} ${toneTag('threat', 'en même temps')}`;
        case 'discovery': {
            const [aside, slider] = [blow.through!, blow.striker];
            const steps = `${san} : ${name(aside)} ${verb('s’écarte', 's’écartait')}`;
            if (a!.role === 'k') return `${steps}, ${name(slider)} ${verb('donne', 'donnait')} ${toneTag('threat', 'échec')}${b ? `, et ${they(aside)} ${verb('attaque', 'attaquait')} ${name(b)}` : ''}`;
            return `${steps}, et ${name(slider)} ${verb('vise', 'visait')} ${name(a!)}${b ? `, pendant qu’${they(aside)} ${verb('attaque', 'attaquait')} ${name(b)}` : ''}`;
        }
        case 'skewer':
            return `${san} ${verb('attaque', 'attaquait')} ${name(a!)}, avec ${name(b!)} ${toneTag('threat', 'juste derrière')}`;
        case 'pin':
            return `${san} ${verb('cloue', 'clouait')} ${name(a!)} sur ${name(blow.through!)}${b ? ` : ${they(a!)} ne ${verb('défend', 'défendait')} plus ${name(b)}` : ` : ${they(a!)} ne ${verb('défend', 'défendait')} plus rien`}`;
        case 'trap':
            return `${san} ${verb('attaque', 'attaquait')} ${name(a!)}, qui ${verb('n’a', 'n’avait')} ${toneTag('threat', 'aucune fuite')}`;
        case 'guard': {
            const guard = blow.through!;
            const taken = blow.line.moves[blow.at]!.slice(2, 4) === guard.square;
            if (taken) return `${san} ${verb('prend', 'prenait')} ${name(guard)}, qui défend ${name(a!)}`;
            return `${san} ${verb('attire', 'attirait')} ${name(guard)}, qui défend ${name(a!)}`;
        }
        case 'chase':
        case 'attack':
            return `${san} ${verb('attaque', 'attaquait')} ${name(a!)}${undefended(blow) ? ', que rien ne défend' : ''}`;
        case 'queens':
            return `${san} ${verb('échange', 'échangeait')} les dames`;
        default:
            return san;
    }
}

/** « ton roi est resté au centre », « ton roi n’a plus d’abri ». */
function kingText(king: Actor, voice: Voice): string {
    const centre = fileOf(king.square) >= 2 && fileOf(king.square) <= 5;
    return `${nameOf(king, voice)} ${centre ? 'est resté au centre' : 'n’a plus d’abri'}`;
}

/** Why the piece was there to take: nothing guards it, a cheaper piece attacks it, more attackers than guards. */
function thereToTake(blow: Blow, voice: Voice): string {
    const victim = blow.targets[0]!;
    const taker = blow.striker;
    const cheaper = RANK[taker.role] < RANK[victim.role];
    const odds = blow.odds;
    if (cheaper) return `attaqué${e(victim)} par ${nameOf(taker, voice)}`;
    if (odds?.guards === 0) return `attaqué${e(victim)}, et sans défense`;
    if (odds && odds.guards > 0 && odds.attackers > odds.guards) return `attaqué${e(victim)} ${times(odds.attackers)} et défendu${e(victim)} ${times(odds.guards)}`;
    return `attaqué${e(victim)} par ${nameOf(taker, voice)}`;
}
const RANK: Readonly<Record<Role, number>> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** The mistake that lets the opponent strike. */
function lossSentences(mistake: Mistake, blow: Blow, voice: Voice): string[] {
    const { fault, moved } = mistake;
    const name = (piece: Actor) => nameOf(piece, voice);
    const [victim] = blow.targets;
    const san = (i: number) => move(blow.line.sans[i]!);
    const loser = mistake.by;
    const toll = tradeText(blow.toll, loser, voice);
    const cost = toll ? ` : ${toll}` : '';

    if (blow.motif === 'take' && victim) {
        const takes = blow.takes!;
        const first = takes > 0 && !blow.branch ? `${san(0)} d’abord, puis ${san(takes)} ${it(victim)} prend` : `${san(takes)} ${it(victim)} prend`;
        switch (fault) {
            case 'took': {
                const guards = mistake.took!.guards.slice(0, 2).map(name);
                return [`${capital(name(mistake.took!.piece))} était défendu${e(mistake.took!.piece)}${guards.length ? ` par ${list(guards)}` : ''}.`, `Après ${san(takes)}, ${says(loser, voice, { tu: 'perds', il: 'perd', ils: 'perdent' })} ${toll || given(blow.toll!.lost, loser, voice)}.`];
            }
            case 'put':
                return [`${capital(says(loser, voice, { tu: 'poses', il: 'pose', ils: 'posent' }))} ${nameOf(moved, voice, false)} en ${moved.square}, où ${name(blow.striker)} ${it(victim)} prend (${san(takes)})${cost}.`];
            case 'before':
                return [`${capital(name(victim))} était ${toneTag('threat', 'déjà')} ${thereToTake(blow, voice)} : ${first}${cost}.`];
            case 'left': {
                const gone = { ...moved, square: mistake.from };
                return [`${capital(nameOf(gone, voice))} défendait ${name(victim)}.`, `En partant, ${they(moved)} l’abandonne : ${first}${cost}.`];
            }
            case 'unpinned': {
                const gone = { ...moved, square: mistake.from };
                return [`${capital(nameOf(gone, voice))} était ${toneTag('threat', `cloué${e(moved)}`)} devant ${name(victim)}.`, `En partant, ${they(moved)} ${it(victim)} laisse en prise : ${first}${cost}.`];
            }
            case 'opened': {
                const gone = { ...moved, square: mistake.from };
                return [`${capital(nameOf(gone, voice))} fermait ${lineBetween(blow.striker.square, victim.square)} : sans ${FEMININE.has(moved.role) ? 'elle' : 'lui'}, ${first}${cost}.`];
            }
            case 'cut':
                return [`${capital(name(moved))} coupe ${name(victim)} de sa défense : ${first}${cost}.`];
            default:
                return takes > 0 ? [`${san(0)}, puis ${san(takes)} : ${toll || `${says(loser, voice, { tu: 'perds', il: 'perd', ils: 'perdent' })} ${given(blow.toll?.lost ?? [], loser, voice)}`}.`] : [`${capital(first)}${cost}.`];
        }
    }

    if (blow.motif === 'checks') {
        const [one, two] = blow.line.sans.filter((s, i) => (i - blow.at) % 2 === 0 && s.includes('+'));
        const head = blow.branch ? opening(blow, voice, false) : blow.at > 0 ? `${san(0)}, puis ` : '';
        return [`${capital(`${head}${move(one!)}${two ? `, puis ${move(two)}` : ''} : ${kingText(victim!, voice)}, sous les ${toneTag('threat', 'échecs')}`)}.`];
    }
    if (blow.motif === 'shelter') return [`${capital(opening(blow, voice, false))}${move(blow.line.sans[blow.at]!)} casse les pions devant ${name(victim!)}.`];
    if (blow.motif === 'promotion') return [`Plus rien n’arrête ${name(blow.striker)} : ${says(blow.striker.side, voice, { tu: 'fais', il: 'fait', ils: 'font' })} une dame (${move(blow.line.sans[blow.at]!)}).`];

    const blowText = strike(blow, voice, false);
    const told = `${opening(blow, voice, false)}${blowText}`;
    const after = outcome(blow, voice, false);
    // The blow was threatened already.
    if (fault === 'before' && blow.branch) {
        const trap = blow.line.sans;
        const head = says(blow.by, voice, { tu: 'menaçais', il: 'menaçait', ils: 'menaçaient' });
        const guard = blow.through;
        return [
            `${capital(head)} ${move(trap[0]!)}${guard && blow.motif === 'guard' ? ` : ${name(guard)} protège ${name(victim!)}` : ''}.`,
            `${capital(ifTakenBack(blow, voice))} (${move(trap[1]!)}), ${move(trap[blow.takes ?? 2]!)} ${victim ? `prend ${nameOf(victim, voice, false)}` : ''}.`,
        ];
    }
    if (blow.branch) return [`${capital(told)}.`];
    if (fault === 'before' && (blow.motif === 'chase' || blow.motif === 'attack')) {
        return [`${capital(name(victim!))} était ${toneTag('threat', 'déjà')} attaqué${e(victim!)}, et ${they(victim!)} l’est toujours après ${san(0)}.`];
    }
    if (fault === 'before' && mistake.cause === 'threat') {
        const threat = `${capital(says(blow.by, voice, { tu: 'menaçais', il: 'menaçait', ils: 'menaçaient' }))} ${move(blow.line.sans[0]!)}`;
        if (blow.at >= 2) return [`${threat}.`, `${capital(told)}.`, ...(after ? [after] : [])];
        return [`${threat}${blow.next ? `, avec l’idée ${move(blow.next.san)}` : ''}.`, `${capital(blow.next ? `une ${toneTag('threat', 'fourchette')} sur ${list(blow.targets.map(name))}` : `${it2(blow)} ${afterMove(blowText, blow)}`)}.`, ...(after ? [after] : [])];
    }
    if (fault === 'opened' && victim) {
        const gone = { ...moved, square: mistake.from };
        return [`${capital(nameOf(gone, voice))} fermait ${lineBetween(blow.striker.square, victim.square)} : sans ${FEMININE.has(moved.role) ? 'elle' : 'lui'}, ${told}.`, ...(after && blow.takes !== undefined ? [after] : [])];
    }
    if (fault === 'left' && victim) {
        const gone = { ...moved, square: mistake.from };
        return [`${capital(nameOf(gone, voice))} défendait ${name(victim)}. En partant, ${they(moved)} l’abandonne : ${told}.`, ...(after ? [after] : [])];
    }
    if (blow.motif === 'chase' || (blow.motif === 'attack' && blow.takes === undefined)) {
        const lost = isMine(loser, voice) ? 'un coup de perdu' : voice.viewer === null ? 'un coup de perdu' : 'un coup de gagné pour toi';
        if (fault === 'put') return [`${capital(says(loser, voice, { tu: 'poses', il: 'pose', ils: 'posent' }))} ${nameOf(moved, voice, false)} en ${moved.square}, où ${move(blow.line.sans[0]!)} l’attaque aussitôt : ${toneTag('idea', lost)}.`];
        return [`${capital(told)}${blow.motif === 'chase' ? `, qui doit fuir : ${toneTag('idea', lost)}` : ''}.`];
    }
    // The piece moved is one of the targets: what the move brought there.
    const walked = fault === 'put' && !mistake.took ? `Avec ${nameOf(moved, voice, false)} en ${moved.square}, ` : '';
    return [`${capital(`${walked}${walked ? told.charAt(0).toLowerCase() + told.slice(1) : told}`)}.`, ...(after ? [after] : [])];
}

/** « Cd5+ attaque ton roi… » once Cd5+ has been named: « Il attaque ton roi… ». */
const it2 = (blow: Blow) => (blow.motif === 'discovery' ? '' : 'Ce coup');
function afterMove(text: string, blow: Blow): string {
    const san = move(blow.line.sans[blow.at]!);
    const rest = text.startsWith(san) ? text.slice(san.length).trim() : text;
    return rest.startsWith(':') ? rest.slice(1).trim() : rest;
}

/** The chance missed: what the move should have done. */
function chanceSentences(mistake: Mistake, blow: Blow, voice: Voice): string[] {
    const name = (piece: Actor) => nameOf(piece, voice);
    const san = (i: number) => move(blow.line.sans[i]!);
    const [victim] = blow.targets;
    const loser: Side = blow.by === 'w' ? 'b' : 'w';
    const toll = tradeText(blow.toll, loser, voice);
    const cost = toll ? ` : ${toll}` : '';
    switch (blow.motif) {
        case 'mate': {
            const moves = Math.ceil((blow.at + 1) / 2);
            if (moves === 1) return [`Il y avait ${toneTag('threat', 'mat en un coup')} : ${san(0)}.`];
            return [`Il y avait ${toneTag('threat', `mat en ${NUMBER[moves] ?? moves} coups`)} : ${san(0)}, puis ${san(blow.at)}.`];
        }
        case 'retake':
            return [`${capital(says(loser, voice, { tu: 'venais', il: 'venait', ils: 'venaient' }))} de prendre en ${victim!.square} : il fallait reprendre, ${san(0)}.`];
        case 'take': {
            if (blow.prelude?.kind === 'saves') return [`${san(0)} mettait ${nameOf(blow.prelude.piece!, voice, false)} à l’abri, et ${name(victim!)} restait à prendre${cost}.`];
            if (blow.at > 0) return [`${capital(opening(blow, voice, true))}${san(blow.at)} prenait ${name(victim!)}${cost}.`];
            if (blow.odds?.guards === 0) return [`${capital(name(victim!))} n’était pas défendu${e(victim!)} : ${san(0)} ${it(victim!)} prenait${cost}.`];
            return [`${capital(name(victim!))} était à prendre, ${thereToTake(blow, voice)} : ${san(0)}${toll ? `, ${toll}` : ''}.`];
        }
        case 'queens':
            return [`Il fallait échanger les dames (${san(0)}).`];
        case 'chase':
            return [`${capital(strike(blow, voice, true))}, qui devait fuir : ${toneTag('idea', 'un coup de gagné')}.`];
        case 'promotion':
            return [`${capital(name(blow.striker))} pouvait aller à dame : ${san(0)}.`];
        case 'guard':
            return [`${capital(`${opening(blow, voice, true)}${strike(blow, voice, true)}`)} : ${blow.takes !== undefined ? `${san(blow.takes)} ${it(victim!)} prenait ensuite` : 'plus rien ne le protégeait'}.`];
        default: {
            const after = outcome(blow, voice, true);
            return [`${capital(`${opening(blow, voice, true)}${strike(blow, voice, true)}`)}.`, ...(after ? [after] : [])];
        }
    }
}

function mateSentences(mistake: Mistake, blow: Blow, voice: Voice): string[] {
    const moves = blow.line.sans.filter((_, i) => i % 2 === blow.at % 2).map(move);
    const gone = { ...mistake.moved, square: mistake.from };
    const mate = toneTag('threat', 'mat');
    const played = moves.length === 1 ? `${moves[0]} est ${mate}` : `${list(moves).replace(' et ', ', puis ')} : c’est ${mate}`;
    if (mistake.fault === 'before') return [`${capital(says(blow.by, voice, { tu: 'menaçais', il: 'menaçait', ils: 'menaçaient' }))} ${mate} : ${moves.join(', puis ')}.`];
    if (mistake.fault === 'left') return [`${capital(nameOf(gone, voice))} gardait la case ${blow.line.moves[0]!.slice(2, 4)} : sans ${FEMININE.has(gone.role) ? 'elle' : 'lui'}, ${played}.`];
    if (mistake.fault === 'opened') return [`${capital(nameOf(gone, voice))} fermait le passage : sans ${FEMININE.has(gone.role) ? 'elle' : 'lui'}, ${played}.`];
    if (mistake.took) return [`${capital(says(mistake.by, voice, { tu: 'prends', il: 'prend', ils: 'prennent' }))} ${nameOf(mistake.took.piece, voice, false)}, mais ${played}.`];
    return [`${capital(played)}.`];
}

/** Why the move is a mistake, in one to three short sentences. */
export function reasonSentences(mistake: Mistake, voice: Voice, light: boolean): string[] {
    const { blow, cause } = mistake;
    if (cause === 'wasted') {
        if (mistake.drawn === 'material') return ['Il ne reste plus de quoi mater : partie nulle.'];
        const king: Actor = { square: 'e1', role: 'k', side: mistake.by === 'w' ? 'b' : 'w' };
        return [`C’est ${toneTag('threat', 'pat')} : ${nameOf(king, voice)} n’a plus un seul coup, et il n’est pas en échec.`, 'Partie nulle.'];
    }
    if (cause === 'endgame' && !blow) return ['En finale, le roi passe d’abord, le pion suit.'];
    if (!blow) return [light ? '' : 'Coup difficile à voir, passons.'].filter(Boolean);
    if (cause === 'mate') return mateSentences(mistake, blow, voice);
    return cause === 'chance' ? chanceSentences(mistake, blow, voice) : lossSentences(mistake, blow, voice);
}

/** « Mieux : Fg3, qui met ton fou à l’abri. » */
export function remedySentence(remedy: Remedy | undefined, mistake: Mistake, voice: Voice, light: boolean, aside = ''): string {
    const san = remedy?.line.sans[0];
    if (!remedy || !san) return '';
    const head = light ? `Rien de grave : ${move(san)}` : `${toneTag('best', 'Mieux')} : ${move(san)}`;
    const does = remedyClause(remedy, mistake, voice) || aside;
    if (light) return does ? `${head} était plus précis, ${does}.` : `${head} était un peu plus précis.`;
    return `${head}${does ? `, ${does}` : ''}.`;
}

function remedyClause(remedy: Remedy, mistake: Mistake, voice: Voice): string {
    const piece = remedy.piece;
    switch (remedy.does) {
        case 'mate': return 'qui fait mat';
        case 'takes': return `qui prend ${nameOf(piece!, voice)}`;
        case 'retakes': return 'qui reprend';
        case 'saves': return `qui met ${nameOf(piece!, voice, false)} à l’abri`;
        case 'guards': return `qui défend ${nameOf(piece!, voice)}`;
        case 'covers': return `qui protège ${nameOf(piece!, voice)}`;
        case 'castles': return `et ${nameOf({ square: 'e1', role: 'k', side: mistake.by }, voice)} est à l’abri`;
        case 'queens': return mistake.cause === 'king' ? 'qui échange les dames : sans elles, plus d’attaque' : 'qui échange les dames';
        case 'check': return 'avec échec';
        case 'strikes': {
            const blow = remedy.blow!;
            const names = list(blow.targets.map((t) => nameOf(t, voice)));
            if (blow.next) return `qui menace ${move(blow.next.san)}`;
            return blow.motif === 'pin' ? `qui cloue ${nameOf(blow.targets[0]!, voice)}` : `qui attaque ${names}`;
        }
        default: return '';
    }
}

/** The rule to take away, for the player's own mistakes. */
export function lessonOf(cause: Cause): string {
    return LESSONS[cause] ?? '';
}

/** What Michel draws for a mistake: the answer in orange and what it hits in red, or the chance in green. */
export function mistakeShapes(mistake: Mistake): InsightShape[] {
    const { blow } = mistake;
    if (!blow) return [];
    const shapes: InsightShape[] = [];
    const arrow = (uci: Uci, tone: 'best' | 'reply' | 'threat', dashed = true): InsightShape => ({ kind: 'arrow', from: uci.slice(0, 2), to: uci.slice(2, 4), tone, ...(dashed ? { dashed } : {}) });
    const [first] = blow.line.moves;
    if (first) shapes.push(mistake.cause === 'chance' ? arrow(first, 'best', false) : arrow(first, 'reply'));
    const then = blow.next?.uci ?? (blow.at > 0 ? blow.line.moves[blow.at] : blow.takes ? blow.line.moves[blow.takes] : undefined);
    if (then && then !== first && distance(then.slice(0, 2), then.slice(2, 4)) > 0) shapes.push(arrow(then, 'threat'));
    for (const square of (blow.marks ?? []).slice(0, 2)) shapes.push({ kind: 'square', square, tone: 'threat' });
    return shapes;
}
