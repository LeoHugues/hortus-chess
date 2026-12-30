import { other, Position, type Role } from '../board/Position.ts';
import type { Actor, Idea } from './Reasoning.ts';
import { actor, play } from './Scene.ts';
import type { Toll } from './Toll.ts';
import { capital, FEMININE, gainText, given, isMine, list, move, nameOf, NOUN, PLURAL, says, speaker, speaking, supposing, THEME_NAMES, toneFor, toneTag, type Voice, wants, winText } from './Voice.ts';

/**
 * The coach's words for an idea (Reasoning.ts); what is drawn for it is in Staging.ts. They speak to the player
 * (« ton fou », « tu menaces »), of the opponent in the third person (« son cavalier », « il reprend »); on a
 * board that is nobody's, of « les Blancs » and « les Noirs ». Short sentences, the reason first, the
 * moves written the French way (Fxf6); the words that matter in the colour of the drawing (Shapes.ts).
 *
 * What a move simply does, both coaches say alike; of a threat of his, Véra asks « Que veut-il ? » first.
 */
export { frenchMove, gainText, nameOf, THEME_NAMES, type Voice } from './Voice.ts';

/** « À retenir : avant de prendre, compte qui peut reprendre. », « À retenir. Avant de prendre : qui peut reprendre ? » */
export const lessonText = (lesson: string, voice: Pick<Voice, 'coach'>): string =>
    speaking(voice) === 'vera' || lesson.includes(' : ') ? `<em>À retenir.</em> ${lesson}` : `<em>À retenir :</em> ${lesson.charAt(0).toLowerCase()}${lesson.slice(1)}`;

/** What a move does, in a clause: « qui sort ton cavalier ». */
export function simpleClause(idea: Idea, voice: Voice): string {
    const [a, b] = idea.actors;
    switch (idea.kind) {
        case 'wins': return `qui gagne ${b ? nameOf(b, voice) : gainText(idea.gain ?? 1)}`;
        case 'tactic': return idea.theme ? `avec ${toneTag(toneFor(idea.by, voice), THEME_NAMES[idea.theme].toLowerCase())} à la clé` : `qui gagne ${winText(idea.toll, idea.gain ?? 1)}`;
        case 'develops': return `qui sort ${nameOf(a!, voice, false)}`;
        case 'castles': return `et ${nameOf({ ...a!, role: 'k' }, voice, false)} est à l’abri`;
        case 'center': return 'qui occupe le centre';
        case 'recapture': return 'qui reprend';
        case 'trade': return idea.detail === 'offer' ? `qui propose ${a && a.role === b?.role ? `l’échange des ${PLURAL[a.role]}` : 'un échange'}` : idea.detail === 'even' && b ? `qui prend ${nameOf(b, voice)} en échange` : a && b ? `qui échange ${a.role === b.role ? `les ${PLURAL[a.role]}` : `${nameOf(a, voice, false)} contre ${nameOf(b, voice, false)}`}` : 'qui échange';
        case 'unpins': return 'qui lève le clouage';
        case 'parries': return `qui pare ${voice.viewer === null ? 'la' : isMine(idea.by, voice) ? 'sa' : 'ta'} menace${idea.line?.sans[0] ? ` (${move(idea.line.sans[0])})` : ''}`;
        case 'passedPawn': return idea.detail === 'push' ? `qui pousse ${nameOf(a!, voice, false)} passé` : 'qui crée un pion passé';
        case 'kingActivity': return `qui active ${nameOf(a!, voice, false)}`;
        default: return '';
    }
}

/**
 * A tactic told with its pieces: « Élimination du défenseur : son cavalier f6 protège son fou g4. »; when they are not
 * in place yet, with the moves that bring them there: « Fourchette : après Rd8, Fxd7+ attaque son roi et sa dame. »
 * Without a name, nothing: what it wins is enough. `done`: the tactic has been played (the defender is gone:
 * « protégeait »).
 */
