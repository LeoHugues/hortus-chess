import { distance, type Role } from '../board/Position.ts';
import type { Square, Uci } from '../types.ts';
import type { Demonstration } from './Demonstration.ts';
import type { Fact, LineOutcome } from './LineReading.ts';
import { mistakeShapes, reasonSentences, remedyClause, remedySentence } from './MistakeWords.ts';
import { ROUTINE } from './Pedagogy.ts';
import type { Actor, Idea } from './Reasoning.ts';
import type { InsightShape, InsightTone } from './Shapes.ts';
import type { Theme } from './Tagger.ts';
import type { Toll } from './Toll.ts';
import { capital, FEMININE, frenchMove, gainText, isMine, list, lossText, move, nameOf, NOUN, PLURAL, says, toneTag, type Voice, winText } from './Voice.ts';

/**
 * Michel's words for an idea (Reasoning.ts), and what he draws for it. He speaks to the player (« ton
 * fou », « tu menaces »), of the opponent in the third person (« son cavalier », « il reprend »); on a
 * board that is nobody's, of « les Blancs » and « les Noirs ». Short sentences, the reason first, the
 * moves written the French way (Fxf6).
 */
export { frenchMove, gainText, nameOf, type Voice } from './Voice.ts';

/** The names Lichess gives its themes in French. */
export const THEME_NAMES: Record<Theme, string> = {
    mate: 'Mat', mateIn1: 'Mat en 1', mateIn2: 'Mat en 2', mateIn3: 'Mat en 3', mateIn4: 'Mat en 4', mateIn5: 'Mat en 5 ou plus',
    smotheredMate: 'Mat étouffé', backRankMate: 'Mat du couloir', anastasiaMate: 'Mat d’Anastasia', hookMate: 'Mat du crochet', arabianMate: 'Mat arabe',
    bodenMate: 'Mat de Boden', doubleBishopMate: 'Mat des deux fous', dovetailMate: 'Mat de la queue d’aronde',
    attraction: 'Attraction', deflection: 'Déviation', overloading: 'Surcharge', advancedPawn: 'Pion avancé', doubleCheck: 'Échec double', quietMove: 'Coup tranquille',
    defensiveMove: 'Coup défensif', sacrifice: 'Sacrifice', xRayAttack: 'Attaque aux rayons X', fork: 'Fourchette', hangingPiece: 'Pièce en prise', trappedPiece: 'Pièce piégée',
    discoveredAttack: 'Attaque à la découverte', exposedKing: 'Roi exposé', skewer: 'Enfilade', collinearMove: 'Coup sur la ligne', interference: 'Interférence',
    intermezzo: 'Coup intermédiaire', pin: 'Clouage', attackingF2F7: 'Attaque sur f2 ou f7', clearance: 'Dégagement', enPassant: 'Prise en passant', castling: 'Roque',
    promotion: 'Promotion', underPromotion: 'Sous-promotion', capturingDefender: 'Élimination du défenseur', pawnEndgame: 'Finale de pions', queenEndgame: 'Finale de dames',
    rookEndgame: 'Finale de tours', bishopEndgame: 'Finale de fous', knightEndgame: 'Finale de cavaliers', queenRookEndgame: 'Finale dame et tour',
    kingsideAttack: 'Attaque à l’aile roi', queensideAttack: 'Attaque à l’aile dame',
};

/** What a theme is, for a beginner who meets it (said when the pieces do not tell it already). */
const THEME_HINTS: Partial<Record<Theme, string>> = {
    deflection: 'une pièce est détournée de la case qu’elle gardait',
    attraction: 'une pièce est attirée sur une case où elle sera attaquée',
    discoveredAttack: 'une pièce s’écarte et démasque l’attaque d’une autre',
    doubleCheck: 'deux pièces donnent échec à la fois : seul le roi peut bouger',
    skewer: 'la pièce attaquée s’enfuit et découvre celle qui est derrière',
    trappedPiece: 'une pièce n’a plus aucune case pour s’échapper',
    intermezzo: 'un coup glissé avant de reprendre, qui change tout',
    xRayAttack: 'une pièce agit à travers une autre',
    interference: 'une pièce coupe la ligne entre un défenseur et ce qu’il protège',
    clearance: 'une pièce libère la case ou la ligne pour une autre',
    sacrifice: 'on donne du matériel pour gagner davantage',
    exposedKing: 'le roi n’a plus ses pions pour l’abriter',
};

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
    if (outcome.mate) return `La suite mène au ${toneTag('threat', 'mat')}.`;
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

