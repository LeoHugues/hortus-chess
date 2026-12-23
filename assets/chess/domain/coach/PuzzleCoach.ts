import { Chess } from 'chess.js';
import { phaseStarts } from '../GameReport.ts';
import type { Line } from '../Michel.ts';
import { VALUE, type Role } from '../board/Position.ts';
import type { Color, Uci } from '../types.ts';
import { commentLineMove, type PlayedMove } from './GameCoach.ts';
import { TacticalLine } from './Line.ts';
import type { Level } from './Pedagogy.ts';
import type { InsightShape } from './Shapes.ts';
import { cook, type Theme } from './Tagger.ts';
import { frenchMove, gainText, THEME_NAMES } from './Words.ts';

/**
 * Michel reads a puzzle: its idea (the theme Lichess gives it, else the one the tagger finds), what it wins,
 * and a word on each move of its line, with his drawings. The player walks through the solution with him
 * once the puzzle is over (« Comprendre »), and the idea is his first hint while they look for the move.
 *
 * Nothing here needs the engine: the solution is known, the tactics are read from the moves themselves
 * (Reasoning.ts, through commentLineMove, the rest of the line standing for the engine's answer).
 */
export interface PuzzleStep extends Line {
    shapes: InsightShape[];
}

export interface PuzzleReading {
    /** The idea of the puzzle, if one can be named. */
    theme: Theme | null;
    /** Michel's word on each position of the line: 0 before the opponent's move, the last one the idea. */
    steps: PuzzleStep[];
    /** The idea as a hint, before the piece and the arrow; null when it cannot be told without the move. */
    hint: Line | null;
}

/** The themes that make the idea of a puzzle, the most telling first. */
const IDEAS: readonly Theme[] = [
    'smotheredMate', 'backRankMate', 'anastasiaMate', 'arabianMate', 'hookMate', 'bodenMate', 'doubleBishopMate', 'dovetailMate',
    'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5',
    'capturingDefender', 'fork', 'skewer', 'discoveredAttack', 'doubleCheck', 'pin', 'deflection', 'attraction', 'trappedPiece',
    'xRayAttack', 'intermezzo', 'interference', 'clearance', 'overloading', 'promotion', 'underPromotion', 'sacrifice', 'hangingPiece',
    'quietMove', 'defensiveMove', 'exposedKing', 'attackingF2F7', 'advancedPawn',
];

/** What the idea is, said once the puzzle is over. */
export const MEANING: Partial<Record<Theme, string>> = {
    smotheredMate: 'le roi, entouré de ses propres pièces, ne peut plus fuir le cavalier',
    backRankMate: 'le roi est enfermé derrière ses propres pions, sur la dernière rangée',
    anastasiaMate: 'un cavalier et une tour enferment le roi au bord de l’échiquier',
    arabianMate: 'la tour et le cavalier se protègent l’un l’autre pour mater dans le coin',
    hookMate: 'la tour, protégée par le cavalier, lui-même protégé par un pion, mate le roi',
    bodenMate: 'deux fous croisent leurs diagonales devant le roi',
    doubleBishopMate: 'les deux fous, côte à côte, ferment toutes les cases du roi',
    dovetailMate: 'la dame colle le roi, ses propres pièces lui bouchent la fuite',
    mateIn1: 'un seul coup, et c’est fini',
    mateIn2: 'deux coups forcés jusqu’au mat',
    mateIn3: 'trois coups forcés jusqu’au mat',
    mateIn4: 'quatre coups forcés jusqu’au mat',
    mateIn5: 'une longue suite forcée jusqu’au mat',
    capturingDefender: 'on prend la pièce qui en protégeait une autre',
    fork: 'une seule pièce attaque deux cibles à la fois',
    skewer: 'la pièce attaquée s’enfuit et découvre celle qui est derrière',
    discoveredAttack: 'une pièce s’écarte et démasque l’attaque d’une autre',
    doubleCheck: 'deux pièces donnent échec à la fois : seul le roi peut bouger',
    pin: 'une pièce ne peut plus bouger sans découvrir plus précieux derrière elle',
    deflection: 'un défenseur est détourné de la case qu’il gardait',
    attraction: 'une pièce est attirée sur une case où elle sera prise ou matée',
    trappedPiece: 'une pièce n’a plus aucune case pour s’échapper',
    xRayAttack: 'une pièce agit à travers une autre',
    intermezzo: 'un coup glissé avant de reprendre, qui change tout',
    interference: 'une pièce coupe la ligne entre un défenseur et ce qu’il protège',
    clearance: 'une pièce libère la case ou la ligne pour une autre',
    overloading: 'un défenseur a deux tâches à la fois, et ne peut tenir les deux',
    promotion: 'un pion va à dame',
    underPromotion: 'un pion devient autre chose qu’une dame, et c’est plus fort',
    sacrifice: 'on donne du matériel pour gagner davantage',
    hangingPiece: 'une pièce n’était pas défendue',
    quietMove: 'ni échec ni prise, mais un coup qui ne laisse aucune défense',
    defensiveMove: 'il fallait d’abord parer la menace',
    exposedKing: 'le roi n’a plus ses pions pour l’abriter',
    attackingF2F7: 'la case f2 ou f7, gardée par le seul roi, est le point faible',
    advancedPawn: 'un pion avancé change tout',
};

