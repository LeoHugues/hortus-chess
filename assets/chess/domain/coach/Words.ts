import { other, Position, type Role } from '../board/Position.ts';
import type { Demonstration } from './Demonstration.ts';
import type { Fact, LineOutcome } from './LineReading.ts';
import { reasonSentences, remedyClause, remedySentence } from './MistakeWords.ts';
import { ROUTINE } from './Pedagogy.ts';
import type { Actor, Idea } from './Reasoning.ts';
import { actor, play } from './Scene.ts';
import type { Toll } from './Toll.ts';
import { capital, FEMININE, frenchMove, gainText, isMine, list, lossText, move, nameOf, NOUN, PLURAL, says, THEME_NAMES, toneFor, toneTag, type Voice, winText } from './Voice.ts';

/**
 * Michel's words for an idea (Reasoning.ts); what he draws for it is in Staging.ts. He speaks to the player
 * (« ton fou », « tu menaces »), of the opponent in the third person (« son cavalier », « il reprend »); on a
 * board that is nobody's, of « les Blancs » and « les Noirs ». Short sentences, the reason first, the
 * moves written the French way (Fxf6); the words that matter in the colour of the drawing (Shapes.ts).
 */
export { frenchMove, gainText, nameOf, THEME_NAMES, type Voice } from './Voice.ts';

/** « tes pièces », « ses pièces », « les pièces noires »: what a side owns. */
function owned(owner: Actor['side'], voice: Voice, noun: 'pièces' | 'pions' | 'roi'): string {
    if (voice.viewer === null) {
        const colour = noun === 'pièces' ? (owner === 'w' ? 'blanches' : 'noires') : noun === 'roi' ? (owner === 'w' ? 'blanc' : 'noir') : owner === 'w' ? 'blancs' : 'noirs';
        return `${noun === 'roi' ? 'le' : 'les'} ${noun} ${colour}`;
    }
    const mine = isMine(owner, voice);
    return `${noun === 'roi' ? (mine ? 'ton' : 'son') : mine ? 'tes' : 'ses'} ${noun}`;
}

/** A fact of an edge of position, for the side that has it. */
function factText(fact: Fact, side: Actor['side'], voice: Voice): string {
    const opponent = side === 'w' ? 'b' : 'w';
    switch (fact.kind) {
        case 'bishopPair':
            return 'la paire de fous';
        case 'pawns':
            return `${owned(opponent, voice, 'pions')} ${fact.detail === 'doubled' ? 'doublés' : 'isolés'} (colonne${fact.files.length > 1 ? 's' : ''} ${list(fact.files)})`;
        case 'passed':
            return `un pion passé en ${fact.square}`;
        case 'shelter':
            return `${owned(opponent, voice, 'roi')} privé de ses pions protecteurs`;
        case 'concept':
            switch (fact.concept) {
                case 'mobility': return `${owned(side, voice, 'pièces')} plus actives`;
                case 'space': return 'plus d’espace';
                case 'king': return `${owned(opponent, voice, 'roi')} plus exposé`;
                case 'threats': return `des menaces sur ${owned(opponent, voice, 'pièces')}`;
                case 'passed': return 'des pions passés plus dangereux';
                case 'pieces': return `${owned(side, voice, 'pièces')} mieux placées`;
                default: return `${owned(side, voice, 'pions')} plus solides`;
            }
    }
}

/**
 * What a line leads to, at its end: « À la fin, tu gagnes un cavalier. », « Pas de matériel gagné, mais un
 * avantage de position : la paire de fous et plus d'espace. »
 */
export function outcomeText(outcome: LineOutcome, voice: Voice): string {
    if (outcome.mate) return `La suite mène au ${toneTag(toneFor(outcome.side, voice), 'mat')}.`;
    if (outcome.nature === 'tactic') {
        const quality = outcome.exchange ? ` : ${toneTag('idea', 'la qualité')}` : '';
        // Told to the one it happens to: « tu perds ta dame », rather than « il gagne la dame ».
        const loser = outcome.side === 'w' ? 'b' : 'w';
        if (isMine(loser, voice)) return `À la fin, tu perds ${lossText(outcome.toll && { lost: outcome.toll.won, won: outcome.toll.lost }, outcome.gain, loser, voice)}${quality}.`;
        return `À la fin, ${says(outcome.side, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${winText(outcome.toll, outcome.gain)}${quality}.`;
    }
    if (outcome.nature === 'strategy') return `Pas de matériel gagné, mais un ${toneTag('idea', 'avantage de position')} : ${list(outcome.facts.map((f) => factText(f, outcome.side, voice)))}.`;
    return 'Rien de gagné tout de suite : l’avantage ne se voit que bien plus loin.';
}

