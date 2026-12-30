import { Chess } from 'chess.js';
import { phaseStarts } from '../GameReport.ts';
import type { PuzzleStart } from '../LichessPuzzle.ts';
import type { Line } from '../Speech.ts';
import { play } from '../board/Legal.ts';
import { VALUE, type Role } from '../board/Position.ts';
import type { Color, Uci } from '../types.ts';
import { lookFor } from './Finding.ts';
import { commentLineMove, type PlayedMove } from './GameCoach.ts';
import { THEMES } from './Journey.ts';
import { type Find, findOf, findRule } from './Lessons.ts';
import { TacticalLine } from './Line.ts';
import { type Blow, readChance } from './Mistake.ts';
import type { Level } from './Pedagogy.ts';
import { clues, type Hint } from './Quiz.ts';
import { type Context, playAll, type PlyInput } from './Scene.ts';
import type { InsightShape } from './Shapes.ts';
import { cook, type Theme } from './Tagger.ts';
import { type CoachName, type Each, gainText, move, piecesText, speaker, speaking, toneTag, type Voice } from './Voice.ts';
import { lessonText, THEME_NAMES } from './Words.ts';

/**
 * The coach reads a puzzle: its idea (the theme Lichess gives it, else the one the tagger finds), what it wins,
 * and a word on each move of its line, with its drawing. The player walks through the solution once the
 * puzzle is over (« Comprendre »); while they look for the move, the hints are those of a chance missed in a game.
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
    /** The coach's word on each position of the line: 0 before the opponent's move, the last one the idea. */
    steps: PuzzleStep[];
    /** What to take from it to the next game, as the review has it for the same idea; empty when nothing can be read in it. */
    rule: string;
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

/** The ideas the review has no name for, or not one that says as much. */
type OwnIdea = 'smotheredMate' | 'backRankMate' | 'anastasiaMate' | 'arabianMate' | 'hookMate' | 'bodenMate' | 'doubleBishopMate' | 'dovetailMate'
    | 'deflection' | 'attraction' | 'xRayAttack' | 'intermezzo' | 'interference' | 'clearance' | 'overloading' | 'underPromotion' | 'sacrifice'
    | 'quietMove' | 'defensiveMove' | 'attackingF2F7' | 'advancedPawn';

/** Where to look for them, never the move. */
const WHERE: Each<Readonly<Record<OwnIdea, string>>> = {
    michel: {
        smotheredMate: 'Son roi est cerné par ses propres pièces… un cavalier pourrait l’étouffer.',
        backRankMate: 'Regarde la dernière rangée : son roi y est enfermé derrière ses pions.',
        anastasiaMate: 'Son roi est au bord : un cavalier et une tour peuvent l’y enfermer.',
        arabianMate: 'Son roi est dans le coin : ta tour et ton cavalier peuvent s’y entendre.',
        hookMate: 'Ta tour, ton cavalier et un pion peuvent se protéger pour mater.',
        bodenMate: 'Tes deux fous peuvent croiser leurs diagonales devant son roi.',
        doubleBishopMate: 'Tes deux fous peuvent fermer toutes les cases de son roi.',
        dovetailMate: 'Ta dame peut coller son roi, que ses pièces empêchent de fuir.',
        deflection: 'Un de ses défenseurs garde une case importante. Détourne-le.',
        attraction: 'Attire une de ses pièces sur une case où elle sera perdue.',
        xRayAttack: 'Une de tes pièces agit à travers une autre.',
        intermezzo: 'Avant de faire le coup évident, cherche un coup plus fort.',
        interference: 'Coupe la ligne entre un défenseur et ce qu’il protège.',
        clearance: 'Une de tes pièces gêne une autre. Libère-lui la place.',
        overloading: 'Un de ses défenseurs a trop de travail. Profites-en.',
        underPromotion: 'Un pion va à promotion… mais pas forcément en dame.',
        sacrifice: 'N’aie pas peur de donner du matériel.',
        quietMove: 'Le coup gagnant n’est ni un échec ni une prise.',
        defensiveMove: 'D’abord, regarde ce qu’il menace.',
        attackingF2F7: 'Regarde la case f2 ou f7, défendue par le seul roi.',
        advancedPawn: 'Ton pion avancé est la clé.',
    },
    vera: {
        smotheredMate: 'Son roi est cerné par ses propres pièces. Laquelle des tiennes saute par-dessus ?',
        backRankMate: 'Par où son roi peut-il quitter la dernière rangée ? Regarde ses pions.',
        anastasiaMate: 'Son roi est au bord. Ta tour et ton cavalier peuvent-ils l’y enfermer ?',
        arabianMate: 'Son roi est dans le coin. Ta tour et ton cavalier peuvent-ils s’entendre ?',
        hookMate: 'Qui peut protéger ta tour près de son roi ? Ton cavalier. Et lui ? Un pion.',
        bodenMate: 'Et si tes deux fous croisaient leurs diagonales devant son roi ?',
        doubleBishopMate: 'Tes deux fous peuvent-ils fermer toutes les cases de son roi ?',
        dovetailMate: 'Où peut fuir son roi ? Ses propres pièces le gênent : pense à ta dame.',
        deflection: 'Un de ses défenseurs garde une case importante. Comment l’en éloigner ?',
        attraction: 'Sur quelle case une de ses pièces serait-elle perdue ? Attire-la là.',
        xRayAttack: 'Laquelle de tes pièces agit à travers une autre ?',
        intermezzo: 'Le coup évident peut-il attendre ? Cherche plus fort d’abord.',
        interference: 'Quelle ligne relie son défenseur à ce qu’il protège ? Coupe-la.',
        clearance: 'Laquelle de tes pièces en gêne une autre ? Fais-lui quitter sa place.',
        overloading: 'Lequel de ses défenseurs a deux tâches à la fois ?',
        underPromotion: 'Ton pion arrive au bout. Faut-il vraiment une dame ?',
        sacrifice: 'Et si tu donnais du matériel ? Regarde ce qui s’ouvre.',
        quietMove: 'Ni échec ni prise. Quel coup ne lui laisse rien ?',
        defensiveMove: 'Avant tout : que veut-il ?',
        attackingF2F7: 'Qui défend la case f2 ou f7 ? Le roi, et lui seul.',
        advancedPawn: 'Jusqu’où peut aller ton pion avancé ?',
    },
};