/**
 * What Michel says of a move of the line he plays out, once he has named it: what it does, and what the line leads to. That is
 * told on the first move, after the reason, unless the move has just told the same gain; and recalled on the last, before the rest.
 * @param step the move's index in the line
 * @param does what the move does: its ideas, read in the line, or sentences written already (a review without the engine's lines)
 */
export function lineSentences(shown: Demonstration, step: number, does: readonly (Idea | string)[], voice: Voice): string[] {
    const { outcome, better, moves } = shown;
    const first = step === 0;
    const last = step === moves.length - 1 && step > 1;
    const reason = first && better ? betterReason(better, voice) : '';
    // Where nothing is won in the end, the last capture is one side of a trade: not a gain to announce.
    const even = !!outcome && outcome.nature !== 'tactic' && (first || last);
    const kept = does.filter((it) => typeof it === 'string' || (!(reason && saysAgain(it, better!)) && !(even && it.kind === 'wins')));
    const told = kept.map((it) => (typeof it === 'string' ? it : sentence(it, voice))).filter(Boolean);
    if (!outcome || !(first || last)) return told;
    if (last) return outcome.nature === 'unclear' ? told : [outcomeText(outcome, voice), ...told];
    // Mate on the board, or the same gain in the sentence before: nothing to add.
    if (outcome.mate ? does.some((it) => typeof it !== 'string' && it.kind === 'mate') : kept.some((it) => typeof it !== 'string' && tellsGain(it, outcome))) return told;
    const gist = outcome.nature === 'unclear' && (reason || told.length) ? ['Retiens surtout l’idée de ce coup.'] : [];
    return [...told, outcomeText(outcome, voice), ...gist];
}

const tellsGain = (idea: Idea, outcome: LineOutcome) => idea.by === outcome.side && ['wins', 'tactic'].includes(idea.kind) && sameToll(idea.toll, outcome.toll);