function themeSentence(idea: Idea, voice: Voice, done: boolean): string {
    const { theme } = idea;
    if (!theme) return '';
    const name = toneTag(toneFor(idea.by, voice), THEME_NAMES[theme]);
    const [a, b, c, d] = idea.actors;
    const il = (actor: Actor) => (FEMININE.has(actor.role) ? 'elle' : 'il');
    const when = later(idea, voice);
    // The piece that forks or pins is named without its square: it is not there yet.
    const who = when || (a ? nameOf(a, voice, false) : '');
    if (theme === 'capturingDefender' && a && b) return `${name} : ${when ? `${when} prend ${nameOf(a, voice)}, qui protège ${nameOf(b, voice)}` : `${nameOf(a, voice)} ${done ? 'protégeait' : 'protège'} ${nameOf(b, voice)}`}.`;
    if (theme === 'fork' && a && b && c) return `${name} : ${who} attaque ${nameOf(b, voice)} et ${nameOf(c, voice)}.`;
    if (theme === 'pin' && a && b && c) return `${name} : ${who} cloue ${nameOf(b, voice)} sur ${nameOf(c, voice)}.`;
    if (theme === 'skewer' && a && b && c) return `${name} : ${who} attaque ${nameOf(b, voice)}, avec ${nameOf(c, voice)} juste derrière.`;
    if (theme === 'discoveredAttack' && a && b && c) {
        const strikes = b.role === 'k' ? 'donne échec' : `attaque ${nameOf(b, voice)}`;
        if (when) return `${name} : ${when} démasque ${nameOf(a, voice, false)}, qui ${strikes}.`;
        return `${name} : ${nameOf(c, voice, false)} s’écarte, ${nameOf(a, voice, false)} ${strikes}${d ? `, et ${il(c)} attaque ${nameOf(d, voice)}` : ''}.`;
    }
    if (theme === 'trappedPiece' && a) return `${name} : ${when ? `${when} enferme ${nameOf(a, voice)}` : `${nameOf(a, voice)} n’a plus aucune case pour s’échapper`}.`;
    if (theme === 'promotion' && a) return `${name} en vue : ${nameOf(a, voice)} file vers la dame.`;
    if (theme === 'deflection' && a && b) return `${name} : ${when ? `${when} oblige ${nameOf(a, voice)} à lâcher` : `${nameOf(a, voice)} doit lâcher`} ${nameOf(b, voice)}, qu’${il(a)} gardait.`;
    if (theme === 'doubleCheck' && a && b && c) return `${name} : ${when ? `${when}, ` : ''}${nameOf(a, voice, false)} et ${nameOf(b, voice, false)} donnent échec à la fois, seul ${nameOf(c, voice, false)} peut bouger.`;
    if (theme === 'exposedKing' && a) return `${name} : ${when ? `${when} attaque ${nameOf(a, voice, false)}, que ses pions n’abritent plus` : `${nameOf(a, voice)} n’a plus ses pions pour l’abriter`}.`;
    return `${name}${speaker(voice)(' !', '.')}`;
}

/** The moves before a tactic is in place: « après Rd8, Fxd7+ », « s’il reprend (gxf6), Cxf6+ »; nothing when it is there at once. */
function later(idea: Idea, voice: Voice): string {
    const sans = idea.line?.sans ?? [];
    if ((idea.at ?? 1) < 3 || sans.length < 3) return '';
    const next = move(sans[2]!);
    return idea.branch === 'if' ? given(`${ifTakesBack(idea.by === 'w' ? 'b' : 'w', voice)} (${move(sans[1]!)})`, next, voice) : `après ${move(sans[1]!)}, ${next}`;
}

/** « s’il reprend », « si tu reprends », « si les Noirs reprennent ». */
const ifTakesBack = (side: Actor['side'], voice: Voice): string => supposing(says(side, voice, { tu: 'reprends', il: 'reprend', ils: 'reprennent' }));

/** What the third move of a line wins: the piece the defender guarded, the one it takes when the tactic has no name, or the material. */
function winsWhat(idea: Idea, voice: Voice): string {
    if (idea.theme === 'capturingDefender' && idea.actors[1]) return `gagne ${nameOf(idea.actors[1], voice, false)}`;
    const taken = takenThird(idea);
    const kept = keeps(idea, taken);
    if (kept && !idea.theme) return `gagne ${nameOf(taken!, voice)}`;
    if (!idea.gain || idea.gain < 1) return 'fait mal';
    const gain = winText(idea.toll, idea.gain);
    // That piece is traded, on the way to what is won in the end.
    return taken && !kept ? `prend ${nameOf(taken, voice)} : au bout du compte, ${says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${gain}` : `gagne ${gain}`;
}

/** The piece taken third is part of what is won in the end; a bishop or a knight, all the same. */
function keeps({ toll }: Idea, taken: Actor | undefined): boolean {
    const minor = (role: Role) => (role === 'b' ? 'n' : role);
    return !!taken && !!toll?.won.some((role) => minor(role) === minor(taken.role));
}

/** What the words of a tactic say it wins in the end; nothing when they only name the piece that falls (winsWhat). */
export function tollSaid(idea: Idea): Toll | undefined {
    const named = !!idea.branch && (idea.theme === 'capturingDefender' || (!idea.theme && keeps(idea, takenThird(idea))));
    return named ? undefined : idea.toll ?? undefined;
}