/** The idea of a puzzle as Lichess has it, the most telling of its themes. */
const givenIdea = (themes: readonly string[]): Theme | undefined => IDEAS.find((theme) => themes.includes(theme));

/** A position of the puzzle as the review would have it, the rest of the solution standing for the engine's line; and what it reads there. */
function chanceAt(moves: readonly PlayedMove[], at: number): { context: Context; blow: Blow | null } {
    const input = ({ before, lan }: PlayedMove, evidence: PlyInput['evidence']): PlyInput => ({ fen: before, uci: lan, class: null, phase: 'middlegame', evidence });
    const [led, key, last] = [moves[at - 1], moves[at]!, moves.at(-1)!];
    const line = moves.slice(at).map(({ lan }) => lan);
    const mate = play(last.before, last.lan)?.san.endsWith('#') ? Math.ceil(line.length / 2) * (sideOf(key.before) === 'white' ? 1 : -1) : null;
    // Nobody has played there yet.
    const context: Context = { ply: input({ before: key.before, lan: '' }, { best: { moves: line, cp: null, mate } }), previous: led ? input(led, {}) : null };
    return { context, blow: readChance(context) };
}

/** The idea by the name of its lesson: Lichess's own word for it, else what the review would read in a chance like this one. */
function findIn(moves: readonly PlayedMove[], themes: readonly string[]): Find | null {
    const given = givenIdea(themes);
    if (given && THEMES[given]) return THEMES[given]!;
    const blow = moves.length > 1 ? chanceAt(moves, 1).blow : null;
    return blow && findOf(blow);
}

/**
 * Help with the move to find, a hint at a time: the same as at a stop of the review about a chance (Finding.ts), what there is
 * to find, its target, the piece that plays. The first move comes with the idea of the whole puzzle, which Lichess knows.
 * @param at how many moves have been played, the opponent's first one included
 */
export function puzzleHints({ fen, moves }: Pick<PuzzleStart, 'fen' | 'moves'>, at: number, themes: readonly string[], voice: Voice): Hint[] {
    const line = playAll(fen, moves);
    if (!line[at]) return [];
    const { context, blow } = chanceAt(line, at);
    const given = at === 1 ? givenIdea(themes) : undefined;
    const lesson = given && THEMES[given];
    const named = given && given in WHERE.michel ? WHERE[speaking(voice)][given as OwnIdea] : lesson && lesson !== (blow && findOf(blow)) ? lookFor(lesson, voice) : null;
    return clues(context, blow, named, voice);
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
    const given = givenIdea(themes);
    if (given) return given;
    const line = TacticalLine.play(fen, moves);
    if (!line) return null;
    const found = cook(line);
    return IDEAS.find((theme) => found.includes(theme)) ?? null;
}