/** The idea as a hint: where to look, never the move. */
const HINT: Partial<Record<Theme, string>> = {
    smotheredMate: 'le roi est cerné par ses propres pièces… un cavalier pourrait l’étouffer',
    backRankMate: 'regarde la dernière rangée : son roi y est enfermé derrière ses pions',
    anastasiaMate: 'son roi est au bord : un cavalier et une tour peuvent l’y enfermer',
    arabianMate: 'son roi est dans le coin : ta tour et ton cavalier peuvent s’y entendre',
    hookMate: 'ta tour, ton cavalier et un pion peuvent se protéger pour mater',
    bodenMate: 'tes deux fous peuvent croiser leurs diagonales devant son roi',
    doubleBishopMate: 'tes deux fous peuvent fermer toutes les cases de son roi',
    dovetailMate: 'ta dame peut coller son roi, que ses pièces empêchent de fuir',
    mateIn1: 'il y a un mat en un coup',
    mateIn2: 'il y a un mat en deux coups, et le premier force la réponse',
    mateIn3: 'il y a un mat en trois coups. Cherche les échecs',
    mateIn4: 'il y a un mat au bout d’une suite forcée. Cherche les échecs',
    mateIn5: 'il y a un mat au bout d’une longue suite. Cherche les coups qui forcent',
    capturingDefender: 'une pièce adverse en protège une autre : et si tu la supprimais ?',
    fork: 'cherche une fourchette, une pièce qui attaque deux cibles à la fois',
    skewer: 'pense à l’enfilade, une pièce attaquée qui découvre celle qui est derrière',
    discoveredAttack: 'une de tes pièces peut s’écarter et démasquer l’attaque d’une autre',
    doubleCheck: 'deux de tes pièces peuvent donner échec en même temps',
    pin: 'pense au clouage, une pièce qui ne peut pas bouger sans exposer plus précieux',
    deflection: 'un défenseur adverse garde une case importante. Détourne-le',
    attraction: 'attire une pièce adverse sur une case où elle sera perdue',
    trappedPiece: 'une pièce adverse n’a presque plus de cases. Enferme-la',
    xRayAttack: 'une de tes pièces agit à travers une autre',
    intermezzo: 'avant de faire le coup évident, cherche un coup plus fort',
    interference: 'coupe la ligne entre un défenseur et ce qu’il protège',
    clearance: 'une de tes pièces gêne une autre. Libère-lui la place',
    overloading: 'un défenseur adverse a trop de travail. Profites-en',
    promotion: 'un pion n’est pas loin de devenir dame',
    underPromotion: 'un pion va à promotion… mais pas forcément en dame',
    sacrifice: 'n’aie pas peur de donner du matériel',
    hangingPiece: 'une pièce adverse n’est pas défendue. Trouve-la',
    quietMove: 'le coup gagnant n’est ni un échec ni une prise',
    defensiveMove: 'd’abord, regarde ce que menace ton adversaire',
    exposedKing: 'son roi est mal abrité. Va le chercher',
    attackingF2F7: 'regarde la case f2 ou f7, défendue par le seul roi',
    advancedPawn: 'ton pion avancé est la clé',
};