/** The piece, not a pawn, that the third move of a line takes. */
function takenThird({ line }: Idea): Actor | undefined {
    let fen = line!.fen;
    for (const uci of line!.moves.slice(0, 2)) fen = play(fen, uci)?.after ?? fen;
    const taken = play(fen, line!.moves[2] ?? '')?.captured && actor(Position.fromFen(fen), line!.moves[2]!.slice(2, 4));
    return taken && taken.role !== 'p' ? taken : undefined;
}

/**
 * What a tactic brings, told after it: the moves that win, if the opponent takes back the obvious way (« S’il reprend
 * (gxf6), Fxg4 gagne son fou. », « Après gxf6, Fxg4 gagne son fou. »), or the material (« Tu gagnes la dame. »).
 */
function sequel(idea: Idea, voice: Voice): string {
    const sans = idea.line?.sans ?? [];
    if (idea.branch && sans.length >= 3 && !later(idea, voice)) {
        const wins = `${move(sans[2]!)} ${winsWhat(idea, voice)}`;
        return ` ${capital(idea.branch === 'fell' ? `après ${move(sans[1]!)}, ${wins}` : given(`${ifTakesBack(idea.by === 'w' ? 'b' : 'w', voice)} (${move(sans[1]!)})`, wins, voice))}.`;
    }
    return idea.gain && idea.gain >= 2 && idea.theme !== 'promotion' ? ` ${capital(says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' }))} ${wonOf(idea)}.` : '';
}

/** What a tactic wins, in the pieces it was told with: a bishop or a knight are worth the same, but only one of them was named. */
function wonOf({ by, toll, gain, actors }: Idea): string {
    const named = actors.flatMap(({ role, side }) => (side !== by && (role === 'n' || role === 'b') ? [role] : []));
    const same = !toll || !named[0] || named.some((role) => toll.won.includes(role)) ? toll : { ...toll, won: toll.won.map((role) => (role === 'n' || role === 'b' ? named[0]! : role)) };
    return winText(same, gain ?? 1);
}

/** What a capture wins, the piece having just been named: « une pièce », « la dame contre un cavalier ». */
function wonJustNamed(idea: Idea): string {
    const { toll } = idea;
    const minor = !toll?.lost.length && (toll?.won[0] === 'n' || toll?.won[0] === 'b');
    return minor ? 'une pièce' : winText(toll, idea.gain ?? 1);
}

/** The moves still to be played, after the one commented, before the pawns of a ruined structure stand where they are said to. */
function exchangeBefore(idea: Idea): string[] {
    const { line, actors } = idea;
    let fen = line?.fen;
    for (const [i, uci] of (line?.moves ?? []).entries()) {
        fen = play(fen!, uci)?.after;
        if (!fen) break;
        const board = Position.fromFen(fen);
        if (actors.every((p) => board.at(p.square)?.role === p.role && board.at(p.square)?.side === p.side)) return line!.sans.slice(1, i + 1);
    }
    return [];
}