/** What is said of a move of a line: of its ideas, those worth telling; what the line leads to, before them or after. */
export interface LineWords<T> {
    before: string[];
    kept: T[];
    after: string[];
}

/**
 * What Michel says of a move of the line he plays out, once he has named it: what it does, and what the line leads to. That is
 * told on the first move, after the reason, or in the words of the tactic that starts there; and recalled on the last, before the
 * rest, instead of the capture that makes it.
 * @param step the move's index in the line
 * @param does what the move does: its ideas, read in the line, or what an older review says of it
 */
export function lineWords<T extends object>(shown: Demonstration, step: number, does: readonly (T | Idea)[], voice: Voice): LineWords<T | Idea> {
    const { outcome, better, moves } = shown;
    const first = step === 0;
    const last = step === moves.length - 1 && step > 1;
    const reason = first && better ? betterReason(better, voice) : '';
    // Where nothing is won in the end, the last capture is one side of a trade: not a gain to announce.
    const even = !!outcome && outcome.nature !== 'tactic' && (first || last);
    const wins = first && outcome?.nature === 'tactic' && !outcome.mate ? { toll: outcome.toll, gain: outcome.gain } : null;
    const kept = does.filter((it) => !isIdea(it) || (!(reason && saysAgain(it, better!)) && !(even && it.kind === 'wins') && !!sentence(it, voice)))
        .map((it) => (wins && isIdea(it) && it.kind === 'tactic' && it.by === outcome!.side ? { ...it, ...wins } : it));
    if (!outcome || !(first || last)) return { before: [], kept, after: [] };
    if (last) return { before: outcome.nature === 'unclear' ? [] : [outcomeText(outcome, voice)], kept: kept.filter((it) => !isIdea(it) || !tellsGain(it, outcome)), after: [] };
    // Mate on the board, or the same gain in the sentence before: nothing to add.
    if (outcome.mate ? does.some((it) => isIdea(it) && it.kind === 'mate') : kept.some((it) => isIdea(it) && tellsGain(it, outcome))) return { before: [], kept, after: [] };
    const gist = outcome.nature === 'unclear' && (reason || kept.length) ? ['Retiens surtout l’idée de ce coup.'] : [];
    return { before: [], kept, after: [outcomeText(outcome, voice), ...gist] };
}

const isIdea = (it: object): it is Idea => 'kind' in it && 'salience' in it;

const tellsGain = (idea: Idea, outcome: LineOutcome) => idea.by === outcome.side && ['wins', 'tactic'].includes(idea.kind) && sameToll(idea.toll, outcome.toll);

/** Whether an idea says again the reason the better move was given with, or a principle next to it. */
function saysAgain(idea: Idea, better: Idea): boolean {
    const remedy = remedyFor(better);
    switch (idea.kind) {
        case 'wins': return !!remedy && ['takes', 'retakes', 'retakesWith', 'removes'].includes(remedy.does);
        case 'trade': return remedy?.does === 'queens' || better.simple?.kind === 'trade';
        case 'pins': return remedy?.blow?.motif === 'pin';
        case 'mate': return remedy?.does === 'mate';
        default: return ROUTINE.has(idea.kind) || idea.kind === better.simple?.kind;
    }
}

/** Whether a gain just told is the one a line ends with: the same pieces, for no more than was said. */
function sameToll(told: Toll | null | undefined, outcome: Toll | null): boolean {
    if (!told?.won.length || !outcome) return false;
    // A bishop or a knight: « une pièce ».
    const list = (roles: readonly Role[]) => roles.map((r) => (r === 'b' ? 'n' : r)).sort().join('');
    return list(told.won) === list(outcome.won) && (!outcome.lost.length || list(told.lost) === list(outcome.lost));
}

