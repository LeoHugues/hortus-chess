import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Beat, Demonstration } from '../../assets/chess/domain/coach/Demonstration.ts';
import type { ProbeLine } from '../../assets/chess/domain/coach/Evidence.ts';
import type { Context } from '../../assets/chess/domain/coach/Reasoning.ts';
import type { InsightArrow } from '../../assets/chess/domain/coach/Shapes.ts';
import { THEME_NAMES } from '../../assets/chess/domain/coach/Voice.ts';
import { faults } from './drawings.ts';
import { Board, COUNT, english, kept, legal, nameAt, other, PAIR, passed, PIECE, play, ROLES, SAN as MOVE, seen, through, TIMES, uncovers } from './facts.ts';
import { shown as stated } from './vera.ts';

/**
 * Michel's answers (« Pourquoi ? », « Que jouer ? ») judged as a player watching the board would, with chess.js alone, never
 * with the code that makes them: each board comes from the one before by a move that can be played, each sentence is about
 * what stands there, and what is won or lost is counted on the pieces.
 *
 * Only the wordings listed below are read; a sentence written another way is reported as unread, and has to be added here.
 */
export interface Verdict {
    /** What is wrong; nothing when all is right. */
    faults: string[];
    /** The claims checked. */
    read: number;
    /** The sentences in which nothing was recognised. */
    unread: string[];
}

/** An answer at one point: its moves, and the boards they go through. */
interface Stage {
    moves: readonly Move[];
    /** The board it starts on. */
    from: Board;
    /** The board it is about. */
    now: Board;
    /** The moves before it, that of the game first. */
    before: readonly Move[];
    reader: Color;
    count: Count;
    /** The threat of the move shown is worth a pawn or more, as the engine's lines have it. */
    menaces: boolean;
    /** The one who plays is mated whatever he does, as they have it too. */
    doomed: boolean;
    /** They make more of the line than what its pieces are worth: something is given up for an attack. */
    gives: boolean;
}

type Check = (found: string[], stage: Stage) => boolean;

export const PRICE: Readonly<Record<PieceSymbol, number>> = { p: 1, n: 3.25, b: 3.25, r: 5, q: 9.75, k: 0 };
/** A move, and not the square of a piece (« ton pion e3 »), nor the end of another move. */
export const SAN = `(?<![\\wà-ÿ]|(?:pion|cavalier|fou|tour|dame|roi|en|case) )${MOVE}(?![\\w])`;
/** « ton pion » or « Txg5+ »: the one who plays. */
const WHO = `(${PIECE}|${SAN})`;
/** An answer supposed, that has just been played: « Sur g6, … »; to a beginner, « Si tu joues g6, … ». */
const ON = '(?:[Ss]ur|[Ss]’il jou(?:e|ait)|[Ss]i tu jou(?:es|ais))';
/** The same within a sentence: nothing of it is on the board. */
const ASIDE = '(?:sur|s’il jou(?:e|ait)|si tu jou(?:es|ais))';
const NOUN = '(?:pion|cavalier|fou|tour|dame)';
const NOUNS = Object.fromEntries(Object.entries(ROLES).map(([word, role]) => [role, word])) as Readonly<Record<PieceSymbol, string>>;
/** « une pièce », « ta dame contre un cavalier et un pion », « plus d’une tour ». */
const LOT = '(?:(?:[a-zà-ÿ’]+ )?(?:pièces?|pions?|cavaliers?|fous?|tours?|dames?)|énormément de matériel)';
export const LOTS = `${LOT}(?:, ${LOT})*(?: et ${LOT})?`;
/** Its first move takes something, or takes back, on its way to the blow. */
const TAKING = `(?: pren(?:d|ait) ${PIECE}(?: en passant)? et| repren(?:d|ait) et)?`;

// —— Who plays, what is taken ——

const isPiece = (who: string) => new RegExp(`^${PIECE}$`).test(who);
export const roleOf = (name: string): PieceSymbol => ROLES[Object.keys(ROLES).find((word) => name.includes(word))!]!;
export const colorOf = (name: string, reader: Color): Color => (/^t/i.test(name) ? reader : other(reader));
export const squareIn = (name: string) => name.match(/\b[a-h][1-8]\b/)?.[0];

/** The moves a sentence may be about: by their name, or by the piece that plays them. */
const by = (who: string, { moves, reader }: Stage): Move[] => (isPiece(who)
    ? moves.filter((move) => move.piece === roleOf(who) && move.color === colorOf(who, reader) && (!squareIn(who) || [move.from, move.to].includes(squareIn(who) as Square)))
    : moves.filter((move) => move.san === english(who)));
/** The square of the piece a move takes. */
const takenAt = (move: Move): Square => (move.flags.includes('e') ? (`${move.to[0]}${move.from[1]}` as Square) : move.to);
/** Whether a move takes the piece so named. */
const takes = (move: Move, name: string, reader: Color): boolean => move.captured === roleOf(name) && colorOf(name, reader) !== move.color && (!squareIn(name) || squareIn(name) === takenAt(move));
const board = (fen: string, reader: Color) => new Board(fen, reader);
/** Whether the side to move can take on a square. */
const canTake = (fen: string, square: Square): boolean => legal(fen).some(({ to, captured }) => captured && to === square);
/** The move just before, in the answer or in the game. */
const prior = (move: Move, { before, moves }: Stage): Move | undefined => [...before, ...moves][before.length + moves.indexOf(move) - 1];
const takesBack = (move: Move, stage: Stage): boolean => !!move.captured && !!prior(move, stage)?.captured && prior(move, stage)!.to === move.to;
/** The rook has moved too. */
const landed = (move: Move): Square[] => (/[kq]/.test(move.flags) ? [move.to, `${move.flags.includes('q') ? 'd' : 'f'}${move.to[1]}` as Square] : [move.to]);

/** What a capture brings its side once all have taken back what they should on that square, in pawns. */
export function swap(move: Move): number {
    const gain = PRICE[move.captured ?? 'p'] - (move.captured ? 0 : 1) + (move.promotion ? PRICE[move.promotion] - 1 : 0);
    const back = legal(move.after).filter(({ to, captured }) => captured && to === move.to).sort((a, b) => PRICE[a.piece] - PRICE[b.piece])[0];
    return gain - (back ? Math.max(0, swap(back)) : 0);
}
/** What a piece risks where it stands, its own side having just played. */
export const atRisk = (fen: string, square: Square): number => Math.max(0, ...legal(fen).filter(({ to, captured }) => captured && to === square).map(swap));
/** What a side takes at best if it is its turn: to the one who has just played, what he threatens. */
const prize = (fen: string | null): number => (fen ? Math.max(0, ...legal(fen).map((move) => (move.san.includes('#') ? 100 : move.captured ? swap(move) : 0))) : 0);
const mateIn = (fen: string | null): boolean => !!fen && legal(fen).some(({ san }) => san.includes('#'));
/** The board with this side to play. */
export const turned = (fen: string, side: Color): string | null => (seen(fen).turn() === side ? fen : passed(fen));
/** The moves of a side, were it its turn. */
const ifPlayed = (fen: string, side: Color, sans: readonly string[]): Move[] | null => (turned(fen, side) ? play(turned(fen, side)!, sans) : null);
const kingOf = (fen: string, color: Color): Square => seen(fen).findPiece({ type: 'k', color })[0]!;
const steps = (a: Square, b: Square): number => Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(Number(a[1]) - Number(b[1])));

// —— What is won, counted ——

/** « ta dame contre un cavalier », in pawns: the least and the most it can stand for. */
export function worth(text: string): readonly [number, number] {
    if (/énormément/.test(text)) return [8.4, 99];
    if (/plus d’une tour/.test(text)) return [5.4, 9];
    const [given = '', got = ''] = text.split(' contre ');
    const price = (lot: string) => [...lot.matchAll(new RegExp(`([a-zà-ÿ’]+ )?(pièce|${NOUN})(s?)`, 'g'))].reduce((sum, [, many = '', noun, plural]) => {
        const count = { 'deux ': 2, 'trois ': 3, 'quatre ': 4 }[many] ?? (plural ? 2 : 1);
        return sum + count * (noun === 'pièce' ? PRICE.n : PRICE[ROLES[noun!]!]);
    }, 0);
    const value = price(given) - price(got);
    return [value - 0.8, value + 0.8];
}
const within = (value: number, [least, most]: readonly [number, number]): boolean => value >= least && value <= most;
export const balance = (fen: string, side: Color): number => seen(fen).board().flat().reduce((sum, piece) => sum + (piece ? (piece.color === side ? 1 : -1) * PRICE[piece.type] : 0), 0);