/**
 * The same for a move missed in a game. There, a « quiet move » or a « defensive move » is no idea: nearly every good move
 * of a game is one, the words only tell something of a puzzle, where such a move wins.
 */
export function gameIdea(fen: string, moves: readonly Uci[]): Theme | null {
    const theme = mainIdea(fen, moves);
    return theme === 'quietMove' || theme === 'defensiveMove' ? null : theme;
}

/**
 * @param fen the position before the opponent's move
 * @param moves the opponent's move, then the solution
 * @param themes Lichess's themes of the puzzle
 * @param coach who speaks
 */
export function readPuzzle(fen: string, moves: readonly Uci[], themes: readonly string[], level: Level, coach?: CoachName): PuzzleReading {
    const say = speaker({ coach });
    const played = playAll(fen, moves);
    const sans = played.map(({ san }) => san);
    const fens = [fen, ...played.map(({ after }) => after)];
    const player: Color = sideOf(fen) === 'white' ? 'black' : 'white';
    const theme = mainIdea(fen, played.map((m) => m.lan), themes);
    const phases = phaseStarts(fens);
    const options = { viewer: player, level, coach };
    const comments = played.map((_, i) => commentLineMove(played, i, phases, options, [], true));

    const steps: PuzzleStep[] = [{ text: say('La position avant le coup de ton adversaire. Avance pour voir ce qu’il a joué.', 'La position avant son coup. Que va-t-il jouer ? Avance pour le voir.'), mood: 'neutral', shapes: [] }];
    played.forEach((m, i) => {
        // One message at a time: the first scene, its words and its drawing.
        const scene = comments[i]!.scenes[0];
        const said = scene?.phrases.join(' ') ?? '';
        const san = sans[i]!;
        const position = new Chess(m.before);
        let lead: string;
        let line: Pick<Line, 'mood' | 'tone'> = { mood: 'neutral' };
        if (i === 0) {
            lead = say(`Tout part de là : ton adversaire joue ${move(san)}.`, `D’où part tout ? De ce coup : ${move(san)}.`);
            line = { mood: 'think' };
        } else if (i % 2 === 1) {
            lead = i === 1 ? say(`Le coup clé : ${move(san)} !`, `Le coup clé ? ${move(san)}.`) : say(`Puis ${move(san)}.`, `Et ensuite ? ${move(san)}.`);
            line = { mood: 'happy', tone: 'good' };
        } else if (position.inCheck()) {
            lead = say(`Il doit parer l’échec : ${move(san)}.`, `Que peut-il contre l’échec ? ${move(san)}.`);
        } else if (position.moves().length === 1) {
            lead = say(`Il n’a qu’un coup : ${move(san)}.`, `Combien de coups lui reste-t-il ? Un seul : ${move(san)}.`);
        } else {
            lead = `Il répond ${move(san)}.`;
        }
        steps.push({ text: said ? `${lead} ${said}` : lead, ...line, shapes: scene?.shapes ?? [] });
    });

    // The last position: the idea of the whole puzzle, in place of the last move's own word and drawing; a mate is there to
    // be seen.
    const end = new Chess(fens.at(-1)!);
    const faced = new Chess(fens[1] ?? fen);
    const me = player === 'white' ? 'w' : 'b';
    const them = me === 'w' ? 'b' : 'w';
    const gain = material(end, me) - material(end, them) - (material(faced, me) - material(faced, them));
    const key = sans[1] ? move(sans[1]) : null;
    const name = theme ? toneTag('idea', THEME_NAMES[theme]) : null;
    const find = findIn(played, themes);
    const rule = find ? findRule(find, options) : '';
    // The rule says what to do of it: the idea has its name only.
    const meaning = theme && !rule ? MEANING[theme] : undefined;
    const idea = name ? `${say('', 'L’idée ? ')}${name}${meaning ? ` : ${meaning}` : ''}. ` : '';
    const result = !key
        ? ''
        : end.isCheckmate()
            ? `Tout part de ${key}, et c’est mat.`
            : gain >= 1
                ? `Tout part de ${key}, et tu gagnes ${wonText(played.slice(1), me, gain)}.`
                : `Tout part de ${key} : ta position devient gagnante.`;
    if (played.length > 1) steps[steps.length - 1] = { text: `${idea}${result} ${rule && lessonText(rule, options)}`.trim(), mood: 'cheer', tone: 'good', shapes: end.isCheckmate() ? steps.at(-1)!.shapes : [] };

    return { theme, steps, rule };
}