/** « À retenir : avant de prendre, compte qui peut reprendre. » */
export const lessonText = (lesson: string): string => `<em>À retenir :</em> ${lesson.charAt(0).toLowerCase()}${lesson.slice(1)}`;

/** What a move does, in a clause: « qui sort ton cavalier ». */
function simpleClause(idea: Idea, voice: Voice): string {
    const [a, b] = idea.actors;
    switch (idea.kind) {
        case 'wins': return `qui gagne ${b ? nameOf(b, voice) : gainText(idea.gain ?? 1)}`;
        case 'tactic': return idea.theme ? `avec ${toneTag(toneFor(idea.by, voice), THEME_NAMES[idea.theme].toLowerCase())} à la clé` : `qui gagne ${winText(idea.toll, idea.gain ?? 1)}`;
        case 'develops': return `qui sort ${nameOf(a!, voice, false)}`;
        case 'castles': return `et ${nameOf({ ...a!, role: 'k' }, voice, false)} est à l’abri`;
        case 'center': return 'qui occupe le centre';
        case 'recapture': return 'qui reprend';
        case 'trade': return idea.detail === 'offer' ? 'qui propose un échange' : idea.detail === 'even' && b ? `qui prend ${nameOf(b, voice)} en échange` : a && b ? `qui échange ${a.role === b.role ? `les ${PLURAL[a.role]}` : `${nameOf(a, voice, false)} contre ${nameOf(b, voice, false)}`}` : 'qui échange';
        case 'unpins': return 'qui lève le clouage';
        case 'parries': return `qui pare ${voice.viewer === null ? 'la' : isMine(idea.by, voice) ? 'sa' : 'ta'} menace${idea.line?.sans[0] ? ` (${move(idea.line.sans[0])})` : ''}`;
        case 'passedPawn': return idea.detail === 'push' ? `qui pousse ${nameOf(a!, voice, false)} passé` : 'qui crée un pion passé';
        case 'kingActivity': return `qui active ${nameOf(a!, voice, false)}`;
        default: return '';
    }
}

const asideOf = (better: Idea, voice: Voice) => (better.simple ? simpleClause(better.simple, voice) : '');

/** The reason the bubble gives for the better move, or for the answer, in a clause: « qui défend ton cavalier d5 ». */
export function betterReason(better: Idea, voice: Voice): string {
    const remedy = remedyFor(better);
    return (remedy ? remedyClause(remedy, voice, better.mistake?.cause) : '') || asideOf(better, voice);
}

export const remedyFor = (better: Idea) => (better.kind === 'answer' ? better.remedy : better.mistake?.remedy);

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
    const e = (actor: Actor) => (FEMININE.has(actor.role) ? 'e' : '');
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
    return `${name} !`;
}

/** The moves before a tactic is in place: « après Rd8, Fxd7+ », « s’il reprend (gxf6), Cxf6+ »; nothing when it is there at once. */
function later(idea: Idea, voice: Voice): string {
    const sans = idea.line?.sans ?? [];
    if ((idea.at ?? 1) < 3 || sans.length < 3) return '';
    const answer = idea.branch === 'if' ? `${ifTakesBack(idea.by === 'w' ? 'b' : 'w', voice)} (${move(sans[1]!)})` : `après ${move(sans[1]!)}`;
    return `${answer}, ${move(sans[2]!)}`;
}

/** « s’il reprend », « si tu reprends », « si les Noirs reprennent ». */
function ifTakesBack(side: Actor['side'], voice: Voice): string {
    const verb = says(side, voice, { tu: 'reprends', il: 'reprend', ils: 'reprennent' });
    return verb.startsWith('il ') ? `s’${verb}` : `si ${verb}`;
}