/** The pieces, from where they can be counted, and as the engine's lines go on. */
class Count {
    readonly since: string[];
    /** The engine's own, then those where one takes back all the same. */
    private readonly main: Move[][];
    private readonly lines: Move[][];
    /** What the pawns that promote in the answer bring each side: that is said by itself, not along with what is won. */
    private readonly crowns = { w: 0, b: 0 };

    constructor({ ply, previous, earlier, exchange }: Context, shown: Move, answer: Demonstration, good: boolean) {
        const { best, reply, recaptures = [], threat } = ply.evidence ?? {};
        const [last, first] = [previous, earlier].map((one) => (one ? follow(one.fen, [one.uci])[0] : undefined));
        // What has just been taken counts too, up to the first of the captures that answer one another on a square.
        const taken = last?.captured || last?.promotion ? [previous!.fen, ...(first?.captured && first.to === last.to ? [earlier!.fen] : []), ...(exchange ? [exchange] : [])] : [];
        for (const { move } of answer.beats.flatMap(({ boards }) => boards)) if (move?.promotion) this.crowns[move.color] += PRICE[move.promotion] - 1;
        this.since = [ply.fen, ...taken, ...(good || answer.about === 'answer' || shown.promotion ? [shown.after] : [])];
        const passing = passed(shown.after);
        this.main = [follow(ply.fen, best?.moves), follow(ply.fen, [ply.uci, ...(reply?.moves ?? [])]), ...(passing ? [follow(passing, threat?.moves)] : [])];
        this.lines = [...this.main, ...recaptures.map(({ of, line }) => follow(of === 'reply' ? shown.after : of === 'threat' ? passing ?? shown.after : ply.fen, line.moves))];
    }

    /** What a side has lost once this board is reached. */
    lost = (side: Color, fen: string, price: readonly [number, number]): boolean => this.since.some((since) => [0, this.crowns[side] - this.crowns[other(side)]].some((crowns) => within(balance(since, side) - balance(fen, side) + crowns, price)));
    /** The same somewhere along the lines kept with the review. */
    comes = (side: Color, price: readonly [number, number]): boolean => this.lines.some((line) => line.some(({ after }) => this.lost(side, after, price)));
    /** The move by which a side gets back at once, and for good, what it had lost on this board: the engine's next one there, whatever its line. */
    evens(side: Color, fen: string): Move | null {
        const rests = this.main.flatMap((line) => line.flatMap(({ after }, i) => (same(after, fen) && line[i + 1] ? [line.slice(i + 1)] : [])));
        const even = (end: Move) => this.since.every((since) => balance(since, side) - balance(end.after, side) < 0.3);
        return rests.length && rests.every((rest) => [rest[0]!, ...rest.slice(-2)].every(even)) ? rests[0]![0]! : null;
    }
    /** Whether a line goes through that board. */
    knows = (fen: string): boolean => this.lines.some((line) => line.some(({ after }) => same(after, fen)));
    /** The engine's moves on that board, one for each of its lines that go through it. */
    nexts = (fen: string): Move[] => this.main.flatMap((line) => line.filter(({ before }) => same(before, fen)));
    next = (fen: string): Move | undefined => this.nexts(fen)[0];
}

const moved = kept((asked): Move | null => {
    const [fen, uci] = asked.split('|') as [string, string];
    try {
        return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
        return null;
    }
});

/** The moves of a line, as far as it goes. */
export function follow(fen: string, moves: readonly string[] = []): Move[] {
    const line: Move[] = [];
    for (const uci of moves) {
        const move = moved(`${line.at(-1)?.after ?? fen}|${uci}`);
        if (!move) break;
        line.push(move);
    }
    return line;
}

/** « une pièce de perdue », « tu perds ta tour », « il gagne un pion »: who loses, and what. */
function loss(text: string, reader: Color): readonly [Color, readonly [number, number]] {
    const own = /perdue?s?$/.test(text) || /\btu perd/i.test(text) || /\bil gagn/i.test(text);
    return [own ? reader : other(reader), worth(text.replace(/^.*?(?:perd|gagn)(?:s|es|e|ais|ait)? (?=[a-zé])/, '').replace(/ de (?:perdue?|gagnée?)$/, ''))];
}
const TALLY = `(?:${LOTS} de (?:perdue?|gagnée?)|(?:[Tt]u|[Ii]l) (?:perds?|perdais|perdait|gagnes?|gagnais|gagnait) ${LOTS}(?: contre ${LOTS})?)`;

/** The board once all have taken back what they should on a square: as the engine has it, or else the cheapest piece first. */
function settled(fen: string, square: Square, count: Count | null): string {
    const told = count?.next(fen);
    const back = told ? (told.captured && told.to === square ? told : undefined)
        : legal(fen).filter((move) => move.captured && move.to === square && swap(move) > 0).sort((a, b) => PRICE[a.piece] - PRICE[b.piece])[0];
    return back ? settled(back.after, square, count) : fen;
}
/**
 * What a capture is said to win, once it has been answered as the engine has it, or the obvious way. What the board shows may
 * be told as it is when nothing takes it back; a piece is still won when the pawn that took it falls.
 */
function settles(text: string, { count, now, moves, reader }: Stage): boolean {
    const [side, [least, most]] = loss(text, reader);
    const last = moves.at(-1);
    const ends = last?.captured ? [settled(now.fen, last.to, count), settled(now.fen, last.to, null)] : [now.fen];
    return ends.some((end) => count.lost(side, end, [least, most]) || (count.lost(side, now.fen, [least, most]) && count.lost(side, end, [least > 2 ? least - 1 : least, 99])));
}

/** What Véra counts on a square. */
const MANY: Readonly<Record<string, number>> = { 'un seul': 1, deux: 2, trois: 3, quatre: 4 };
/** A piece attacked and guarded so many times; one that stands behind another counts too. */
function counted(now: Board, square: Square, attacked: number, guarded: number): boolean {
    const color = new Chess(now.fen).get(square)?.color;
    return !!color && now.attackers(square, other(color)).length >= Math.min(2, attacked) && now.attackers(square, color).length >= guarded;
}

// —— What the sentences claim ——