/** Whether an idea says again the reason the better move was given with, or a principle next to it. */
function saysAgain(idea: Idea, better: Idea): boolean {
    const remedy = remedyFor(better);
    switch (idea.kind) {
        case 'wins': return remedy?.does === 'takes' || remedy?.does === 'removes' || remedy?.does === 'retakes';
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
        case 'tactic': return `avec ${toneTag('threat', THEME_NAMES[idea.theme!].toLowerCase())} à la clé`;
        case 'develops': return `qui sort ${nameOf(a!, voice, false)}`;
        case 'castles': return `et ${nameOf({ ...a!, role: 'k' }, voice, false)} est à l’abri`;
        case 'center': return 'qui occupe le centre';
        case 'recapture': return 'qui reprend';
        case 'trade': return idea.detail === 'offer' ? 'qui propose un échange' : a && b ? `qui échange ${a.role === b.role ? `les ${PLURAL[a.role]}` : `${nameOf(a, voice, false)} contre ${nameOf(b, voice, false)}`}` : 'qui échange';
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

const remedyFor = (better: Idea) => (better.kind === 'answer' ? better.remedy : better.mistake?.remedy);

/**
 * A tactic told with its pieces: « Élimination du défenseur : son cavalier f6 protège son fou g4. »
 * `done`: the tactic has been played (the defender is gone: « protégeait »).
 */
function themeSentence(idea: Idea, voice: Voice, done: boolean): string {
    const theme = idea.theme!;
    const name = toneTag('threat', THEME_NAMES[theme]);
    const [a, b, c] = idea.actors;
    const e = (actor: Actor) => (FEMININE.has(actor.role) ? 'e' : '');
    if (theme === 'capturingDefender' && a && b) return `${name} : ${nameOf(a, voice)} ${done ? 'protégeait' : 'protège'} ${nameOf(b, voice)}.`;
    // The piece that forks or pins is named without its square: it is not there yet.
    if (theme === 'fork' && a && b && c) return `${name} : ${nameOf(a, voice, false)} attaque ${nameOf(b, voice)} et ${nameOf(c, voice)}.`;
    if (theme === 'pin' && a && b && c) return `${name} : ${nameOf(a, voice, false)} cloue ${nameOf(b, voice)} sur ${nameOf(c, voice)}.`;
    if (theme === 'skewer' && a && b && c) return `${name} : ${nameOf(a, voice, false)} traverse ${nameOf(b, voice)} jusqu’à ${nameOf(c, voice)}.`;
    if (theme === 'promotion' && a) return `${name} en vue : ${nameOf(a, voice)} file vers la dame.`;
    if (theme === 'hangingPiece' && a) return `${name} : ${nameOf(a, voice)} ${done ? 'n’était' : 'n’est'} pas défendu${e(a)}.`;
    const hint = THEME_HINTS[theme];
    return hint && voice.level !== 'confirme' ? `${name} : ${hint}.` : `${name} !`;
}

/** « s’il reprend », « si tu reprends », « si les Noirs reprennent ». */
function ifTakesBack(side: Actor['side'], voice: Voice): string {
    const verb = says(side, voice, { tu: 'reprends', il: 'reprend', ils: 'reprennent' });
    return verb.startsWith('il ') ? `s’${verb}` : `si ${verb}`;
}

/** What the end of a line wins: the piece the defender guarded, or the material. */
function winsWhat(idea: Idea, voice: Voice): string {
    const guarded = idea.theme === 'capturingDefender' ? idea.actors[1] : undefined;
    if (guarded) return `gagne ${nameOf(guarded, voice, false)}`;
    return idea.gain && idea.gain >= 1 ? `gagne ${winText(idea.toll, idea.gain)}` : 'fait mal';
}

/**
 * The moves of a line that tell the tactic: « S’il reprend (gxf6), Fxg4 gagne son fou. », « Après gxf6,
 * Fxg4 gagne son fou. », « La suite : Fxf6 Fxe2 Fxg7. »
 * @param from the first move to show (the move commented is on the board already)
 */
function narration(idea: Idea, voice: Voice, from: number): string {
    const sans = idea.line?.sans ?? [];
    if (idea.branch && sans.length >= 3) {
        if (idea.branch === 'fell') return ` Après ${move(sans[1]!)}, ${move(sans[2]!)} ${winsWhat(idea, voice)}.`;
        const taker = idea.by === 'w' ? 'b' : 'w';
        return ` ${capital(ifTakesBack(taker, voice))} (${move(sans[1]!)}), ${move(sans[2]!)} ${winsWhat(idea, voice)}.`;
    }
    const shown = sans.slice(from, from + 3);
    if (!shown.length) return '';
    const gain = idea.gain && idea.gain >= 1 ? ` : ${says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${winText(idea.toll, idea.gain)}` : '';
    return ` La suite : ${shown.map(move).join(' ')}${gain}.`;
}

/** What a capture wins, the piece having just been named: « une pièce », « la dame contre un cavalier ». */
function wonJustNamed(idea: Idea): string {
    const { toll } = idea;
    const minor = !toll?.lost.length && (toll?.won[0] === 'n' || toll?.won[0] === 'b');
    return minor ? 'une pièce' : winText(toll, idea.gain ?? 1);
}

/** « Ton fou f4 », « sa dame »: a piece the move threatens or leaves, in a clause. */
const aimed = (piece: Actor, voice: Voice) => nameOf(piece, voice);

/** Michel's sentence for an idea. */
export function sentence(idea: Idea, voice: Voice): string {
    const [a, b, c, d] = idea.actors;
    const mine = isMine(idea.by, voice);
    const neutral = voice.viewer === null;
    const first = idea.line?.sans[0];
    switch (idea.kind) {
        case 'mate':
            return idea.theme ? `${toneTag('threat', `${THEME_NAMES[idea.theme]}`)} !` : `${toneTag('threat', 'Échec et mat')} !`;
        case 'mistake':
            return reasonSentences(idea.mistake!, voice, !!idea.light).join(' ');
        case 'better': {
            const better = remedySentence(idea.mistake!, voice, !!idea.light, asideOf(idea, voice));
            const { simpler } = idea;
            return simpler && voice.level !== 'confirme' ? `${better} Plus simple, et presque aussi bon : ${move(simpler.line.sans[0]!)}, ${simpleClause(simpler.simple, voice)}.` : better;
        }
        case 'answer': {
            const told = idea.detail?.includes('told');
            if (!first) return '';
            if (mine && idea.detail?.includes('found')) return told ? `${toneTag('best', 'Bien vu')}, tu l’as joué !` : `${toneTag('best', 'Bien vu')} : tu as trouvé la bonne réponse, ${move(first)}.`;
            const why = betterReason(idea, voice);
            return told ? '' : `${mine ? 'Ta' : neutral ? 'La' : 'Sa'} meilleure réponse : ${move(first)}${why ? `, ${why}` : ''}.`;
        }
        case 'tactic': {
            const told = idea.branch ? narration(idea, voice, 1) : idea.gain && idea.gain >= 2 && idea.theme !== 'promotion' ? ` ${capital(says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' }))} ${winText(idea.toll, idea.gain)}.` : '';
            return `${themeSentence(idea, voice, true)}${told}`;
        }
        case 'wins':
            if (!a || !b) return '';
            if (idea.detail === 'exchange') return `${capital(nameOf(a, voice, false))} ${toneTag('threat', 'prend')} ${nameOf(b, voice)} : ${says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${toneTag('idea', 'la qualité')}, une tour pour un ${NOUN[a.role]}.`;
            return `${capital(nameOf(a, voice, false))} ${toneTag('threat', 'prend')} ${nameOf(b, voice)} : ${says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${wonJustNamed(idea)}.`;
        case 'trade': {
            const ahead = idea.ahead && voice.level !== 'confirme' ? ` Avec ${gainText(idea.ahead)} d’avance, ${toneTag('idea', 'chaque échange')} ${mine ? 'te rapproche' : neutral ? 'rapproche' : 'le rapproche'} de la victoire.` : '';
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
            if (idea.theme) return `${verb} ${toneTag('threat', frenchMove(first))}. ${themeSentence(idea, voice, false)}${idea.branch ? narration(idea, voice, 1) : ''}`;
            return a && a.side !== idea.by ? `${verb} de prendre ${aimed(a, voice)} (${move(first)}).` : `${verb} ${toneTag('threat', frenchMove(first))}.`;
        }
        case 'parries':
            return first ? `${capital(says(idea.by, voice, { tu: 'pares', il: 'pare', ils: 'parent' }))} ${mine ? 'sa' : neutral ? 'la' : 'ta'} menace (${move(first)}).` : '';
        case 'unpins':
            if (!a || !b || !c || !d) return '';
            if (a.role === 'k' && c.role === 'k') return `${capital(nameOf(a, voice, false))} s’écarte et ${toneTag('idea', 'lève le clouage')} : ${nameOf(b, voice)} peut de nouveau bouger.`;
            return `${capital(nameOf(a, voice))} ${toneTag('idea', 'lève le clouage')} : ${nameOf(b, voice)} n’est plus cloué${FEMININE.has(b.role) ? 'e' : ''} sur ${nameOf(c, voice)}.`;
        case 'pins':
            return a && b && c ? `${capital(nameOf(a, voice))} ${toneTag('threat', 'cloue')} ${nameOf(b, voice)} sur ${nameOf(c, voice)}${idea.detail === 'absolute' ? ' : il ne peut plus bouger' : ''}.` : '';
        case 'structure': {
            const files = [...new Set(idea.actors.map((p) => p.square[0]!))];
            const what = idea.detail === 'doubledIsolated' ? 'doublés et isolés' : 'doublés';
            const owner = idea.actors[0] && isMine(idea.actors[0].side, voice) ? 'tes' : neutral ? 'les' : 'ses';
            return `${capital(owner)} pions ${list(files)} sont ${toneTag('idea', what)} : une faiblesse pour toute la partie.`;
        }
        case 'passedPawn':
            return a ? (idea.detail === 'new' ? `${capital(nameOf(a, voice))} devient un ${toneTag('idea', 'pion passé')} : plus aucun pion ne peut l’arrêter.` : `${capital(nameOf(a, voice, false))} ${toneTag('idea', 'passé')} avance vers la promotion.`) : '';
        case 'promotes':
            return `Le pion ${toneTag('idea', 'devient une dame')} !`;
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
            return a ? `${capital(nameOf(a, voice, false))} donne ${toneTag('threat', 'échec')}.` : '';
    }
}

/** What Michel draws for an idea. */
export function shapesOf(idea: Idea, played: Uci | null, voice: Voice): InsightShape[] {
    const shapes: InsightShape[] = [];
    const arrow = (uci: Uci, tone: InsightTone, dashed = true): InsightShape => ({ kind: 'arrow', from: uci.slice(0, 2), to: uci.slice(2, 4), tone, ...(dashed ? { dashed } : {}) });
    const square = (s: Square, tone: InsightTone): InsightShape => ({ kind: 'square', square: s, tone });
    const moves = idea.line?.moves ?? [];
    const [a, b, c] = idea.actors;
    switch (idea.kind) {
        case 'mistake':
            return mistakeShapes(idea.mistake!, voice);
        case 'tactic':
            // The move of the game is on the board already; the rest of the idea is drawn.
            if (idea.branch && moves[2]) shapes.push(arrow(moves[2], 'threat'));
            else if (moves[0] && moves[0] !== played) shapes.push(arrow(moves[0], 'reply'));
            for (const actor of idea.actors.slice(0, 2)) shapes.push(square(actor.square, 'threat'));
            break;
        case 'threat':
            if (moves[0]) shapes.push(arrow(moves[0], 'threat'));
            if (idea.branch && moves[2]) shapes.push(arrow(moves[2], 'threat'));
            if (a) shapes.push(square(a.square, 'threat'));
            if (b) shapes.push(square(b.square, 'threat'));
            break;
        case 'parries':
            if (moves[0]) shapes.push(arrow(moves[0], 'threat'));
            break;
        case 'unpins':
            if (c && idea.actors[3]) shapes.push({ kind: 'arrow', from: idea.actors[3].square, to: c.square, tone: 'idea', dashed: true });
            if (b) shapes.push(square(b.square, 'idea'));
            break;
        case 'pins':
            if (a && c) shapes.push({ kind: 'arrow', from: a.square, to: c.square, tone: 'threat' });
            if (b) shapes.push(square(b.square, 'threat'));
            break;
        case 'wins':
        case 'recapture':
            if (b) shapes.push(square(b.square, 'threat'));
            break;
        case 'structure':
            for (const pawn of idea.actors.slice(0, 3)) shapes.push(square(pawn.square, 'idea'));
            break;
        case 'passedPawn':
            if (a) shapes.push(square(a.square, 'idea'));
            break;
        case 'develops': {
            const centre = idea.detail ? idea.detail.split(',').filter(Boolean) : [];
            if (a) for (const s of centre.slice(0, 2)) shapes.push({ kind: 'arrow', from: a.square, to: s, tone: 'idea' });
            break;
        }
        case 'center':
            if (a) shapes.push(square(a.square, 'idea'));
            break;
        case 'check':
        case 'mate':
            if (a) shapes.push(square(a.square, 'threat'));
            break;
        case 'kingActivity':
            if (a && b && distance(a.square, b.square) > 0) shapes.push(square(b.square, 'idea'));
            break;
        default:
            break;
    }
    return shapes;
}