/** What the third move of a line wins: the piece the defender guarded, the one it takes when the tactic has no name, or the material. */
function winsWhat(idea: Idea, voice: Voice): string {
    if (idea.theme === 'capturingDefender' && idea.actors[1]) return `gagne ${nameOf(idea.actors[1], voice, false)}`;
    const taken = takenThird(idea);
    // A bishop or a knight: all the same.
    const minor = (role: Role) => (role === 'b' ? 'n' : role);
    const kept = !!taken && !!idea.toll?.won.some((role) => minor(role) === minor(taken.role));
    if (kept && !idea.theme) return `gagne ${nameOf(taken, voice)}`;
    if (!idea.gain || idea.gain < 1) return 'fait mal';
    const gain = winText(idea.toll, idea.gain);
    // That piece is traded, on the way to what is won in the end.
    return taken && !kept ? `prend ${nameOf(taken, voice)} : au bout du compte, ${says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${gain}` : `gagne ${gain}`;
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
        const answer = idea.branch === 'fell' ? `Après ${move(sans[1]!)}` : `${capital(ifTakesBack(idea.by === 'w' ? 'b' : 'w', voice))} (${move(sans[1]!)})`;
        return ` ${answer}, ${move(sans[2]!)} ${winsWhat(idea, voice)}.`;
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

/** « Plus simple, et presque aussi bon : O-O, et ton roi est à l'abri. »: a second move, for who finds the first too fine. */
export function simplerSentence(idea: Idea, voice: Voice): string {
    const { simpler } = idea;
    return simpler && voice.level !== 'confirme' ? `Plus simple, et presque aussi bon : ${move(simpler.line.sans[0]!)}, ${simpleClause(simpler.simple, voice)}.` : '';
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

/** Michel's sentence for an idea. */
export function sentence(idea: Idea, voice: Voice): string {
    const [a, b, c, d] = idea.actors;
    const tone = toneFor(idea.by, voice);
    const mine = isMine(idea.by, voice);
    const neutral = voice.viewer === null;
    const first = idea.line?.sans[0];
    switch (idea.kind) {
        case 'mate':
            return idea.theme ? `${toneTag(tone, `${THEME_NAMES[idea.theme]}`)} !` : `${toneTag(tone, 'Échec et mat')} !`;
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
        case 'mistake':
            return reasonSentences(idea.mistake!, voice, !!idea.light).join(' ');
        case 'better':
            return remedySentence(idea.mistake!, voice, !!idea.light, asideOf(idea, voice));
        case 'answer': {
            const told = idea.detail?.includes('told');
            if (!first) return '';
            const why = betterReason(idea, voice);
            const named = `${move(first)}${why ? `, ${why}` : ''}.`;
            if (mine && idea.detail?.includes('found')) return told ? `${toneTag('best', 'Bien vu')}, tu l’as joué !` : `${toneTag('best', 'Bien vu')} : tu as trouvé la bonne réponse, ${named}`;
            return told ? '' : `${mine ? 'Ta' : neutral ? 'La' : 'Sa'} meilleure réponse : ${named}`;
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
            return `${capital(nameOf(a, voice, false))} ${toneTag(tone, 'prend')} ${nameOf(b, voice)}${idea.detail === 'loose' && b.role !== 'q' ? `, qui n’était pas défendu${FEMININE.has(b.role) ? 'e' : ''}` : ''} : ${says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${wonJustNamed(idea)}.`;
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
            return a && b ? `${capital(nameOf(a, voice, false))} reprend ${nameOf(b, voice)}.` : '';
        case 'threat': {
            if (!first) return '';
            const verb = capital(says(idea.by, voice, { tu: 'menaces', il: 'menace', ils: 'menacent' }));
            if (first.includes('#')) return [`${verb} ${toneTag(tone, 'mat')} (${move(first)}).`, themeSentence(idea, voice, false)].filter(Boolean).join(' ');
            // Taking what is there to take: no need for the name of a theme.
            const plain = !idea.branch && (!idea.theme || idea.theme === 'hangingPiece');
            if (plain && a && a.side !== idea.by) return `${verb} de prendre ${nameOf(a, voice)}${idea.theme && a.role !== 'q' ? `, qui n’est pas défendu${FEMININE.has(a.role) ? 'e' : ''}` : ''} (${move(first)}).`;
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
            return `Le pion ${toneTag('idea', `devient ${a && a.role !== 'q' ? `${FEMININE.has(a.role) ? 'une' : 'un'} ${NOUN[a.role]}` : 'une dame'}`)} !`;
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
    }
}
