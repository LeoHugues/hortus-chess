import { distance } from '../board/Position.ts';
import type { Color, Square, Uci } from '../types.ts';
import type { Level } from './Pedagogy.ts';
import type { Fact, LineOutcome } from './LineReading.ts';
import type { Actor, Idea, IdeaKind } from './Reasoning.ts';
import type { InsightShape, InsightTone } from './Shapes.ts';
import type { Theme } from './Tagger.ts';

/**
 * Michel's words for an idea (Reasoning.ts), and what he draws for it. He speaks to the player (« ton
 * fou », « tu menaces »), of the opponent in the third person (« son cavalier », « il reprend »); on a
 * board that is nobody's, of « les Blancs » and « les Noirs ». Short sentences, the reason first, the
 * moves written the French way (Fxf6).
 */
const NOUN: Record<Actor['role'], string> = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
const PLURAL: Record<Actor['role'], string> = { p: 'pions', n: 'cavaliers', b: 'fous', r: 'tours', q: 'dames', k: 'rois' };
const FEMININE = new Set<Actor['role']>(['r', 'q']);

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

const FRENCH: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
/** A move written with French letters (Fxe5, Cf3), as on the score sheet. */
export function frenchMove(san: string): string {
    return san.replace(/[KQRBN]/g, (letter) => FRENCH[letter] ?? letter);
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const toneTag = (kind: InsightTone, text: string) => `<b class="tone-${kind}">${text}</b>`;
const move = (san: string) => `<strong>${frenchMove(san)}</strong>`;
const list = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`);

export interface Voice {
    /** The player who reads, or null on a board that is nobody's. */
    viewer: Color | null;
    level: Level;
}

const sideColor = (side: Actor['side']): Color => (side === 'w' ? 'white' : 'black');

/** « ton fou e2 », « sa dame », « le pion f7 ». */
export function nameOf(piece: Actor, voice: Voice, withSquare = true): string {
    const feminine = FEMININE.has(piece.role);
    const mine = voice.viewer !== null && sideColor(piece.side) === voice.viewer;
    const det = voice.viewer === null ? (feminine ? 'la' : 'le') : mine ? (feminine ? 'ta' : 'ton') : feminine ? 'sa' : 'son';
    const where = withSquare && piece.role !== 'q' && piece.role !== 'k' ? ` ${piece.square}` : '';
    return `${det} ${NOUN[piece.role]}${where}`;
}

/** The subject for a side, and its verb: « tu menaces », « il menace », « les Blancs menacent ». */
function says(side: Actor['side'], voice: Voice, verbs: { tu: string; il: string; ils: string }): string {
    if (voice.viewer === null) return `${side === 'w' ? 'les Blancs' : 'les Noirs'} ${verbs.ils}`;
    return sideColor(side) === voice.viewer ? `tu ${verbs.tu}` : `il ${verbs.il}`;
}

const isMine = (side: Actor['side'], voice: Voice) => voice.viewer !== null && sideColor(side) === voice.viewer;

/** « un pion », « une pièce »: what a gain of material amounts to. */
export function gainText(gain: number): string {
    if (gain >= 9) return 'énormément de matériel';
    if (gain >= 6) return 'plus d’une tour';
    if (gain === 5) return 'une tour';
    if (gain === 4) return 'une pièce et un pion';
    if (gain >= 3) return 'une pièce';
    if (gain >= 2) return 'deux pions';
    return 'un pion';
}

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
 * What a line leads to, at its end: « Au bout de la suite, tu gagnes une pièce. », « Pas de matériel
 * gagné, mais un avantage de position : la paire de fous et plus d'espace. »
 */
export function outcomeText(outcome: LineOutcome, voice: Voice): string {
    if (outcome.mate) return `La suite mène au ${toneTag('threat', 'mat')}.`;
    if (outcome.nature === 'tactic') return `Au bout de la suite, ${says(outcome.side, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${outcome.exchange ? `${toneTag('idea', 'la qualité')}, une tour contre une pièce` : gainText(outcome.gain)}.`;
    if (outcome.nature === 'strategy') return `Pas de matériel gagné, mais un ${toneTag('idea', 'avantage de position')} : ${list(outcome.facts.map((f) => factText(f, outcome.side, voice)))}.`;
    return 'Pas de matériel gagné : un avantage que le moteur voit loin, difficile à résumer en une phrase. Retiens surtout l’idée du premier coup.';
}

/** What a simple move does, in a clause: « qui sort une pièce ». */
const SIMPLE: Partial<Record<IdeaKind, string>> = {
    develops: 'qui sort une pièce', castles: 'qui met le roi à l’abri', center: 'qui prend le centre', recapture: 'qui reprend',
    trade: 'qui échange', unpins: 'qui lève le clouage', parries: 'qui pare la menace', passedPawn: 'qui crée un pion passé', kingActivity: 'qui active le roi',
};

function simpleClause(idea: Idea): string {
    if (idea.kind === 'wins') return `qui gagne ${gainText(idea.gain ?? 1)}`;
    if (idea.kind === 'tactic' && idea.theme) return `avec ${THEME_NAMES[idea.theme].toLowerCase()} à la clé`;
    return SIMPLE[idea.kind] ?? 'plus naturel';
}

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
    return idea.gain && idea.gain >= 1 ? `gagne ${gainText(idea.gain)}` : 'fait mal';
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
    const gain = idea.gain && idea.gain >= 1 ? ` : ${says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${gainText(idea.gain)}` : '';
    return ` La suite : ${shown.map(move).join(' ')}${gain}.`;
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
        case 'tactic': {
            // The punishment of a mistake starts with the answer; a tactic played, with the move itself.
            const head = idea.answer && first ? `${mine ? 'Tu pouvais répondre' : neutral ? 'La réponse :' : 'Il pouvait répondre'} ${move(first)} ! ` : '';
            const told = idea.answer || idea.branch ? narration(idea, voice, 1) : idea.gain && idea.gain >= 2 && idea.theme !== 'promotion' ? ` ${capital(says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' }))} ${gainText(idea.gain)}.` : '';
            return `${head}${themeSentence(idea, voice, !idea.answer)}${told}`;
        }
        case 'ignoresThreat': {
            const head = mine ? `Il n’a pas vu ta menace : ${first ? move(first) : ''} !` : neutral ? `La menace ${first ? move(first) : ''} n’a pas été vue !` : `Tu n’as pas vu sa menace : ${first ? move(first) : ''} !`;
            const why = idea.theme ? ` ${themeSentence(idea, voice, false)}${narration(idea, voice, 1)}` : a ? ` ${capital(aimed(a, voice))} était visé${FEMININE.has(a.role) ? 'e' : ''}.` : '';
            return `${head}${why}`;
        }
        case 'missed': {
            const head = mine ? `Tu pouvais jouer ${first ? move(first) : 'mieux'} !` : neutral ? `Il y avait ${first ? move(first) : 'mieux'} !` : `Il pouvait jouer ${first ? move(first) : 'mieux'}.`;
            if (idea.theme) return `${head} ${themeSentence(idea, voice, false)}`;
            if (idea.outcome) return `${head}${a ? ` Il attaquait ${list(idea.actors.map((p) => nameOf(p, voice)))}.` : ''} ${outcomeText(idea.outcome, voice)}`;
            return a ? `${head} Il attaquait ${list(idea.actors.map((p) => nameOf(p, voice)))}, juste après l’erreur adverse.` : `${head} L’adversaire venait de se tromper.`;
        }
        case 'punish': {
            if (!first) return '';
            const head = mine ? `Tu pouvais en profiter : ${move(first)}` : neutral ? `La réponse : ${move(first)}` : `Il peut en profiter : ${move(first)}`;
            if (idea.gain && idea.gain >= 1) return `${head}, qui gagne ${gainText(idea.gain)}.`;
            if (idea.outcome) return `${head}${a ? `, qui attaque ${list(idea.actors.map((p) => nameOf(p, voice)))}` : ''}. ${outcomeText(idea.outcome, voice)}`;
            return a ? `${head}, qui attaque ${list(idea.actors.map((p) => nameOf(p, voice)))}.` : `${head}.`;
        }
        case 'finesse': {
            if (!first) return '';
            if (idea.detail === 'better' && idea.outcome) return `Il fallait ${move(first)}. ${outcomeText(idea.outcome, voice)}`;
            if (idea.outcome?.nature === 'tactic') return `Le moteur préférait ${move(first)}. ${outcomeText(idea.outcome, voice)}`;
            const facts = idea.outcome?.facts.length ? ` Au bout de la suite : ${list(idea.outcome.facts.map((f) => factText(f, idea.outcome!.side, voice)))}.` : '';
            if (!mine) return `Une petite imprécision : le moteur préférait ${move(first)}.${facts}`;
            return voice.level === 'debutant'
                ? `Une finesse de moteur : il préférait ${move(first)}.${facts} Rien de grave à ton niveau.`
                : `Le moteur préférait ${move(first)} : une ${toneTag('idea', 'nuance de position')}.${facts}`;
        }
        case 'simpler':
            return first && idea.simple ? `Plus simple, et presque aussi bon : ${move(first)}, ${simpleClause(idea.simple)}.` : '';
        case 'hangs':
            return a ? `${capital(nameOf(a, voice))} reste en prise${first ? ` : ${move(first)} ${FEMININE.has(a.role) ? 'la' : 'le'} prend` : ''}.` : '';
        case 'wins':
            if (!a || !b) return '';
            if (idea.detail === 'exchange') return `${capital(nameOf(a, voice, false))} ${toneTag('threat', 'prend')} ${nameOf(b, voice)} : ${says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${toneTag('idea', 'la qualité')}, une tour pour un ${NOUN[a.role]}.`;
            return `${capital(nameOf(a, voice, false))} ${toneTag('threat', 'prend')} ${nameOf(b, voice)} : ${says(idea.by, voice, { tu: 'gagnes', il: 'gagne', ils: 'gagnent' })} ${gainText(idea.gain ?? 1)}.`;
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
export function shapesOf(idea: Idea, played: Uci | null): InsightShape[] {
    const shapes: InsightShape[] = [];
    const arrow = (uci: Uci, tone: InsightTone, dashed = true): InsightShape => ({ kind: 'arrow', from: uci.slice(0, 2), to: uci.slice(2, 4), tone, ...(dashed ? { dashed } : {}) });
    const square = (s: Square, tone: InsightTone): InsightShape => ({ kind: 'square', square: s, tone });
    const moves = idea.line?.moves ?? [];
    const [a, b, c] = idea.actors;
    switch (idea.kind) {
        case 'ignoresThreat':
        case 'hangs':
            if (moves[0]) shapes.push(arrow(moves[0], 'reply'));
            if (idea.branch && moves[2]) shapes.push(arrow(moves[2], 'threat'));
            for (const actor of idea.actors.slice(0, 2)) shapes.push(square(actor.square, 'threat'));
            break;
        case 'tactic':
        case 'missed':
            // The move of the game is on the board already; the rest of the idea is drawn.
            if (idea.kind === 'missed' && moves[0]) shapes.push(arrow(moves[0], 'best', false));
            if (idea.branch && moves[2]) shapes.push(arrow(moves[2], 'threat'));
            else if (idea.kind === 'tactic' && moves[0] && moves[0] !== played) shapes.push(arrow(moves[0], 'reply'));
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