const move = (san: string) => `<strong>${frenchMove(san)}</strong>`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const list = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} et ${items.at(-1)}`);

const ONE: Record<Role, string> = { q: 'la dame', r: 'une tour', b: 'un fou', n: 'un cavalier', p: 'un pion', k: 'le roi' };
const MANY: Record<Role, string> = { q: 'les dames', r: 'tours', b: 'fous', n: 'cavaliers', p: 'pions', k: 'rois' };
const NUMBER = ['', '', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit'];
const ORDER: readonly Role[] = ['q', 'r', 'b', 'n', 'p'];

/** « la dame et un cavalier », « deux pions »: pieces taken, the most valuable first. */
function piecesText(roles: Role[]): string {
    return list(ORDER.flatMap((role) => {
        const count = roles.filter((r) => r === role).length;
        if (!count) return [];
        return [count === 1 ? ONE[role] : role === 'q' ? MANY.q : `${NUMBER[count] ?? count} ${MANY[role]}`];
    }));
}
const sideOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/** The material of a side, in pawns. */
function material(chess: Chess, color: 'w' | 'b'): number {
    let total = 0;
    for (const row of chess.board()) {
        for (const cell of row) if (cell?.color === color) total += VALUE[cell.type as Role];
    }
    return total;
}

/**
 * What a line wins, told with its pieces: what the player takes, against what they give (the same pieces
 * on both sides cancel out), « la dame et un cavalier contre une tour »; the value, when the pieces do not
 * tell it (a promotion).
 */
function wonText(moves: readonly PlayedMove[], me: 'w' | 'b', gain: number): string {
    const taken: Role[] = [];
    const given: Role[] = [];
    for (const m of moves) {
        const played = new Chess(m.before).move({ from: m.lan.slice(0, 2), to: m.lan.slice(2, 4), promotion: m.lan[4] });
        if (played.promotion) return gainText(gain);
        if (played.captured) (played.color === me ? taken : given).push(played.captured as Role);
    }
    for (const role of [...taken]) {
        const at = given.indexOf(role);
        if (at >= 0) {
            given.splice(at, 1);
            taken.splice(taken.indexOf(role), 1);
        }
    }
    if (!taken.length) return gainText(gain);
    return given.length ? `${piecesText(taken)} contre ${piecesText(given)}` : piecesText(taken);
}

/** The idea: the most telling of Lichess's themes, else of the tagger's. */
export function mainIdea(fen: string, moves: readonly Uci[], themes: readonly string[] = []): Theme | null {
    const given = IDEAS.find((theme) => themes.includes(theme));
    if (given) return given;
    const line = TacticalLine.play(fen, moves);
    if (!line) return null;
    const found = cook(line);
    return IDEAS.find((theme) => found.includes(theme)) ?? null;
}

/**
 * The same for a move missed in a game. There, a « quiet move » is no idea: nearly every good move of a game is one,
 * the word only tells something of a puzzle, where the quiet move wins.
 */
export function gameIdea(fen: string, moves: readonly Uci[]): Theme | null {
    const theme = mainIdea(fen, moves);
    return theme === 'quietMove' ? null : theme;
}

/**
 * @param fen the position before the opponent's move
 * @param moves the opponent's move, then the solution
 * @param themes Lichess's themes of the puzzle
 */
export function readPuzzle(fen: string, moves: readonly Uci[], themes: readonly string[], level: Level): PuzzleReading {
    const chess = new Chess(fen);
    const played: PlayedMove[] = [];
    const sans: string[] = [];
    const fens = [fen];
    for (const lan of moves) {
        const before = chess.fen();
        try {
            sans.push(chess.move({ from: lan.slice(0, 2), to: lan.slice(2, 4), promotion: lan[4] }).san);
        } catch {
            break;
        }
        played.push({ before, lan });
        fens.push(chess.fen());
    }
    const player: Color = sideOf(fen) === 'white' ? 'black' : 'white';
    const theme = mainIdea(fen, played.map((m) => m.lan), themes);
    const phases = phaseStarts(fens);
    const options = { viewer: player, level };
    const comments = played.map((_, i) => commentLineMove(played, i, phases, options));

    const steps: PuzzleStep[] = [{ text: 'La position avant le coup de ton adversaire. Avance pour voir ce qu’il a joué.', mood: 'neutral', shapes: [] }];
    played.forEach((m, i) => {
        const said = comments[i]!.phrases.join(' ');
        const san = sans[i]!;
        const position = new Chess(m.before);
        let lead: string;
        let line: Pick<Line, 'mood' | 'tone'> = { mood: 'neutral' };
        if (i === 0) {
            lead = `Tout part de là : ton adversaire joue ${move(san)}.`;
            line = { mood: 'think' };
        } else if (i % 2 === 1) {
            lead = i === 1 ? `Le coup clé : ${move(san)} !` : `Puis ${move(san)}.`;
            line = { mood: 'happy', tone: 'good' };
        } else if (position.inCheck()) {
            lead = `Il doit parer l’échec : ${move(san)}.`;
        } else if (position.moves().length === 1) {
            lead = `Il n’a qu’un coup : ${move(san)}.`;
        } else {
            lead = `Il répond ${move(san)}.`;
        }
        steps.push({ text: said ? `${lead} ${said}` : lead, ...line, shapes: comments[i]!.shapes });
    });

    // The last position: the idea of the whole puzzle, in place of the last move's own word.
    const end = new Chess(fens.at(-1)!);
    const faced = new Chess(fens[1] ?? fen);
    const me = player === 'white' ? 'w' : 'b';
    const them = me === 'w' ? 'b' : 'w';
    const gain = material(end, me) - material(end, them) - (material(faced, me) - material(faced, them));
    const key = sans[1] ? move(sans[1]) : null;
    const name = theme ? `<b class="tone-threat">${THEME_NAMES[theme]}</b>` : null;
    const meaning = theme ? MEANING[theme] : undefined;
    const idea = name ? `${name}${meaning ? ` : ${meaning}` : ''}. ` : '';
    const result = !key
        ? ''
        : end.isCheckmate()
            ? `Tout part de ${key}, et c’est mat.`
            : gain >= 1
                ? `Tout part de ${key}, et tu gagnes ${wonText(played.slice(1), me, gain)}.`
                : `Tout part de ${key} : ta position devient gagnante.`;
    if (played.length > 1) steps[steps.length - 1] = { text: `${idea}${result}`.trim(), mood: 'cheer', tone: 'good', shapes: steps.at(-1)!.shapes };

    return { theme, steps, hint: hintOf(theme) };
}

/** An idea as a hint: where to look, never the move. */
export function hintOf(theme: string | null | undefined): Line | null {
    const text = theme ? HINT[theme as Theme] : undefined;
    return text ? { text: `${capital(text)}${/[?!.]$/.test(text) ? '' : '.'}`, mood: 'think', tone: 'sun' } : null;
}