const CLAIMS: ReadonlyArray<readonly [string, Check]> = [
    // Taken.
    [`(?<!(?:${ON}|[Aa]près) ${SAN}, )${WHO} pren(?:d|ait) (${PIECE})(?! ${SAN})`, ([who, name], stage) => by(who!, stage).some((move) => takes(move, name!, stage.reader))],
    [`${WHO} l([ea]) pren(?:d|ait)`, ([who, gender], stage) => by(who!, stage).some(({ captured }) => captured && /[rq]/.test(captured) === (gender === 'a'))],
    [`(?<!${ON} ${SAN}, )${WHO} pren(?:d|ait) ce(?:tte)? (${NOUN})`, ([who, noun], stage) => by(who!, stage).some(({ captured }) => captured === ROLES[noun!])],
    [`(?<!(?:${ON}|[Aa]près) ${SAN}, )${WHO} repren(?:d|ait)(?! (?:ce|ton|ta|son|sa) )`, ([who], stage) => by(who!, stage).some((move) => takesBack(move, stage))],
    [`en passant`, (_, { moves }) => moves.some(({ flags }) => flags.includes('e'))],
    [`(${PIECE}), attaquée? (${COUNT}) et défendue? (${COUNT})`, ([name, attacked, guarded], { moves, reader }) => moves.some((move) => takes(move, name!, reader)
        && new Chess(move.before).attackers(move.to, move.color).length >= Math.min(2, TIMES[attacked!]!) && new Chess(move.before).attackers(move.to, other(move.color)).length >= TIMES[guarded!]!)],
    [`(${PIECE}), que rien ne défend(?:ait)?`, ([name], { now, moves, reader }) => moves.some((move) => takes(move, name!, reader) && !canTake(move.after, move.to)) || now.find(name!).squares.some((square) => !canTakeBack(now.fen, square))],
    [`et (?:tu|il) ne peu[xt] pas reprendre`, (_, { moves }) => !canTake(moves.at(-1)!.after, moves.at(-1)!.to)],
    [`(?<=^|\\. |, |^[Mm]ême si |[Ss]i |[Ss]’)([Tt]u|[Ii]l) repren(?:ds?|ais|ait)(?: aussi)? \\((${SAN})\\)`, ([side, san], stage) => by(san!, stage).some((move) => takesBack(move, stage) && move.color === subject(side!, stage))],
    [`([Tt]u|[Ii]l) pren(?:ds?|ais|ait) (?:ce(?:tte)? (${NOUN})|(${PIECE})) \\((${SAN})\\)`, ([side, noun, name, san], stage) => by(san!, stage).some((move) => move.color === subject(side!, stage)
        && (noun ? move.captured === ROLES[noun] && prior(move, stage)?.to === move.to : takes(move, name!, stage.reader)))],
    [`([Tt]u|[Ii]l) récupér?(?:èr)?(?:es?|ais|ait) (${LOTS}) pour (${LOTS})`, ([side, got, given], { reader, count, now }) => count.lost(side!.toLowerCase() === 'tu' ? reader : other(reader), now.fen, worth(`${given} contre ${got}`))],

    [`la menace disparaît`, (_, { moves }) => moves.some((move) => !!move.captured && legal(turned(move.before, other(move.color))).some(({ from, captured }) => from === move.to && !!captured))],

    // The answers.
    [`(${PIECE}) s’écart(?:e|ait) \\((${SAN})\\)`, ([name, san], stage) => by(san!, stage).some((move) => move.piece === roleOf(name!) && new Chess(move.before).isCheck())],
    [`([Tt]u|[Ii]l) par(?:es?|ais|ait) l’échec \\((${SAN})\\)`, ([side, san], stage) => by(san!, stage).some((move) => move.color === subject(side!, stage) && new Chess(move.before).isCheck())],
    [`(${PIECE}) s’en (?:va|allait) \\((${SAN})\\)`, ([name, san], stage) => by(san!, stage).some((move) => move.piece === roleOf(name!) && move.color === colorOf(name!, stage.reader) && new Chess(move.before).isAttacked(move.from, other(move.color)))],
    [`(?<![Aa]vec ${SAN}, |[Mm]aintenant, | : |, et )${ON} (${SAN}),`, ([san], stage) => by(san!, stage).length > 0],
    [`[Uu]n seul coup possible : (${SAN})`, ([san], stage) => by(san!, stage).some((move) => legal(move.before).length === 1)],
    [`([Tt]u|[Ii]l) n’a(?:s|vais|vait)? qu’un coup : (${SAN})`, ([side, san], stage) => by(san!, stage).some((move) => move.color === subject(side!, stage) && legal(move.before).length === 1)],
    [`(?<![Ss]i |[Ss]’)([Tt]u|[Ii]l) jou(?:es?|ais|ait) (${SAN})`, ([side, san], stage) => by(san!, stage).some((move) => move.color === subject(side!, stage))],
    [`[Ss](?:i tu|’il) ne f(?:ais|ait|aisais|aisait) rien, `, (_, { moves, before }) => moves[0]?.before !== before.at(-1)?.after],
    [`(${PIECE}) (?:doit|devait) fuir`, ([name], { from, moves, reader }) => {
        const { squares, color } = from.find(name!);
        return squares.some((square) => from.attackers(square, other(color)).length > 0) && moves.some((move) => move.color === colorOf(name!, reader) && squares.includes(move.from) && move.piece === roleOf(name!));
    }],
    [`fuir quand même : (ton|son) échange`, ([whose], { before, reader }) => !!before.find(({ color }) => color === (whose === 'ton' ? reader : other(reader)))?.captured],
    [`[Uu]n (?:coup|temps) de (perdu|gagné)(?: pour toi)?`, ([how], { now, reader, moves }) => {
        // The one who has to answer is the one who loses it.
        const loser = how === 'perdu' ? reader : other(reader);
        return moves.some(({ color }) => color !== loser) || new Chess(now.fen).turn() !== loser;
    }],

    // Checks and mates.
    [`(${SAN}) (?:re)?donn(?:e|ait) échec`, ([san], stage) => by(san!, stage).some(({ after }) => new Chess(after).isCheck())],
    [`(${SAN}) [^.:()]*avec échec`, ([san], stage) => by(san!, stage).some(({ after }) => new Chess(after).isCheck())],
    [`(${PIECE}) (?:est|était) en échec, et `, ([king], { now, reader }) => new Chess(now.fen).isCheckmate() && new Chess(now.fen).turn() === colorOf(king!, reader)],
    [`(?:il ne peut|il ne pouvait) pas prendre (${PIECE}), que (${PIECE}) protèg(?:e|eait)`, ([name, guard], { now }) => {
        const king = kingOf(now.fen, new Chess(now.fen).turn());
        const { squares, color } = now.find(name!);
        return squares.some((square) => steps(square, king) === 1 && now.attackers(king, color).includes(square) && now.attackers(square, color).some((s) => now.find(guard!).squares.includes(s)));
    }],
    [`(?:tes|ses) propres (pions|pièces) l’enferm(?:ent|aient)`, ([walls], { now }) => {
        const chess = new Chess(now.fen);
        const king = kingOf(now.fen, chess.turn());
        const around = chess.board().flat().filter((piece) => piece && piece.color === chess.turn() && steps(piece.square, king) === 1);
        return around.length > 1 && (walls === 'pièces' || around.every((piece) => piece!.type === 'p'));
    }],
    ['toutes ses cases (?:sont|étaient) gardées', (_, { now }) => legal(now.fen).length === 0],
    ['C’(?:est|était) (?:le mat |mat)', (_, { now }) => new Chess(now.fen).isCheckmate()],
    [`(${SAN}) prépar(?:e|ait) le mat`, ([san], stage) => by(san!, stage).length > 0],
    ['le mat est paré', (_, { now }) => !mateIn(now.fen)],
    [`[Ll]e mat est inévitable : après (${SAN}), (${SAN}) est mat`, ([san, next], stage) => by(san!, stage).some(({ after }) => !!play(after, [next!])?.[0]?.san.includes('#'))],
    [`[Ll]e mat est inévitable : (${SAN}) ne fait que le retarder`, ([san], { doomed, ...stage }) => doomed && by(san!, { doomed, ...stage }).length > 0],
    [`(?:qu’un coup|seul coup possible) : (${SAN}), et (${SAN}) est mat`, ([san, next], stage) => by(san!, stage).some(({ after }) => !!play(after, [next!])?.[0]?.san.includes('#'))],

    // The blow.
    [`(${SAN})${TAKING} attaqu(?:e|ait) (${PIECE}|${PAIR})(?: et (${PIECE}))?( en même temps)?`, ([san, name, second, both], stage) => by(san!, stage).some((move) => {
        const after = board(move.after, stage.reader);
        const bears = (target: string) => landed(move).some((square) => after.struck(target, square));
        // « et » may start another clause.
        return bears(name!) && (!both || !second || bears(second)) && (!/^[TtSs]es/.test(name!) || after.find(name!).squares.filter((square) => after.struck(`${name![0]}on ${NOUNS[new Chess(move.after).get(square)!.type]} ${square}`, move.to)).length > 1);
    })],
    [`(${SAN}) l’attaqu(?:e|ait)(?: |,|\\.)`, ([san], stage) => by(san!, stage).some((move) => [...stage.before, ...stage.moves].some(({ to, color }) => color !== move.color && new Chess(move.after).attackers(to, move.color).includes(move.to)) || attacksNailed(move, stage))],
    [`(${SAN})[^:.()]* attaqu(?:e|ait) (${PIECE}), avec (${PIECE}) juste derrière`, ([san, name, behind], stage) => by(san!, stage).some((move) => landed(move).some((square) => through(board(move.after, stage.reader), name!, behind!, square)))],
    [`(${SAN}) l’attaqu(?:e|ait), avec (${PIECE}) juste derrière`, ([san, behind], stage) => by(san!, stage).some((move) => {
        const last = prior(move, stage)!;
        return through(board(move.after, stage.reader), nameAt(move.after, last.to, stage.reader), behind!, move.to);
    })],
    [`(${PIECE})(?:, qui)? n’a(?:vait)? aucune fuite`, ([name], { now, moves }) => {
        const fen = moves.at(-1)!.after;
        return now.find(name!).squares.some((square) => new Chess(fen).moves({ square, verbose: true }).every((move) => atRisk(passed(move.after) ? move.after : fen, move.to) > 0 || (move.captured && PRICE[move.captured] < PRICE[move.piece])));
    }],
    [`(${SAN}) : (${PIECE}) s’écart(?:e|ait)(?:,| et) (${PIECE}) (?:donn(?:e|ait) échec|(?:vise|visait) (${PIECE}))`, ([san, aside, slider, name], stage) => by(san!, stage).some((move) => move.piece === roleOf(aside!)
        && uncovers(board(move.before, stage.reader), board(move.after, stage.reader), move, slider!, name))],
    [`(?:vise|visait) (${PIECE}), avec (${PIECE}) juste derrière`, ([front, behind], { moves, reader }) => moves.some((move) => new Chess(move.after).board().flat().some((piece) => piece?.color === move.color && through(board(move.after, reader), front!, behind!, piece.square)))],
    [`, et (?:il|elle) attaqu(?:e|ait) (${PIECE})`, ([name], { moves, reader }) => moves.some((move) => board(move.after, reader).struck(name!, move.to))],
    [`${WHO} clou(?:e|ait) (${PIECE}) sur (${PIECE})(?: : (?:il|elle) ne (?:défend|défendait) plus (${PIECE}))?`, ([who, pinned, behind, name], stage) => {
        const pinners = isPiece(who!) ? stage.now.find(who!).squares.map((square) => [stage.now, square] as const) : by(who!, stage).map((move) => [board(move.after, stage.reader), move.to] as const);
        return pinners.some(([at, square]) => through(at, pinned!, behind!, square) && (!name || at.find(name).squares.some((s) => at.attackers(s, colorOf(name, stage.reader)).some((from) => at.find(pinned!).squares.includes(from)))));
    }],
    [`et cloue (${PIECE}) sur (${PIECE})`, ([pinned, behind], { moves, reader }) => moves.some((move) => landed(move).some((square) => through(board(move.after, reader), pinned!, behind!, square)))],
    [`(?: :|\\.) (?:[Ii]l|[Ee]lle) ne peut plus bouger`, (_, { now }) => {
        const chess = new Chess(now.fen);
        return chess.board().flat().some((piece) => piece && piece.color === chess.turn() && piece.type !== 'k' && chess.attackers(piece.square, other(piece.color)).length > 0 && !chess.moves({ square: piece.square }).length);
    }],
    [`${WHO} pren(?:d|ait) (${PIECE}), le défenseur de (${PIECE})`, ([who, guard, name], stage) => by(who!, stage).some((move) => {
        const before = board(move.before, stage.reader);
        return takes(move, guard!, stage.reader) && before.find(name!).squares.some((square) => before.attackers(square, other(move.color)).includes(move.to));
    })],
    [`(${SAN}) (attir|chass)(?:e|ait) (${PIECE}), le défenseur de (${PIECE})`, ([san, how, guard, name], stage) => by(san!, stage).some((move) => {
        const [before, after] = [board(move.before, stage.reader), board(move.after, stage.reader)];
        const guards = after.find(guard!).squares.filter((square) => before.find(name!).squares.some((s) => before.attackers(s, other(move.color)).includes(square)));
        return guards.some((square) => (how === 'chass' ? after.attackers(square, move.color).length > 0 : after.attackers(move.to, other(move.color)).includes(square)));
    })],
    [`(${SAN}) attaqu(?:e|ait) encore (${PIECE})`, ([san, name], stage) => by(san!, stage).some((move) => board(move.after, stage.reader).struck(name!, move.to))],
    [`et (?:il|elle) ne peu(?:t|vait) pas s’en aller`, (_, stage) => stage.moves.some((move) => attacksNailed(move, stage))],
    [`(${SAN}) : (${PIECE}) protèg(?:e|eait) ce(?:tte)? (?:${NOUN})`, ([san, guard], stage) => by(san!, stage).some((move) => {
        const after = board(move.after, stage.reader);
        return after.find(guard!).squares.some((square) => after.attackers(move.to, move.color).includes(square));
    })],
    [`(${SAN}) : plus rien n’arrêt(?:e|ait) (${PIECE})`, ([san, pawn], stage) => by(san!, stage).some((move) => move.piece === 'p' && roleOf(pawn!) === 'p')],
    [`(${SAN}) : (${PIECE}) dev(?:ient|enait) une? (${NOUN})`, ([san, , noun], stage) => by(san!, stage).some(({ promotion }) => promotion === ROLES[noun!])],
    [`, et (?:(${PIECE}) )?dev(?:ient|enait) une? (${NOUN})`, ([, noun], { moves }) => moves.some(({ promotion }) => promotion === ROLES[noun!])],
    [`(${PIECE}) n’a(?:vait)? plus qu’une case à franchir`, ([pawn], { now }) => legal(now.fen).some((move) => !!move.promotion && !move.captured && now.find(pawn!).squares.includes(move.from))],
    ['menace[sr]? de faire une dame en ([a-h][1-8])', ([square], { now }) => legal(passed(now.fen) ?? now.fen).some(({ promotion, to }) => promotion === 'q' && to === square)],
    [`(${PIECE}) (?:va|allait) devenir une (dame)`, ([pawn], { now }) => legal(passed(now.fen) ?? now.fen).some((move) => !!move.promotion && !move.captured && now.find(pawn!).squares.includes(move.from))],
    [`devient une? (?:${NOUN}), mais (?:tu|il) l[ea] prends? \\((${SAN})\\)`, ([san], stage) => stage.moves.some((move) => !!move.promotion && !!play(move.after, [san!])?.[0]?.captured && play(move.after, [san!])![0]!.to === move.to)],
    [`(${PIECE}) vient de devenir une? (${NOUN}) en ([a-h][1-8])`, ([, noun, square], { now }) => new Chess(now.fen).get(square as Square)?.type === ROLES[noun!]],
    ['Deux menaces à la fois', (_, { now }) => {
        const chess = new Chess(now.fen);
        const own = chess.board().flat().filter((piece) => piece?.color === chess.turn());
        return own.filter((piece) => (piece!.type === 'k' ? chess.isCheck() : atRiskIf(now.fen, piece!.square) > 0)).length > 1;
    }],
    ['(?:[Tt]u dois t’en|[Ii]l doit s’en|[Tt]u devais t’en|[Ii]l devait s’en) occuper tout de suite', (_, { now }) => new Chess(now.fen).isCheck() || prize(passed(now.fen)) > 0],
    [`[Ss]i (${PIECE}) s’en (?:va|allait), (${PIECE}) tomb(?:e|ait)`, ([front, behind], { now, moves }) => landed(moves.at(-1)!).some((square) => through(now, front!, behind!, square))],

    // The king.
    [`(?:${PIECE}|il) (?:est|était) resté au centre`, (_, { now, moves }) => moves.some(({ color }) => ['d', 'e'].includes(kingOf(now.fen, other(color))[0]!))],
    [`(${PIECE}) n’a(?:vait)? plus ses pions pour l’abriter`, ([king], { now }) => {
        const { squares: [square], color } = now.find(king!);
        const ahead = Number(square![1]) + (color === 'w' ? 1 : -1);
        return [-1, 0, 1].filter((d) => new Chess(now.fen).get(`${String.fromCharCode(square!.charCodeAt(0) + d)}${ahead}` as Square)?.type === 'p').length < 3;
    }],
    [`(?:${PIECE}|il) n’a(?:vait)? plus d’abri`, (_, { now, moves }) => moves.some(({ color }) => new Chess(now.fen).isAttacked(kingOf(now.fen, other(color)), color))],

    // Taken back, or given back, with a move that is only announced.
    [`(${SAN}) reprend, et ([Tt]u|[Ii]l) reprendra`, ([san, side], stage) => by(san!, stage).some((move) => takesBack(move, stage) && move.color !== subject(side!, stage) && canTake(move.after, move.to))],
    [`([Tt]u|[Ii]l) prendra?s? (ensuite )?(${PIECE})( en échange)?`, ([side, then, name, even], stage) => {
        const whose = subject(side!, stage);
        // At once; or after the captures that answer this one, when they are not on the board yet.
        const found = (fen: string, left: number): boolean => stage.count.nexts(fen).some((next) => (next.color === whose && takes(next, name!, stage.reader)
            ? !even || [-1, 1].some((way) => stage.count.lost(way < 0 ? 'w' : 'b', next.after, [-0.6, 0.6]))
            : !!then && left > 0 && found(next.after, left - 1)));
        return found(stage.now.fen, 4);
    }],
    [`(?<=, mais )(${PIECE}) deviendra une? (${NOUN})`, ([, noun], { now, count }) => count.nexts(now.fen).some(({ promotion }) => promotion === ROLES[noun!])],
    [`(${SAN}) prend (${PIECE}), qui attaquait (${PIECE})`, ([san, name, target], stage) => by(san!, stage).some((move) => takes(move, name!, stage.reader) && board(move.before, stage.reader).struck(target!, takenAt(move)))],
    [`(${SAN}) prend (${PIECE}), qui menaçait (mat|${SAN})`, ([san, name, next], stage) => by(san!, stage).some((move) => takes(move, name!, stage.reader)
        && legal(passed(move.before) ?? move.before).some(({ from, san: then }) => from === takenAt(move) && (next === 'mat' ? then.includes('#') : then === english(next!))))],
    [`(${SAN}) prend (${PIECE}) avant que (${PIECE}) ne tombe`, ([san, name, own], stage) => by(san!, stage).some((move) => takes(move, name!, stage.reader) && move.piece === roleOf(own!) && atRiskIf(move.before, move.from) > 0)],
    [`(${SAN}) attaqu(?:e|ait) (?:${PIECE}), clouée? sur (?:${PIECE})`, ([san], stage) => by(san!, stage).some((move) => attacksNailed(move, stage))],
    [`C’est un sacrifice : (tu|il) donnes? (${LOTS}(?: contre ${LOTS})?), mais (?:ton|son) attaque vaut plus`, ([side, text], { moves, now, count, reader, gives, ...stage }) => {
        const giver = subject(side!, { moves, now, count, reader, gives, ...stage });
        return gives && [now.fen, ...moves.map(({ after }) => after)].some((fen) => count.lost(giver, fen, worth(text!)));
    }],

    // What it comes to: on the board shown, or as the engine's line goes on.
    [`(?<=pas s’en aller : )(${TALLY})`, ([text], { count, reader }) => count.comes(...loss(text!, reader))],
    [`(?<=(?<!pas s’en aller ): )(${TALLY})(?: quand même)?(?=\\.)`, ([text], stage) => settles(text!, stage)],
    [`(?<=si .*\\), )(${TALLY})(?=\\.)`, ([text], stage) => settles(text!, stage)],
    [`(?<=^|\\. )(${TALLY})(?=\\.)`, ([text], { count, now, reader }) => count.lost(...at(now, loss(text!, reader))) || count.comes(...loss(text!, reader))],
    [`[Aa]u bout du compte, (${TALLY})`, ([text], { count, reader }) => count.comes(...loss(text!, reader))],
    ['un simple échange|n’a(?:s|vais|vait)? rien gagné', (_, { count, now, moves, reader }) => {
        // Taken back, or about to be.
        const last = moves.at(-1)!;
        const ends = [now.fen, ...legal(now.fen).filter(({ to, captured }) => captured && to === last.to).map(({ after }) => after)];
        return ends.some((fen) => count.lost(reader, fen, [-0.8, 0.8]));
    }],
    [`(?<!${ASIDE} ${SAN}, )les comptes sont bons`, (_, { count, now, reader }) => count.lost(reader, now.fen, [-0.8, 0.8])],

    // What there is to see first.
    [`(${PIECE}) n’(?:est|était) pas défendue?`, ([name], { now }) => now.find(name!).squares.some((square) => !now.attackers(square, now.find(name!).color).length || !canTakeBack(now.fen, square))],
    [`(${PIECE}) (?:est|était) attaquée? (${COUNT}), et défendue? (${COUNT})`, ([name, attacked, guarded], { now }) => now.find(name!).squares.some((square) => counted(now, square, TIMES[attacked!]!, TIMES[guarded!]!))],
    [`Compte sur ([a-h][1-8]) : (deux|trois|quatre) attaquants, (un seul|deux|trois) défenseurs?`, ([square, many, few], { now }) => counted(now, square as Square, MANY[many!]!, MANY[few!]!)],
    // The threat of taking a defender: it defends as long as it is not taken.
    [`${THEME_NAMES.capturingDefender} : (${PIECE}) protège (${PIECE})`, ([guard, name], { from, now }) => [from, now].some((at) => at.find(guard!).squares.some((square) => at.find(name!).squares.some((there) => at.attackers(there, at.find(guard!).color).includes(square))))],
    [`(?<!${SAN} : |${THEME_NAMES.capturingDefender} : )(${PIECE}) (?:attaqu|protèg)(?:e|ait|eait)(?: toujours)? (${PIECE})`, ([who, name], { now }) => now.find(who!).squares.some((from) => now.struck(name!, from) || now.find(name!).squares.some((square) => now.attackers(square, now.find(who!).color).includes(from)))],
    [`(?:[Tt]u v(?:iens|enais)|[Ii]l v(?:ient|enait)) de prendre (${PIECE}) en ([a-h][1-8])`, ([name, square], { before, reader }) => before.at(-1)?.to === square && takes(before.at(-1)!, name!, reader)],
    [`([Tt]u|[Ii]l) mena(?:ces?|çais|çait) (?:mat \\()?(${SAN})\\)?(?:, puis (${SAN}))?`, ([side, san, then], stage) => {
        const line = ifPlayed(stage.now.fen, subject(side!, stage), [san!]);
        // The answer to the first one is not told.
        return !!line && (!then || legal(line[0]!.after).some(({ after }) => play(after, [then])));
    }],
    [`(${SAN})${TAKING} mena(?:ce|çait) mat \\((${SAN})\\)`, ([san, next], stage) => by(san!, stage).some(({ after }) => !!play(passed(after) ?? after, [next!])?.[0]?.san.includes('#'))],
    [`(${SAN})${TAKING} mena(?:ce|çait) (${SAN})`, ([san, next], stage) => by(san!, stage).some(({ after }) => !!passed(after) && !!play(passed(after)!, [next!]))],
    [`([Tt]u|[Ii]l) menaces? de prendre (${PIECE})(, qui n’est pas défendue?)? \\((${SAN})\\)`, ([, name, loose, san], { now, reader }) => {
        const taking = play(passed(now.fen) ?? now.fen, [san!])?.[0];
        return !!taking && takes(taking, name!, reader) && (!loose || !now.attackers(taking.to, other(taking.color)).length);
    }],
    [`(?:Fourchette|Enfilade) : (${PIECE}) attaque (${PIECE})(?: et (${PIECE})|, avec (${PIECE}) juste derrière)`, ([who, name, second, behind], { now }) => now.find(who!).squares.some((square) => (second ? now.struck(name!, square) && now.struck(second, square) : through(now, name!, behind!, square)))],
    [`Pièce piégée : (${PIECE}) n’a plus aucune case pour s’échapper`, ([name], { now }) => now.find(name!).squares.some((square) => {
        const chess = new Chess(now.fen);
        return chess.get(square)?.color === chess.turn() && chess.isAttacked(square, other(chess.turn())) && chess.moves({ square, verbose: true }).every((move) => atRisk(move.after, move.to) > 0.5 - (move.captured ? PRICE[move.captured] : 0));
    })],
    [`Attaque à la découverte : (${PIECE}) s’écarte, (${PIECE}) (?:donne échec|attaque (${PIECE}))`, ([aside, slider, name], { moves, reader }) => moves.some((move) => move.piece === roleOf(aside!) && uncovers(board(move.before, reader), board(move.after, reader), move, slider!, name))],
    ['Mat du couloir !', (_, { now }) => new Chess(now.fen).isCheckmate()],

    // What a move does about a threat.
    [`(${PIECE}|${SAN})(?: se)? met(?:tait)?(?: (${PIECE}))? à l’abri`, ([who, name], stage) => by(who!, stage).some((move) => (name ? board(move.after, stage.reader).find(name).squares.filter((square) => landed(move).includes(square) || roleOf(name) === 'k') : [move.to]).some((square) => atRisk(move.after, square) <= 0.5))],
    [`(${PIECE}) s’échange contre (${PIECE})`, ([who, name], stage) => by(who!, stage).some((move) => takes(move, name!, stage.reader) && canTake(move.after, move.to))],
    [`(${PIECE}|${SAN}) pren(?:d|ait) (${PIECE}) en échange`, ([who, name], stage) => by(who!, stage).some((move) => takes(move, name!, stage.reader))],
    [`(${PIECE}) prend (${PIECE}) avant de tomber`, ([who, name], stage) => by(who!, stage).some((move) => takes(move, name!, stage.reader) && canTake(move.after, move.to))],
    [`(${PIECE}) lui barre la route`, ([who], stage) => by(who!, stage).some((move) => covers(move))],
    [`(${SAN}) barre la route à (${PIECE})`, ([san, name], stage) => by(san!, stage).some((move) => covers(move, stage.now.find(name!).squares))],
    [`(${PIECE}|${SAN})(?: l[ea])? (?:défend|protège)(?: (${PIECE}))?(?=[.,]| et|$)`, ([who, name], stage) => {
        const guards = by(who!, stage);
        return !guards.length || guards.some((move) => new Chess(move.after).board().flat().some((piece) => piece && piece.color === move.color && (!name || stage.now.find(name).squares.includes(piece.square)) && landed(move).some((square) => new Chess(move.after).attackers(piece.square, move.color).includes(square))));
    }],
    ['(?:[Tt]u dois|[Ii]l doit) d’abord y répondre', (_, { now }) => new Chess(now.fen).isCheck()],
    [`après (${SAN}), (${PIECE}) peut fuir en ([a-h][1-8])`, ([san, , square], { now }) => !!play(now.fen, [san!]) && legal(play(now.fen, [san!])![0]!.after).some(({ piece, to }) => piece === 'k' && to === square)],
    [`(${SAN}) donne une fuite à (${PIECE}) \\(([a-h][1-8])\\)`, ([san, king, square], { now }) => !!san && !new Chess(now.fen).isAttacked(square as Square, now.find(king!).color === 'w' ? 'b' : 'w')],
    [`(${SAN}) ne donne plus échec`, ([san], { now }) => {
        const quiet = play(now.fen, [san!.replace(/[+#]$/, '')])?.[0];
        return !quiet || !new Chess(quiet.after).isCheck();
    }],
    [`${ASIDE} (${SAN}), (${SAN}) (?:reprend|prend (?:ce(?:tte)? (${NOUN})|(${PIECE})))`, ([on, back, noun, name], { now, reader }) => {
        const line = play(now.fen, [on!, back!]);
        return !!line?.[1]!.captured && (name ? takes(line[1], name, reader) : line[1]!.to === line[0]!.to && (!noun || line[1]!.captured === ROLES[noun]));
    }],
    ['répond(?:s)? par (?:ta|sa) propre menace', (_, { now, menaces }) => new Chess(now.fen).isCheck() || prize(passed(now.fen)) > 0 || menaces],
    [`(${SAN}) ne gagne plus rien`, ([san], { now }) => {
        const on = play(now.fen, [san!])?.[0];
        return !on || !on.captured || swap(on) <= 0.5 || prize(on.after) >= swap(on) - 0.5;
    }],
    [`(${SAN}) n’est plus possible`, ([san], { now }) => !play(now.fen, [san!])],
    [`(${PIECE}) s’en va, et ${ASIDE} (${SAN}), (${SAN}) reprend`, ([who, on, back], stage) => by(who!, stage).some((move) => {
        const line = play(move.after, [on!, back!]);
        return line?.[0]!.to === move.to && line[1]!.to === move.to && atRisk(move.after, move.to) <= 1.5;
    })],
    [`(${SAN}) sauve (${PIECE}) : ${ASIDE} (${SAN}), (${SAN}) reprend`, ([san, name, on, back], stage) => by(san!, stage).some((move) => {
        const line = play(move.after, [on!, back!]);
        return move.piece === roleOf(name!) && line?.[0]!.to === move.to && line[1]!.to === move.to && atRisk(move.after, move.to) <= 1.5;
    })],
    [`${ASIDE} (${SAN}), les comptes sont bons`, ([san], { now, count, reader }) => !!play(now.fen, [san!]) && count.lost(reader, play(now.fen, [san!])![0]!.after, [-1.1, 1.1])],
    [`(${SAN}) ne fait plus mat`, ([san], { now }) => !play(now.fen, [san!])?.[0]?.san.includes('#')],

    // What the move to play is for.
    [`(${SAN}) (?:était (?:un peu )?plus précis|est la meilleure réponse|est presque aussi bon que)`, ([san], stage) => by(san!, stage).length > 0],
    ['(?:[Tt]on coup|[Ll]e coup joué) était presque aussi bon|[Ll]a position était déjà perdue, ou presque|l’avantage ne se voit que bien plus loin|Bien vu, tu l’as joué', () => true],
    [`presque aussi bon que (${SAN})`, ([san], { from }) => !!play(from.fen, [san!])],
    [`presque aussi bon : (${SAN})`, ([san], stage) => by(san!, stage).length > 0],
    [`(${SAN}) sort (?:${PIECE}), et contrôle ([a-h1-8, et]+)`, ([san, squares], stage) => by(san!, stage).some((move) => [...squares!.matchAll(/[a-h][1-8]/g)].every(([square]) => new Chess(move.after).attackers(square as Square, move.color).includes(move.to)))],
    [`(${SAN}),? (?:qui )?sort (${PIECE})`, ([san, name], stage) => by(san!, stage).some((move) => move.piece === roleOf(name!) && /[18]/.test(move.from[1]!))],
    [`(${SAN}),? (?:qui )?occupe le centre`, ([san], stage) => by(san!, stage).some(({ to }) => /[c-f][3-6]/.test(to))],
    [`(${SAN}),? (?:qui )?propose (?:l’échange des (\\w+)|un échange)`, ([san, roles], stage) => by(san!, stage).some((move) => new Chess(move.after).attackers(move.to, other(move.color)).some((square) => !roles || new Chess(move.after).get(square)!.type === ROLES[roles.replace(/s$/, '')]))],
    [`(${SAN}),? (?:qui )?échange (?:les (\\w+)|(${PIECE}) contre (${PIECE}))`, ([san, roles, own, name], stage) => by(san!, stage).some((move) => canTake(move.after, move.to) && (roles ? move.piece === move.captured && move.piece === ROLES[roles.replace(/s$/, '')] : move.piece === roleOf(own!) && takes(move, name!, stage.reader)))],
    [`(${SAN}) lève le clouage de (${PIECE})`, ([san, name], stage) => by(san!, stage).some((move) => new Chess(move.after).board().flat().filter((piece) => piece?.color === other(move.color)).every((piece) => !through(board(move.after, stage.reader), name!, stage.reader === move.color ? 'ton roi' : 'son roi', piece!.square)))],
    [`(${SAN}) pare (?:sa|ta) menace(?: \\((${SAN})\\))?`, ([san], stage) => by(san!, stage).length > 0],
    [`(${SAN}) (?:crée un pion passé|pousse (${PIECE}) passé)`, ([san], stage) => by(san!, stage).some((move) => {
        const ahead = (square: Square) => (move.color === 'w' ? square[1]! > move.to[1]! : square[1]! < move.to[1]!);
        return move.captured || !new Chess(move.after).findPiece({ type: 'p', color: other(move.color) }).some((square) => ahead(square) && Math.abs(square.charCodeAt(0) - move.to.charCodeAt(0)) <= 1);
    })],
    [`(${SAN}) active (${PIECE})`, ([san, name], stage) => by(san!, stage).some(({ piece }) => piece === roleOf(name!))],
    [`(${SAN}) pare l’échec`, ([san], stage) => by(san!, stage).some(({ before }) => new Chess(before).isCheck())],
    [`(${SAN}) prépar(?:e|ait) (${SAN})`, ([san, next], stage) => by(san!, stage).some(({ after }) => (passed(after) && play(passed(after)!, [next!])) || legal(after).some((move) => play(move.after, [next!])))],
    [`(${SAN}) ouvre la route à (${PIECE})`, ([san, bishop], stage) => by(san!, stage).some((move) => {
        const [square] = stage.now.find(bishop!).squares;
        const free = (fen: string) => new Chess(fen).moves({ square: square! }).length;
        return free(move.before) === 0 && free(passed(move.after)!) > 0;
    })],
    [`(${SAN}) met la pression sur (${PIECE})`, ([san, name], stage) => by(san!, stage).some((move) => new Chess(move.after).attackers(stage.now.find(name!).squares[0]!, move.color).includes(move.to))],
    [`(${SAN}) contrôle ([de][45]), au centre`, ([san, square], stage) => by(san!, stage).some((move) => new Chess(move.after).attackers(square as Square, move.color).includes(move.to))],
    [`(${SAN}) met (${PIECE}) sur une colonne ouverte`, ([san], stage) => by(san!, stage).some((move) => {
        // No pawn on it, and nothing of its own before the rook but a piece that goes with it.
        const file = new Chess(move.after).board().flat().filter((piece) => piece?.square[0] === move.to[0]);
        const ahead = file.filter((piece) => (move.color === 'w' ? piece!.square > move.to : piece!.square < move.to));
        const first = ahead.at(move.color === 'w' ? -1 : 0);
        return !file.some((piece) => piece!.type === 'p') && (first?.color !== move.color || 'rq'.includes(first.type));
    })],
    ['(?:la fourchette|l’attaque à la découverte|l’enfilade) ne marche plus', () => true],
    ['la (?:diagonale|colonne|rangée) reste fermée', () => true],
    [`garde toujours (${PIECE})`, ([name], { now }) => now.find(name!).squares.some((square) => now.attackers(square, now.find(name!).color).length > 0)],
    [`(${PIECE}) reste à l’abri`, ([name], { now }) => now.find(name!).squares.some((square) => atRisk(now.fen, square) <= 0.5)],
    ['tu ne perds pas de temps', () => true],
    [`[TtSs]es pions ([a-h])(?: et ([a-h]))? sont doublés`, ([...files], { moves }) => {
        // Once the exchange it announces has been played out.
        const ends = moves.flatMap((move) => [move.after, ...legal(move.after).flatMap((next) => [next.after, ...(next.captured ? legal(next.after).filter(({ to }) => to === next.to).map(({ after }) => after) : [])])]);
        return files.filter(Boolean).every((file) => ends.some((fen) => ['w', 'b'].some((color) => new Chess(fen).findPiece({ type: 'p', color: color as Color }).filter((square) => square[0] === file).length > 1)));
    }],

    // The game drawn.
    ['c’est pat, partie nulle', (_, { now }) => new Chess(now.fen).isStalemate()],
    [`(${PIECE}) (?:ne peut aller nulle part : (${PIECE}) garde ([a-h1-8, et]+)|est enfermé par ses propres pièces|n’aurait que la case ([a-h][1-8]), et elle est gardée|ne peut aller ni)`, ([king, guard, squares, only], { now }) => {
        const kept = [...(squares ?? only ?? '').matchAll(/[a-h][1-8]/g)].map(([square]) => square as Square);
        const { color } = now.find(king!);
        return kept.every((square) => now.attackers(square, other(color)).some((from) => !guard || now.find(guard).squares.includes(from)));
    }],
    [`[Tt]outes les cases autour de (${PIECE}) sont gardées`, (_, { now }) => new Chess(now.fen).isStalemate()],
    // It would have somewhere to go, and leaves its king in check if it goes.
    [`(${PIECE}) est clouée?\\.`, ([name], { now }) => now.find(name!).squares.some((square) => {
        const open = new Chess(now.fen, { skipValidation: true });
        open.remove(square);
        return open.isCheck() && !new Chess(now.fen).isCheck() && !legal(now.fen).some(({ from }) => from === square) && open.moves().length === 0;
    })],
    ['Il ne reste plus assez de pièces pour faire mat : partie nulle', (_, { now }) => new Chess(now.fen).isInsufficientMaterial()],
    ['La partie est nulle', () => true],
    [`(${SAN}) : (${PIECE}) (passe|se met) devant (${PIECE})`, ([san, king, , pawn], stage) => by(san!, stage).some((move) => move.piece === roleOf(king!) && stage.now.find(pawn!).squares.some((square) => (stage.now.find(pawn!).color === 'w' ? move.to[1]! > square[1]! : move.to[1]! < square[1]!)))],
];

/** « tu », « il »: the side a sentence is about. */
const subject = (pronoun: string, { reader }: Stage): Color => (/^tu/i.test(pronoun) ? reader : other(reader));
const at = ({ fen }: Board, [side, price]: readonly [Color, readonly [number, number]]) => [side, fen, price] as const;
/** What a piece risks where it stands, if the other side were to play. */
const atRiskIf = (fen: string, square: Square): number => (passed(fen) ? atRisk(passed(fen)!, square) : new Chess(fen).isAttacked(square, other(new Chess(fen).turn())) ? 1 : 0);
/** Whether the side that owns a piece can take back what takes it. */
const canTakeBack = (fen: string, square: Square): boolean => [fen, passed(fen)].some((from) => from && new Chess(from).get(square)?.color !== new Chess(from).turn() && legal(from).some((move) => move.captured && move.to === square && canTake(move.after, square)));
/** A piece that has come in the way of another that looks at something behind it. */
const covers = (move: Move, from?: readonly Square[]): boolean => new Chess(move.after).attackers(move.to, other(move.color)).some((square) => /[brq]/.test(new Chess(move.after).get(square)!.type) && (!from || from.includes(square)));
/** One more on a piece that shields another. */
function attacksNailed(move: Move, { reader }: Stage): boolean {
    const after = new Chess(move.after);
    const pieces = after.board().flat().flatMap((piece) => (piece ? [piece] : []));
    const name = ({ square }: { square: Square }) => nameAt(move.after, square, reader);
    return pieces.some((pinned) => pinned.color !== move.color && pinned.type !== 'k' && landed(move).some((square) => after.attackers(pinned.square, move.color).includes(square))
        && pieces.some((pinner) => pinner.color === move.color && /[brq]/.test(pinner.type) && !landed(move).includes(pinner.square) && pieces.some((behind) => behind.color === pinned.color && behind !== pinned && PRICE[behind.type] + (behind.type === 'k' ? 99 : 0) > PRICE[pinned.type] && through(board(move.after, reader), name(pinned), name(behind), pinner.square))));
}

/** A threat named, then what it does, or what comes of taking back: that is read on the board it would leave. */
function coming(text: string, stage: Stage): { from: number; stage: Stage } | null {
    const back = `(?:Si tu reprends|S’il reprend) \\((${SAN})\\), (${SAN})`;
    const match = text.match(new RegExp(`([Tt]u|[Ii]l) menaces? (?:mat \\()?(${SAN})\\)?\\. (?=(?:${Object.values(THEME_NAMES).join('|')})(?:[^.]*\\. ${back})?|${back})`));
    const moves = match && ifPlayed(stage.now.fen, subject(match[1]!, stage), match.slice(2).filter(Boolean));
    if (!moves) return null;
    return { from: match.index! + match[0].length, stage: { ...stage, moves, from: stage.now, now: board(moves.at(-1)!.after, stage.reader), before: [...stage.before, ...stage.moves] } };
}

// —— The whole ——

export const plain = (html: string) => html.replace(/<[^>]+>/g, '');
/** What a beat states, by either coach (vera.ts); not the rule to take away, which is about any game. */
const saidIn = (phrases: readonly string[]): string => stated(plain(phrases.join(' ')).replace(/ ?À retenir(?: :|\.) .*$/, ''));
const same = (a: string, b: string) => a.split(' ').slice(0, 2).join() === b.split(' ').slice(0, 2).join();

/** An answer, watched from the board the move shown leaves. */
export function judge(answer: Demonstration, context: Context, reader: Color): Verdict {
    const { ply, previous } = context;
    const verdict: Verdict = { faults: [], read: 0, unread: [] };
    const shown = follow(ply.fen, [ply.uci])[0]!;
    const good = !['inaccuracy', 'mistake', 'miss', 'blunder'].includes(ply.class ?? '');
    const count = new Count(context, shown, answer, good);
    const { reply, threat } = ply.evidence ?? {};
    const menaces = !!reply && !!threat && pawns(threat, shown.color) - pawns(reply, shown.color) >= 1;
    let fen = shown.after;
    let before: Move[] = [shown];
    answer.beats.forEach((beat, i) => {
        const wrong = (what: string) => verdict.faults.push(`${i + 1} « ${plain(beat.phrases.join(' '))} » : ${what}`);
        const moves: Move[] = [];
        let from = fen;
        for (const { fen: next, last, move } of beat.boards) {
            if (!move) {
                if (!same(next, ply.fen) || moves.length) wrong('un retour qui n’est pas sur la position d’avant le coup');
                before = previous ? follow(previous.fen, [previous.uci]) : [];
                fen = from = next;
                continue;
            }
            // The other side may be told to do nothing.
            const idle = !same(move.before, fen) && !!passed(fen) && same(move.before, passed(fen)!);
            if (idle && !/ne f(?:ais|ait|aisais|aisait) rien/.test(beat.phrases.join(' '))) wrong(`${move.san} se joue sans que l’autre camp ait répondu`);
            const played = follow(idle ? move.before : fen, [move.lan])[0];
            if (!played || !same(played.after, next) || played.san !== move.san || last !== move.lan) wrong(`${move.san} ne se joue pas`);
            moves.push(move);
            fen = next;
        }
        const line = answer.question === 'play' ? (answer.about === 'answer' ? reply : ply.evidence?.best) : good ? reply : undefined;
        const ours = answer.about === 'answer' ? other(shown.color) : shown.color;
        read(beat, { moves, from: board(from, reader), now: board(fen, reader), before, reader, count, menaces, doomed: !!line && pawns(line, ours) === -100, gives: !!line && pawns(line, ours) - balance(fen, ours) >= 2.5 }, verdict, wrong);
        before = [...before, ...moves];
        for (const [text] of saidIn(beat.phrases).matchAll(new RegExp(TALLY, 'g'))) {
            const [loser, [least]] = loss(text, reader);
            if (least <= 0) continue;
            // What a mistake costs is counted from what there was to have.
            const back = good ? count.evens(loser, fen) : null;
            if (back) wrong(`« ${text} », et ${back.san} reprend autant`);
            // A piece given up in a won game: that is a sacrifice, and what it is for has to be told.
            if (line && loser === ours && pawns(line, ours) - balance(fen, ours) >= 4) wrong(`« ${text} », et la partie est gagnée`);
        }
    });
    // A move of our own, that no line of the engine has: it must not leave more to take than there was.
    const text = saidIn(answer.beats.flatMap(({ phrases }) => phrases));
    const winners = [...text.matchAll(new RegExp(TALLY, 'g'))].map(([tally]) => other(loss(tally, reader)[0]));
    for (const { move } of answer.beats.flatMap(({ boards }) => boards)) {
        if (move && winners.includes(move.color) && !count.knows(move.after) && prize(move.after) - prize(turned(move.before, other(move.color))) >= 1.5) verdict.faults.push(`${move.san} laisse prendre mieux`);
    }
    // The mate that comes, whoever it is for.
    const line = answer.about === 'answer' || (answer.question === 'why' && good) ? reply : answer.question === 'play' ? ply.evidence?.best : undefined;
    if (line?.mate && Math.abs(line.mate) <= 3 && !/\bmat\b/.test(text)) verdict.faults.push(`« ${text} » : le mat en ${Math.abs(line.mate)} n’est pas dit`);
    return verdict;
}

/**
 * What one piece does to another, or to its way: told, it is drawn, by a line from the one to the other. Not a guard that is
 * about to be taken: the arrows show how.
 */
const BONDS = /(?<!rien ne |limination du défenseur : [^.]*)\b(?:cloue|clouait|défend|défendait|protège|protégeait)\b|barre la route/;

/** A line in pawns, for a side. */
const pawns = ({ cp, mate }: ProbeLine, side: Color): number => (mate !== null ? Math.sign(mate) * 100 : (cp ?? 0) / 100) * (side === 'w' ? 1 : -1);

function read({ phrases, shapes }: Beat, stage: Stage, verdict: Verdict, wrong: (what: string) => void): void {
    const text = saidIn(phrases);
    if (!text) wrong('rien n’est dit');
    const attacks = (arrow: InsightArrow) => [...text.matchAll(new RegExp(`(${PIECE}|${SAN})(?: [^.:()]*?,? et)? attaqu(?:e|ait) (${PIECE})`, 'g'))].some(([, who, name]) => stage.now.find(name!).squares.includes(arrow.to)
        && (isPiece(who!) ? stage.now.find(who!).squares : by(who!, stage).map(({ to }) => to)).includes(arrow.from))
        // The pawn that is about to promote: its move goes without saying.
        || [...text.matchAll(new RegExp(`(${PIECE}) (?:va|allait) devenir`, 'g'))].some(([, pawn]) => stage.now.find(pawn!).squares.includes(arrow.from))
        || [...text.matchAll(/de faire une dame en ([a-h][1-8])/g)].some(([, square]) => arrow.to === square);
    for (const fault of faults({ text: phrases.join(' '), shapes }, stage.now.fen, attacks)) wrong(fault);
    const [bond] = text.match(BONDS) ?? [];
    if (bond && !shapes.some(({ kind }) => kind === 'line')) wrong(`« ${bond} » n’est pas dessiné`);
    const threat = coming(text, stage);
    const claims = CLAIMS.flatMap(([wording, holds]) => [...text.matchAll(new RegExp(wording, 'g'))].map((match) => ({ start: match.index, end: match.index + match[0].length, whole: match[0], holds: holds(match.slice(1), threat && match.index >= threat.from ? threat.stage : stage) })));
    for (const claim of claims) if (!claim.holds) wrong(`« ${claim.whole} » ne se voit pas sur l’échiquier`);
    verdict.read += claims.length;
    // Each piece named with its square is there at some point of the beat; without it, it has been since the answer began, or
    // since what is counted « au bout du compte » did.
    const boards = [stage.from, stage.now, ...stage.moves.map(({ after }) => board(after, stage.reader))];
    const gone = [...boards, ...stage.before.flatMap((move) => [move.before, move.after]).map((fen) => board(fen, stage.reader))];
    const whole = text.includes('au bout du compte') ? text.indexOf('au bout du compte') : text.length;
    const counted = whole < text.length ? stage.count.since.map((fen) => board(fen, stage.reader)) : [];
    for (const { 0: name, index } of text.matchAll(new RegExp(PIECE, 'g'))) if (!(squareIn(name) ? boards : index > whole ? [...gone, ...counted] : gone).some((one) => one.has(name))) wrong(`pas de « ${name} » sur l’échiquier`);
    let start = 0;
    for (const sentence of text.split(/(?<=[.!?]) (?=[^:])/)) {
        const [first, last] = [text.indexOf(sentence, start), text.indexOf(sentence, start) + sentence.length];
        if (!claims.some((claim) => claim.start < last && claim.end > first)) verdict.unread.push(sentence);
        start = last;
    }
}