/** The coach's sentence for an idea. */
export function sentence(idea: Idea, voice: Voice): string {
    const [a, b, c, d] = idea.actors;
    const say = speaker(voice);
    const tone = toneFor(idea.by, voice);
    const mine = isMine(idea.by, voice);
    const neutral = voice.viewer === null;
    const first = idea.line?.sans[0];
    switch (idea.kind) {
        case 'mate':
            return `${toneTag(tone, idea.theme ? THEME_NAMES[idea.theme] : 'Échec et mat')}${say(' !', '.')}`;
        case 'mates': {
            const { sans } = idea.line!;
            if (idea.detail === 'next') {
                const how = sans.length === 1 ? `tout de suite : ${move(sans[0]!)}` : sans.length === 3 ? `en deux coups : ${sans.map(move).join(' ')}` : `en trois coups, en commençant par ${move(sans[0]!)}`;
                return `${capital(says(idea.by, voice, { tu: 'peux', il: 'peut', ils: 'peuvent' }))} ${toneTag(tone, 'mater')} ${how}.`;
            }
            const loser = other(idea.by);
            const plays = says(loser, voice, { tu: 'joues', il: 'joue', ils: 'jouent' });
            const whatever = plays.startsWith('il ') ? `quoi qu’${plays}` : `quoi que ${plays}`;
            if (idea.detail === 'only') return `${capital(says(loser, voice, { tu: 'n’as qu’un coup', il: 'n’a qu’un coup', ils: 'n’ont qu’un coup' }))}, ${move(sans[0]!)}, et ${move(sans[1]!)} est ${toneTag(tone, 'mat')}.`;
            if (idea.detail === 'threat') return `${capital(says(idea.by, voice, { tu: 'menaces', il: 'menace', ils: 'menacent' }))} ${toneTag(tone, 'mat')} (${move(sans[1]!)}), et plus rien ne peut l’empêcher.`;
            if (sans.length === 2) return `${toneTag(tone, 'Mat')} au prochain coup, ${whatever} : après ${move(sans[0]!)}, ${move(sans[1]!)}.`;
            // Two moves can be followed, more cannot.
            return `${toneTag(tone, 'Mat')} en ${sans.length === 4 ? 'deux' : 'trois'} coups, ${whatever}${sans.length === 4 ? ` : ${sans.map(move).join(' ')}` : ''}.`;
        }
        case 'tactic':
            // The piece that falls, when that is all there is to say.
            if (!idea.theme && !idea.branch) return a ? `${capital(nameOf(a, voice))} ${toneTag(tone, 'va tomber')} : ${says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${wonJustNamed(idea)}.` : '';
            return `${themeSentence(idea, voice, true)}${sequel(idea, voice)}`.trim();
        case 'wins':
            if (!a || !b) return '';
            // One piece back, when more has just been lost.
            if (idea.detail === 'back') return `${capital(nameOf(a, voice, false))} ${toneTag(tone, 'prend')} ${nameOf(b, voice)} : ${says(idea.by, voice, { tu: 'récupères', il: 'récupère', ils: 'récupèrent' })} ${wonJustNamed(idea)}.`;
            if (idea.detail === 'exchange') return `${capital(nameOf(a, voice, false))} ${toneTag(tone, 'prend')} ${nameOf(b, voice)} : ${says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${toneTag('idea', 'la qualité')}, une tour pour un ${NOUN[a.role]}.`;
            return `${capital(nameOf(a, voice, false))} ${toneTag(tone, 'prend')} ${nameOf(b, voice)}${idea.detail === 'loose' && b.role !== 'q' ? `, qui n’était pas défendu${FEMININE.has(b.role) ? 'e' : ''}` : ''}${idea.gain === 0 ? '' : ` : ${says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${wonJustNamed(idea)}`}.`;
        case 'trade': {
            const ahead = idea.ahead && voice.level !== 'confirme' ? ` Avec ${gainText(idea.ahead)} d’avance, ${toneTag('idea', 'chaque échange')} ${mine ? 'te rapproche' : neutral ? 'rapproche' : 'le rapproche'} de la victoire.` : '';
            if (idea.detail === 'even') return a && b ? `${capital(nameOf(a, voice, false))} ${toneTag(tone, 'prend')} ${nameOf(b, voice)} en échange.` : '';
            if (idea.detail === 'queens') return `${capital(says(idea.by, voice, { tu: 'échanges', il: 'échange', ils: 'échangent' }))} ${toneTag('idea', 'les dames')} : ${mine ? 'il doit reprendre' : neutral ? 'il faut reprendre' : 'tu dois reprendre'}.${ahead}`;
            if (idea.detail === 'offer' && a && b) {
                const same = a.role === b.role;
                return `${capital(says(idea.by, voice, { tu: 'proposes', il: 'propose', ils: 'proposent' }))} ${toneTag('idea', same ? `l’échange des ${PLURAL[a.role]}` : 'un échange')}.${ahead}`;
            }
            return a && b ? `${capital(says(idea.by, voice, { tu: 'échanges', il: 'échange', ils: 'échangent' }))} ${toneTag('idea', a.role === b.role ? `les ${PLURAL[a.role]}` : `${NOUN[a.role]} contre ${NOUN[b.role]}`)}.${ahead}` : '';
        }
        case 'recapture':
            if (idea.detail === 'uncrowns') return a && b ? `${capital(nameOf(a, voice, false))} ${toneTag(tone, 'prend')} aussitôt ${nameOf(b, voice)}.` : '';
            return a && b ? `${capital(nameOf(a, voice, false))} reprend ${nameOf(b, voice)}.` : '';
        case 'threat': {
            if (!first) return '';
            // « Que veut-il ? Prendre ton fou f4… »: asked of his threats, told of one's own.
            const asks = say(false, !mine);
            const verb = capital(asks ? wants(idea.by, voice) : says(idea.by, voice, { tu: 'menaces', il: 'menace', ils: 'menacent' }));
            if (first.includes('#')) return [`${verb} ${toneTag(tone, asks ? 'Mater' : 'mat')} (${move(first)}).`, themeSentence(idea, voice, false)].filter(Boolean).join(' ');
            if (first.includes('=') && !first.includes('x')) return `${verb} ${asks ? 'Faire' : 'de faire'} ${toneTag(tone, 'une dame')} (${move(first)}).`;
            // Taking what is there to take: no need for the name of a theme.
            const plain = !idea.branch && (!idea.theme || idea.theme === 'hangingPiece');
            if (plain && a && a.side !== idea.by) {
                const loose = idea.theme && a.role !== 'q' ? (asks ? ', que rien ne défend' : `, qui n’est pas défendu${FEMININE.has(a.role) ? 'e' : ''}`) : '';
                return `${verb} ${asks ? 'Prendre' : 'de prendre'} ${nameOf(a, voice)}${loose} (${move(first)}).`;
            }
            return [`${verb} ${move(first)}.`, themeSentence(idea, voice, false), idea.branch ? sequel(idea, voice).trim() : ''].filter(Boolean).join(' ');
        }
        case 'parries':
            return first ? `${capital(says(idea.by, voice, { tu: 'pares', il: 'pare', ils: 'parent' }))} ${mine ? 'sa' : neutral ? 'la' : 'ta'} menace (${move(first)}).` : '';
        case 'unpins':
            if (!a || !b || !c || !d) return '';
            // The king or the queen gone from behind: there is only one of them.
            if (a.role === c.role && a.role !== 'r') return `${capital(nameOf(a, voice, false))} s’écarte et ${toneTag('idea', 'lève le clouage')} : ${nameOf(b, voice)} peut de nouveau bouger.`;
            return `${capital(nameOf(a, voice))} ${toneTag('idea', 'lève le clouage')} : ${nameOf(b, voice)} n’est plus cloué${FEMININE.has(b.role) ? 'e' : ''} sur ${nameOf(c, voice)}.`;
        case 'pins':
            return a && b && c ? `${capital(nameOf(a, voice))} ${toneTag(tone, 'cloue')} ${nameOf(b, voice)} sur ${nameOf(c, voice)}${idea.detail === 'absolute' ? ` : ${FEMININE.has(b.role) ? 'elle' : 'il'} ne peut plus bouger` : ''}.` : '';
        case 'structure': {
            const files = [...new Set(idea.actors.map((p) => p.square[0]!))];
            const what = idea.detail === 'doubledIsolated' ? 'doublés et isolés' : 'doublés';
            const owner = idea.actors[0] && isMine(idea.actors[0].side, voice) ? 'tes' : neutral ? 'les' : 'ses';
            const exchange = exchangeBefore(idea);
            return `${capital(`${exchange.length ? `après ${exchange.map(move).join(' ')}, ` : ''}${owner}`)} pions ${list(files)} sont ${toneTag(tone, what)} : une faiblesse pour toute la partie.`;
        }
        case 'passedPawn':
            return a ? (idea.detail === 'new' ? `${capital(nameOf(a, voice))} devient un ${toneTag('idea', 'pion passé')} : plus aucun pion ne peut l’arrêter.` : `${capital(nameOf(a, voice, false))} ${toneTag('idea', 'passé')} avance vers la promotion.`) : '';
        case 'promotes':
            return `Le pion ${toneTag('idea', `devient ${a && a.role !== 'q' ? `${FEMININE.has(a.role) ? 'une' : 'un'} ${NOUN[a.role]}` : 'une dame'}`)}${say(' !', '.')}`;
        case 'castles':
            return `Le roi ${toneTag('idea', 'se met à l’abri')} et la tour entre en jeu.`;
        case 'develops': {
            const centre = idea.detail ? idea.detail.split(',').filter(Boolean) : [];
            return a ? `${capital(nameOf(a, voice))} ${toneTag('idea', 'entre en jeu')}${centre.length ? ` et contrôle ${list(centre)}, ${centre.length > 1 ? 'des cases' : 'une case'} du centre` : ''}.` : '';
        }
        case 'center':
            return a ? `${capital(nameOf(a, voice))} ${toneTag('idea', 'occupe le centre')}.` : '';
        case 'kingActivity':
            return mine || neutral ? `En finale, le roi est une pièce forte : ${a ? nameOf(a, voice, false) : 'le roi'} ${toneTag('idea', 'passe à l’attaque')}.` : `Son roi ${toneTag('idea', 's’active')}.`;
        case 'check':
            return a ? `${capital(nameOf(a, voice, false))} donne ${toneTag(tone, 'échec')}.` : '';
        // A mistake has its own (MistakeWords.ts).
        default:
            return '';
    }
}
