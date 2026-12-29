import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Moment, MomentKind } from '../../assets/chess/domain/coach/Journey.ts';
import type { Hint, Quiz } from '../../assets/chess/domain/coach/Quiz.ts';
import type { InsightShape } from '../../assets/chess/domain/coach/Shapes.ts';
import type { StoryPly } from '../../assets/chess/domain/coach/Story.ts';
import { atRisk, balance, colorOf, follow, LOTS, plain, PRICE, roleOf, SAN, squareIn, swap, turned, worth } from './beats.ts';
import { faults as misdrawn } from './drawings.ts';
import { Board, COUNT, english, legal, nameAt, other, PIECE, play, ROLES, seen, through, TIMES } from './facts.ts';
import { stated } from './vera.ts';

/**
 * The stops of the review (Journey.ts) judged as beats.ts judges the answers: by one who has the board in front of him, with
 * chess.js alone, never with the code that chose them. A question has an answer, the board gives it and no other piece would
 * do as well; its hints lead there; what is said of each square one may touch, of each move one may try, is true; a title or
 * a praise that names a piece or a move names the right one.
 *
 * Only the wordings listed below are read; a sentence written another way is reported as unread, and has to be added here.
 */
export interface Verdict {
    faults: string[];
    /** The claims checked. */
    read: number;
    unread: string[];
}

/** Where a sentence is said. */
interface Stand {
    kind: MomentKind;
    /** The board it is about, and the one before the last move that led there. */
    now: Board;
    was: Board;
    /** The moves a question has played since the position of the game: none, the player's own, the answer to it. */
    moves: readonly Move[];
    /** The opponent's move just before the player's own, and that one. */
    last: Move | null;
    own: Move;
    reader: Color;
    /** The squares, or the moves, that answer the question. */
    answers: readonly string[];
    /** The square touched. */
    touched?: Square;
    /** What there is to take, or to take back: the answer itself, or the piece that the answer can take. */
    target: Square;
    /** The move to find, and how the game goes on from the board, as the engine has it. */
    best: Move | null;
    line: readonly Move[];
    /** The engine's line in place of the move played, and its line after it. */
    better: readonly Move[];
    answer: readonly Move[];
}

type Check = (found: string[], stand: Stand) => boolean;
type Wordings = ReadonlyArray<readonly [string, Check]>;

const NOUN = 'pion|cavalier|fou|tour|dame';
const HOWS: Readonly<Record<PieceSymbol, string>> = {
    p: 'un pion prend en diagonale', n: 'un cavalier saute en « L »', b: 'un fou suit ses diagonales', r: 'une tour suit sa ligne et sa colonne', q: 'une dame va dans tous les sens', k: 'un roi prend tout autour de lui',
};
const HOW = Object.values(HOWS).join('|');

// —— The board ——

const at = (board: Board, square: string) => seen(board.fen).get(square as Square);
const pieces = (board: Board, color: Color) => seen(board.fen).board().flat().flatMap((piece) => (piece?.color === color ? [piece] : []));
/** What a piece risks where it stands, if the other side were to play. */
function risk(board: Board, square: string): number {
    const { color } = at(board, square)!;
    const fen = turned(board.fen, other(color));
    if (fen && (fen === board.fen || !seen(board.fen).inCheck())) return atRisk(fen, square as Square);
    // The turn cannot be passed on a king in check: what stands there with nobody guarding it, or under a cheaper piece.
    const [hunters, price] = [board.attackers(square as Square, other(color)).map((from) => PRICE[at(board, from)!.type]), PRICE[at(board, square)!.type]];
    return !hunters.length ? 0 : board.attackers(square as Square, color).length ? Math.max(0, price - Math.min(...hunters)) : price;
}
/** The captures of a side on a square, were it its turn. */
const captures = (board: Board, square: string, by: Color): readonly Move[] => (turned(board.fen, by) ? legal(turned(board.fen, by)!).filter(({ to, captured }) => captured && to === square) : []);
/** The one piece so named, or the first of them. */
const spot = (board: Board, name: string): Square | undefined => board.find(name).squares[0];
/** Two names for one piece: « sa tour et sa tour h8 ». */
const sameSpot = (board: Board, a: string, b: string): boolean => /^s|^t/i.test(a) && !/^ses|^tes/.test(a) && roleOf(a) === roleOf(b) && (!squareIn(a) || !squareIn(b) || board.find(a).squares.join() === board.find(b).squares.join());
/** « ton fou », « son pion e5 »: whether the piece on that square is the one named. */
const isNamed = (board: Board, square: string | undefined, name: string, reader: Color): boolean => {
    const piece = square ? at(board, square) : undefined;
    return !!piece && piece.type === roleOf(name) && piece.color === colorOf(name, reader) && (!squareIn(name) || squareIn(name) === square);
};
const moved = (move: Move | undefined | null, name: string, reader: Color): boolean => !!move && move.piece === roleOf(name) && move.color === colorOf(name, reader) && (!squareIn(name) || [move.from, move.to].includes(squareIn(name) as Square));
const captured = (move: Move | undefined | null, name: string, reader: Color): boolean => !!move?.captured && move.captured === roleOf(name) && other(move.color) === colorOf(name, reader) && (!squareIn(name) || squareIn(name) === move.to || move.flags.includes('e'));
/** All that a move newly attacks: with the piece that moves, or with one it uncovers. */
function strikes(move: Move, square: string): boolean {
    const [before, after] = [new Board(move.before, move.color), new Board(move.after, move.color)];
    return after.attackers(square as Square, move.color).some((from) => from === move.to || !before.attackers(square as Square, move.color).includes(from));
}
/** The same, or one more behind a piece that attacks already: a queen behind her bishop. */
const joins = (move: Move, square: string): boolean => strikes(move, square) || bearing(move.after, square as Square, move.color) > bearing(move.before, square as Square, move.color);
const targets = (move: Move): Square[] => pieces(new Board(move.after, move.color), other(move.color)).map(({ square }) => square).filter((square) => strikes(move, square));
const uncovers = (move: Move): boolean => {
    const [before, after] = [new Board(move.before, move.color), new Board(move.after, move.color)];
    return targets(move).some((square) => after.attackers(square, move.color).some((from) => from !== move.to && !before.attackers(square, move.color).includes(from)));
};
/** A piece shields another worth more, or its king, from a move's long arm. */
const pins = (move: Move): boolean => pieces(new Board(move.after, move.color), move.color).some(({ square: from }) => {
    const board = new Board(move.after, move.color);
    const theirs = pieces(board, other(move.color));
    const named = ({ square }: { square: Square }) => nameAt(move.after, square, move.color);
    return theirs.some((front) => theirs.some((behind) => (behind.type === 'k' || PRICE[behind.type] > PRICE[front.type]) && through(board, named(front), named(behind), from)));
});
/** A piece attacked, and another behind it worth no more: once it has stepped aside, that one falls. */
const skewers = (move: Move): boolean => {
    const board = new Board(move.after, move.color);
    const theirs = pieces(board, other(move.color));
    const named = ({ square }: { square: Square }) => nameAt(move.after, square, move.color);
    return theirs.some((front) => strikes(move, front.square) && theirs.some((behind) => (front.type === 'k' || PRICE[front.type] >= PRICE[behind.type]) && pieces(board, move.color).some(({ square }) => through(board, named(front), named(behind), square))));
};
/** The move to find, and what follows. */
const ahead = ({ best, line }: Stand): Move[] => (best ? [best, ...line] : []);
/** Where a piece found on a square once some of the moves are played stands as they start. */
const homeOf = (moves: readonly Move[], played: number, square: Square): Square => moves.slice(0, played).reduceRight((at, { from, to }) => (to === at ? from : at), square);
/** What the player takes on the way, where it stands as it starts, and when. */
const taken = (stand: Stand): Array<{ home: Square; role: PieceSymbol; at: number }> => ahead(stand).flatMap((move, at, moves) => (move.captured && move.color === stand.reader ? [{ home: homeOf(moves, at, takenOn(move)), role: move.captured, at }] : []));
/** « Une de ses pièces », « un de ses pions »: a pawn is no piece. */
const isOne = (kind: string, role: PieceSymbol): boolean => /pion/.test(kind) === (role === 'p');
/** What one is after: it falls, it is attacked along with what does, or in place of anything that would; a pawn attacked on the way is not. */
function isTarget(square: Square, stand: Stand): boolean {
    const { best, now } = stand;
    const falling = taken(stand);
    const falls = (home: Square) => falling.some((one) => one.home === home);
    const again = best && turned(best.after, best.color);
    return falls(square) || ahead(stand).some((move, i, moves) => {
        const struck = move.color === stand.reader ? targets(move).map((one) => homeOf(moves, i + 1, one)) : [];
        return struck.includes(square) && (!falling.length || struck.some(falls) || (i === 0 && at(now, square)!.type !== 'p'));
    // A fork still to come, on this one and on another.
    }) || (!!again && legal(again).some((move) => targets(move).includes(square) && targets(move).length > 1));
}
/** The move, were it that side's turn on that board. */
const played = (board: Board, san: string, by: Color): Move | null => (turned(board.fen, by) ? play(turned(board.fen, by)!, [san])?.[0] ?? null : null);
/** « ton cavalier f6 »: the piece on a square, as the player would name it. */
const called = (board: Board, square: string, reader: Color): string => nameAt(board.fen, square as Square, reader);
/** Whether a square is behind another one, seen from a third. */
const between = (from: Square, front: Square, far: Square): boolean => {
    const [dx, dy] = [front.charCodeAt(0) - from.charCodeAt(0), Number(front[1]) - Number(from[1])];
    const [fx, fy] = [far.charCodeAt(0) - from.charCodeAt(0), Number(far[1]) - Number(from[1])];
    return dx * fy === dy * fx && dx * fx + dy * fy > dx * dx + dy * dy && (dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy));
};
const fits = (board: Board, square: string, feminine: boolean): boolean => 'rq'.includes(at(board, square)!.type) === feminine;
const takenOn = (move: Move): Square => (move.flags.includes('e') ? `${move.to[0]}${move.from[1]}` as Square : move.to);

/** How many of a side bear on a square, those behind one another too. */
function bearing(fen: string, square: Square, color: Color): number {
    const chess = new Chess(fen, { skipValidation: true });
    let all = 0;
    for (let found = chess.attackers(square, color); found.length; found = chess.attackers(square, color)) {
        all += found.length;
        found.forEach((from) => chess.remove(from));
    }
    return all;
}
/** « attaqué deux fois et défendu une seule fois »: those that can take, and as many as bear on it at most. */
const counts = (board: Board, square: string, attacked: string, guarded: string): boolean => {
    const { color } = at(board, square)!;
    const [many, few] = [TIMES[attacked]!, TIMES[guarded]!];
    return many >= captures(board, square, other(color)).length && many <= bearing(board.fen, square as Square, other(color)) && few <= bearing(board.fen, square as Square, color) && few >= Math.min(1, board.attackers(square as Square, color).length);
};
/** What follows the move played: the answer to it, or the engine's line when it is the same move. */
const after = ({ own, better, answer }: Stand): readonly Move[] => [own, ...answer, ...(better[0]?.lan === own.lan ? better : [])];
/** The moves of that name: in those lines, or once the piece that has just moved is taken back. */
const named = (san: string, stand: Stand): readonly Move[] => [...after(stand), ...legal(stand.own.after).filter(({ to, captured: taken }) => taken && to === stand.own.to).flatMap((back) => legal(back.after))].filter((move) => move.san === english(san));
/** « ton fou contre un pion »: what a side wins from here, once the captures are over. */
const wins = (lots: string, stand: Stand, side: Color): boolean => [stand.own.before, ...(stand.last ? [stand.last.before] : [])].some((since) => after(stand).some((move) => {
    const [least, most] = worth(lots);
    const won = balance(move.after, side) - balance(since, side);
    return won >= least && won <= most;
}));
/** « deux pièces », « la dame »: whether they fall, or can be taken at once. */
const falls = (lots: string, stand: Stand, side: Color): boolean => {
    const taken = [...(stand.last ? [stand.last] : []), ...after(stand)].filter((move) => move.color !== side && move.captured).map((move) => move.captured!);
    const role = ROLES[lots.split(' ')[1]!];
    return /pièces/.test(lots) ? taken.filter((one) => one !== 'p').length > 1 : taken.includes(role!) || legal(stand.own.after).some((move) => move.captured === role && move.color !== side && swap(move) > 0.5);
};
/** A piece attacked where it stands, or a move or two later on one of these boards. */
function hit(name: string, moves: readonly Move[], reader: Color): boolean {
    const by = other(colorOf(name, reader));
    const attacked = (fen: string) => new Board(fen, reader).find(name).squares.some((square) => new Chess(fen).attackers(square, by).length > 0);
    return moves.flatMap(({ before, after: left }) => [before, left]).some((fen) => attacked(fen) || (turned(fen, by) ? legal(turned(fen, by)!) : []).some((move) => attacked(move.after)));
}
/** A king under fire: checks to come, or one there would be once he has been taken back. */
const hunts = (moves: readonly Move[], by: Color): boolean => moves.some((move) => move.color === by && (move.san.includes('+') || move.san.endsWith('#') || legal(move.after).some((back) => back.captured && back.to === move.to && legal(back.after).some(({ san }) => /[+#]/.test(san)))));
const mates = (fen: string | null): Move[] => (fen ? legal(fen).filter(({ san }) => san.endsWith('#')) : []);

// —— What the sentences claim ——

/** What is asked, and what to look at. */
const QUESTIONS: Wordings = [
    ['^À toi de (?:trouver|parer)$|^Que menace-t-il \\?$|^Une pièce à prendre$|^Qui passe devant \\?$', (_, { moves }) => moves.length === 0],
    // Of the board as it stands, or once he has answered.
    ['^Que veut-il \\?$', (_, { moves }) => moves.length !== 1],
    ['Que peux-tu prendre \\?', (_, { now, moves }) => moves.length === 0 && legal(now.fen).some((move) => !!move.captured && swap(move) > 0)],
    [`^Un danger pour (${PIECE})$`, ([king], { now, answers }) => roleOf(king!) === 'k' && answers.length > 0 && mates(now.fen).length > 0],
    ['^À toi de reprendre$', (_, { moves, last }) => moves.length === 0 && !!last?.captured],
    ['^Une case sûre \\?$|^Qui est en danger \\?$', (_, { moves }) => moves.length === 1],
    ['^Qui peut reprendre \\?$', (_, { moves, own }) => moves.length === 1 && !!own.captured],
    ['^Que vise-t-il \\?$|^Que défendait-(?:il|elle) \\?$|^Et derrière \\?$', (_, { moves }) => moves.length === 2],
    [`Il vient de jouer (${SAN})`, ([san], { last }) => last?.san === english(san!)],
    [`Il (?:vient de jouer|joue) (?:${SAN}) et attaque (${PIECE})`, ([name], { last, moves, now }) => now.struck(name!, (moves[1] ?? last)!.to)],
    [`(${PIECE}) attaque (${PIECE})\\. Trouve`, ([who, name], { now }) => now.struck(name!, spot(now, who!)!)],
    [`(${PIECE}) a quitté ([a-h][1-8])`, ([name, from], { own, reader }) => own.from === from && moved(own, name!, reader)],
    [`Il joue (${SAN})`, ([san], { moves, last }) => (moves.length ? moves[1] : last)?.san === english(san!)],
    [`Tu viens de prendre en ([a-h][1-8])`, ([square], { own }) => !!own.captured && own.to === square],
    [`Il vient de prendre(?: en ([a-h][1-8]))?`, ([square], { last }) => !!last?.captured && (!square || last.to === square)],
    [`(${PIECE}) est en ([a-h][1-8])`, ([name, square], { now, reader }) => isNamed(now, square, name!, reader)],
    [`Il prend (${PIECE})`, ([name], { moves, reader }) => captured(moves[1], name!, reader)],
    [`Il chasse (${PIECE})`, ([name], { moves, now }) => now.struck(name!, moves[1]!.to)],
    ['ouvre une ligne', (_, { moves }) => uncovers(moves[1]!)],
    // One piece is in danger, more than any other.
    ['Laquelle de tes pièces est en danger|Quelle pièce a-t-(?:il|elle) laissée en danger', (_, { now, reader, answers: [answer] }) => risk(now, answer!) > 0.5 && pieces(now, reader).every(({ square }) => square === answer || risk(now, square) < risk(now, answer!) - 0.3)],
    ['laissée en danger', (_, { was, now, answers: [answer], own }) => own.to !== answer && risk(was, answer!) < risk(now, answer!)],
    // Those that take, and win something; those it would cost are not among them.
    ['Laquelle de ses pièces peut (?:reprendre|l[ea] prendre)', (_, { now, own, reader, answers }) => answers.length > 0 && captures(now, own.to, other(reader)).every((move) => (answers.includes(move.from) ? swap(move) > -0.3 : swap(move) < 0.5))
        && answers.every((from) => captures(now, own.to, other(reader)).some((move) => move.from === from))],
    ['Laquelle de tes pièces peut reprendre', (_, { now, last, reader, answers }) => answers.length > 0 && captures(now, last!.to, reader).every((move) => (answers.includes(move.from) ? swap(move) > -0.3 : swap(move) < 0.5))
        && answers.every((from) => captures(now, last!.to, reader).some((move) => move.from === from))],
    ['Laquelle de ses pièces peut venir l’attaquer', (_, { now, own, answers }) => answers.length > 0 && answers.every((from) => legal(now.fen).some((move) => move.from === from && !move.captured && new Chess(move.after).attackers(own.to, move.color).includes(move.to)))],
    ['Il peut mater tout de suite', (_, { now, answers }) => [...new Set(mates(now.fen).map(({ from }) => from))].sort().join() === [...answers].sort().join()],
    ['Un de ses pions va devenir une dame', (_, { now, answers }) => legal(now.fen).some(({ from, promotion }) => promotion && from === answers[0])],
    ['C’est une finale', (_, { now }) => new Chess(now.fen).board().flat().filter((piece) => piece && !'pk'.includes(piece.type)).length <= 4],
    ['Quelles pièces attaque-t-il', (_, { moves, answers }) => answers.length === 2 && answers.every((square) => joins(moves[1]!, square))],
    [`et attaque (${PIECE})\\. Quelle pièce est juste derrière`, ([front], { moves, now, answers, reader }) => pieces(now, moves[1]!.color).some(({ square }) => through(now, front!, called(now, answers[0]!, reader), square))],
    ['Quelle pièce défendait-(?:il|elle)', (_, { was, moves, answers }) => was.attackers(answers[0] as Square, other(moves[1]!.color)).some((from) => from === moves[1]!.to || strikes(moves[1]!, from))],
    ['Une de ses pièces est bonne à prendre', (_, { now, reader, answers: [answer] }) => risk(now, answer!) > 0.5 && pieces(now, other(reader)).every(({ square, type }) => type === 'k' || square === answer || risk(now, square) < risk(now, answer!) - 0.3)],

    // A move to find.
    [`Trouve mieux que (${SAN})|Comment punit-il (${SAN})`, ([better, punished], { own }) => own.san === english((better ?? punished)!)],
    [`Il menace (${SAN})(?:, puis (${SAN}))?`, ([san, then], { now, reader }) => {
        const threat = played(now, san!, other(reader));
        return !!threat && (!then || legal(threat.after).some(({ after }) => !!play(after, [then])) || !!play(threat.after, [then]));
    }],
    ['Il menace mat', (_, { now, reader }) => mates(turned(now.fen, other(reader))).length > 0],
    [`Un de tes coups (?:attaque|gagne un temps sur) (${PIECE})`, ([name], { best, now }) => now.find(name!).squares.some((square) => strikes(best!, square))],
    ['Un de tes coups attaque deux pièces|Il y a une fourchette\\.', (_, { best }) => targets(best!).length > 1],
    ['Une case attaque deux de ses pièces', (_, { better, reader }) => better.some((move) => move.color === reader && targets(move).length > 1)],
    ['Un de tes coups ouvre la voie|Il y a une attaque à la découverte\\.|Une de tes pièces en cache une autre', (_, { best }) => uncovers(best!)],
    ['Il y a un clouage\\.|Une de ses pièces peut être clouée|Un de tes coups empêche une de ses pièces de bouger', (_, { best }) => pins(best!)],
    ['Un de tes coups menace une fourchette', (_, { best }) => legal(turned(best!.after, best!.color)!).some((move) => targets(move).length > 1)],
    ['Tu peux mater tout de suite', (_, { best }) => best!.san.endsWith('#')],
    ['Tu peux mater en (deux|trois|quatre) coups', ([many], stand) => ahead(stand).length === { deux: 3, trois: 5, quatre: 7 }[many!] && ahead(stand).at(-1)!.san.endsWith('#')],
    ['Trouve (?:le premier échec|l’échec qui fait mal)|Un échec d’abord|Commence par un échec|Regarde (?:d’abord|tous) tes échecs', (_, { best }) => /[+#]/.test(best!.san)],
    ['Une de ses pièces est en prise|Il y a quelque chose à prendre|Regarde d’abord tes prises', (_, { best }) => !!best!.captured],
    ['(Une de ses pièces|Un de ses pions) est en prise', ([kind], { best }) => !!best!.captured && isOne(kind!, best!.captured) && swap(best!) > 0.5],
    ['Trouve la bonne reprise|: reprends|Reprends\\.', (_, { best, last }) => !!best!.captured && best!.to === last!.to],
    ['(Une de ses pièces|Un de ses pions) tombe en (deux|trois|quatre) coups', ([kind, many], stand) => taken(stand).some(({ role, at }) => at === { deux: 2, trois: 4, quatre: 6 }[many!] && isOne(kind!, role))],
    ['Un (échec|coup) d’abord, et (une (?:de ses )?pièces?|un (?:de ses )?pions?) tombe(?: ensuite)?', ([first, kind], stand) => (first !== 'échec' || stand.best!.san.includes('+')) && taken(stand).some(({ role, at }) => at > 0 && isOne(kind!, role))],
    // Attacked already, or as soon as the move is played.
    ['(Une de ses pièces|Un de ses pions) n’a qu’un défenseur', ([kind], { now, best, reader }) => pieces(now, other(reader)).some(({ square, type }) => type !== 'k' && isOne(kind!, type) && now.attackers(square, other(reader)).length === 1
        && [now, ...(best ? [new Board(best.after, reader)] : [])].some((board) => board.attackers(square, reader).length > 0))],
    ['Il y a (une fourchette|une découverte|une enfilade|un clouage) à jouer, en (deux|trois) coups', ([what, many], stand) => {
        const move = ahead(stand)[{ deux: 2, trois: 4 }[many!]!];
        return !!move && ({ 'une fourchette': targets(move).length > 1, 'une découverte': uncovers(move), 'une enfilade': skewers(move), 'un clouage': pins(move) })[what!]!;
    }],
    ['(?:Fais-le disparaître|Élimine-le)\\.', (_, stand) => taken(stand).some(({ at }) => at === 2)],
    ['Il y a une enfilade\\.|Attaque celle de devant|Comment attaquer celle de devant', (_, { best }) => skewers(best!) || pins(best!)],
    // The pawn goes by itself, or another piece has to help it.
    ['Un de tes pions peut aller à dame', (_, stand) => ahead(stand).some(({ color, promotion }) => color === stand.reader && !!promotion)],
    ['Un de tes pions a la voie libre|Pousse-le', (_, stand) => stand.best!.piece === 'p' && ahead(stand).some(({ color, promotion }) => color === stand.reader && !!promotion)],
    ['Ouvre-lui la voie|Cherche ce qui arrête ton pion', (_, stand) => stand.best!.piece !== 'p' && ahead(stand).some(({ color, promotion }) => color === stand.reader && !!promotion)],

    // Where to look.
    [`C’est (${PIECE}) : (?:${HOW})`, ([name], { now, reader, answers }) => answers.some((square) => isNamed(now, square, name!, reader))],
    [`(?:Regarde|C’est) (${PIECE})(?: et (${PIECE}))? : (${HOW})`, ([name, second, how], { now, reader }) => HOWS[roleOf(name!)] === how && [name, second].every((one) => !one || now.has(one)) && (!!squareIn(name!) || now.find(name!).squares.length === 1) && colorOf(name!, reader) !== undefined],
    [`(?:Regarde (?=[^.?]+ :)|Que vise(?:nt)? )(${PIECE})`, ([name], { now, answers }) => now.find(name!).squares.some((from) => answers.some((square) => now.attackers(square as Square, at(now, from)!.color).includes(from)))],
    [`C’est une? de (tes|ses) (${NOUN})s`, ([whose, noun], { now, reader, answers }) => {
        const color = whose === 'tes' ? reader : other(reader);
        const role = ROLES[noun!]!;
        return answers.some((square) => at(now, square)?.type === role && at(now, square)?.color === color) && pieces(now, color).filter(({ type }) => type === role).length > 1;
    }],
    [`: (${HOW})\\.`, ([how], { now, answers }) => Object.values(HOWS).includes(how!) && answers.length > 0 && !!now],
    [`C’est (${PIECE})\\.`, ([name], { now, reader, answers }) => answers.some((square) => isNamed(now, square, name!, reader)) && now.find(name!).squares.length === 1],
    [`L’une des deux est (${PIECE})`, ([name], { now, reader, answers }) => answers.some((square) => isNamed(now, square, name!, reader))],
    [`C’est (${PIECE}) qui joue`, ([name], { best, reader }) => moved(best, name!, reader) && squareIn(name!) !== best!.to],
    [`La cible est (${PIECE})`, ([name], stand) => colorOf(name!, stand.reader) !== stand.reader && stand.now.find(name!).squares.some((square) => isTarget(square as Square, stand))],
    [`Ce qu’il vise : (${PIECE})`, ([name], { now, best, line, reader }) => colorOf(name!, reader) === reader && (roleOf(name!) === 'k' ? hunts([best!, ...line], other(reader))
        : now.find(name!).squares.some((square) => best!.to === square || strikes(best!, square) || line.some((move) => move.color !== reader && (move.to === square || strikes(move, square))) || line[0]?.from === square
            // A fork still to come, on this one and on another.
            || (turned(best!.after, best!.color) ? legal(turned(best!.after, best!.color)!) : []).some((move) => targets(move).includes(square) && targets(move).length > 1)))],
    [`Prolonge la ligne de (${PIECE}) à travers (${PIECE})`, ([who, front], { now, answers, reader }) => through(now, front!, called(now, answers[0]!, reader), spot(now, who!)!)],
    [`Pars de la case ([a-h][1-8]) : (qui|laquelle des tiennes) la vise`, ([square, who], { now, answers }) => answers.every((from) => now.attackers(square as Square, at(now, from)!.color).includes(from as Square)) && !!at(now, square!) && !!who],
    [`Cherche un coup à lui qui attaque (${PIECE})`, ([name], { now, own, reader }) => isNamed(now, own.to, name!, reader)],
    ['Cherche le plus avancé', (_, { now, answers: [answer] }) => {
        const { color } = at(now, answer!)!;
        const ahead = ({ square }: { square: string }) => (color === 'w' ? Number(square[1]) : 9 - Number(square[1]));
        return pieces(now, color).filter(({ type }) => type === 'p').every((pawn) => ahead(pawn) <= ahead({ square: answer! }));
    }],
    ['La pièce qui attaque peut être prise', (_, { best, now, reader }) => !!best!.captured && pieces(now, reader).some(({ square }) => now.attackers(square, other(reader)).includes(best!.to))],
    ['Reprends, mais pas avec cette pièce', (_, { best, own }) => !!own.captured && best!.to === own.to && best!.from !== own.from],
    ['Une de tes pièces doit se mettre à l’abri', (_, { best, now, own, answer, reader }) => hit(called(now, best!.from, reader), [own, ...answer.slice(0, 4)], reader)],
    ['Une de tes pièces a besoin d’un défenseur', (_, { best, now, reader }) => pieces(now, reader).some(({ square, type }) => type !== 'k' && square !== best!.from && new Board(best!.after, reader).attackers(square, reader).length > now.attackers(square, reader).length)],
    ['Une de ses lignes peut être fermée', (_, { best, reader }) => pieces(new Board(best!.after, reader), other(reader)).some(({ square, type }) => 'brq'.includes(type) && new Board(best!.after, reader).attackers(best!.to, other(reader)).includes(square))],
    ['Pense à ton roi', (_, { best }) => best!.san.startsWith('O-O')],
    ['Avec les dames en moins', (_, { best, line }) => best!.piece === 'q' && (best!.captured === 'q' || line.slice(0, 3).some((move) => move.captured === 'q'))],
    ['Un de tes coups menace mat', (_, { best, reader }) => !!turned(best!.after, reader) && mates(turned(best!.after, reader)!).length > 0],
    // The move played left him none, or left nothing to mate with; the better one does not.
    ['Laisse-lui un coup à jouer', (_, { own, best }) => new Chess(own.after).isStalemate() && legal(best!.after).length > 0],
    ['Garde de quoi faire mat', (_, { own, best }) => new Chess(own.after).isInsufficientMaterial() && !new Chess(best!.after).isInsufficientMaterial()],
    ['Le meilleur coup attaque quelque chose|Un de tes coups attaque à tour|Une de ses pièces peut être (?:attaquée|chassée)', (_, { best }) => targets(best!).length > 0],
    ['Un de tes pions peut occuper le centre', (_, { best }) => best!.piece === 'p' && /[de][45]/.test(best!.to)],
    ['Une de tes pièces attend encore de sortir', (_, { best }) => 'nb'.includes(best!.piece) && best!.from[1] === (best!.color === 'w' ? '1' : '8')],
    ['Un coup calme suffit', (_, { best }) => !best!.captured && !best!.san.includes('+')],
    ['(Une de ses pièces|Un de ses pions) n’est pas défendue?', ([kind], { now, reader }) => pieces(now, other(reader)).some(({ square, type }) => type !== 'k' && isOne(kind!, type) && !now.attackers(square, other(reader)).length)],
    ['Une de tes petites pièces en vise une grosse', (_, { best }) => !!best!.captured && PRICE[best!.piece] < PRICE[best!.captured]],
    ['Compte les attaquants et les défenseurs', (_, { best, now, reader }) => !!best!.captured && now.attackers(best!.to, reader).length > 1],
    ['Deux de ses pièces sont sur la même ligne', (_, { best, line }) => [best!, ...line].some((move) => move.color === best!.color && pins(move)) || targets(best!).length > 0],
    [`(${PIECE}) (?:manque|n’a plus) d’abri`, ([name], { now }) => roleOf(name!) === 'k' && now.has(name!)],
    ['Son roi n’a presque plus de cases', (_, { now, reader }) => (turned(now.fen, other(reader)) ? legal(turned(now.fen, other(reader))!) : []).filter(({ piece }) => piece === 'k').length <= 2],
    // Wherever it goes, it is taken; at once, or once the line has gone on.
    [`(?:Une de ses pièces|((?!Son roi)${PIECE})) n’a presque plus de cases(?:\\. (?:Enferme-l[ae]\\.|Comment l’enfermer \\?))?`, ([name], { best, line, reader }) => [best!, ...line].some((move) => move.color === reader && pieces(new Board(move.after, reader), other(reader)).some(({ square, type }) => !'pk'.includes(type)
        && (!name || roleOf(name) === type) && legal(move.after).filter(({ from }) => from === square).every(({ after: left, to }) => atRisk(left, to) > 0.5)))],

    // The rest of a combination.
    [`(${SAN}) est fort si tu as vu la suite`, ([san], { own }) => own.san === english(san!)],
    [`Et sur …?(${SAN})`, ([san], { moves }) => moves[1]?.san === english(san!)],
    [`^Et après …?(${SAN}) \\?$`, ([san], { moves }) => moves.at(-1)?.san === english(san!)],
    ['Avant de reprendre, cherche une prise qui attaque', (_, { best, moves }) => !!best!.captured && best!.to !== moves[1]!.to && targets(best!).length > 0],
];

/** What is said once a piece is touched, or the move played; or when one gives up. */
const ANSWERS: Wordings = [
    [`^(?:Oui, |C’était )(${PIECE})(?: !)?$`, ([name], { now, reader, answers, touched }) => (touched ? [touched] : answers).some((square) => isNamed(now, square, name!, reader))],
    [`^(?:Oui, |C’était )(${SAN})(?: !)?$`, ([san], { now }) => !!play(now.fen, [san!])],
    [`(${PIECE}) l’attaque`, ([who], { now, answers: [answer] }) => captures(now, answer!, at(now, spot(now, who!)!)!.color).some(({ from }) => now.find(who!).squares.includes(from))],
    [`^Une? (${NOUN}) l’attaque`, ([noun], { now, answers: [answer] }) => captures(now, answer!, other(at(now, answer!)!.color)).some(({ piece }) => piece === ROLES[noun!])],
    ['Rien ne l([ea]) défend\\.', ([gender], { now, target }) => !now.attackers(target, at(now, target)!.color).length && fits(now, target, gender === 'a')],
    [`(Il|Elle) est défendue?, mais une? (${NOUN}) vaut plus qu’une? (${NOUN})`, ([it, dear, cheap], { now, target }) => at(now, target)?.type === ROLES[dear!] && PRICE[ROLES[cheap!]!] < PRICE[ROLES[dear!]!] && fits(now, target, it === 'Elle')
        && now.attackers(target, at(now, target)!.color).length > 0 && captures(now, target, other(at(now, target)!.color)).some(({ piece }) => piece === ROLES[cheap!])],
    [`(Il|Elle) est attaquée? (${COUNT}) et défendue? (${COUNT})`, ([it, attacked, guarded], { now, target }) => counts(now, target, attacked!, guarded!) && fits(now, target, it === 'Elle')],
    [`(${PIECE}) l[ea] défendait\\. Maintenant, (${PIECE}) l[ea] prend`, ([guard, who], { was, now, own, reader, answers: [answer] }) => moved(own, guard!, reader) && was.attackers(answer as Square, reader).includes(own.from) && captures(now, answer!, other(reader)).some(({ from }) => now.find(who!).squares.includes(from))],
    [`(${PIECE}) fermait la voie\\. Maintenant, (${PIECE}) l[ea] prend`, ([shield, who], { was, now, own, reader, answers: [answer] }) => moved(own, shield!, reader) && !was.attackers(answer as Square, other(reader)).includes(spot(now, who!)!) && captures(now, answer!, other(reader)).some(({ from }) => now.find(who!).squares.includes(from))],
    [`(${PIECE}) reprend\\.`, ([who], { now, own, reader }) => !!own.captured && captures(now, own.to, other(reader)).some(({ from }) => now.find(who!).squares.includes(from))],
    [`(${PIECE}) peut l([ea]) prendre`, ([who, gender], { now, target, reader }) => captures(now, target, colorOf(who!, reader)).some(({ from }) => now.find(who!).squares.includes(from)) && fits(now, target, gender === 'a')],
    [`Tu perds (?:ton|ta) (${NOUN})(?![a-zà-ÿ])`, ([noun], { own }) => own.piece === ROLES[noun!]],
    [`Tu perds (${LOTS}(?: contre ${LOTS})?)\\.`, ([lots], stand) => wins(lots!, stand, other(stand.reader))],
    [`(${PIECE}) était seule? à l[ea] défendre : (${PIECE}) peut maintenant l[ea] prendre`, ([guard, who], { was, now, moves, reader, answers: [answer] }) => {
        const guards = was.attackers(answer as Square, reader);
        return guards.length === 1 && isNamed(was, guards[0], guard!, reader) && now.find(who!).squares.some((from) => now.attackers(answer as Square, moves[1]!.color).includes(from));
    }],
    [`Qui d’autre l[ea] défendait \\? Personne : (${PIECE}) peut maintenant l[ea] prendre`, ([who], { was, now, moves, reader, answers: [answer] }) => was.attackers(answer as Square, reader).length === 1 && now.find(who!).squares.some((from) => now.attackers(answer as Square, moves[1]!.color).includes(from))],
    [`Quand (${PIECE}) s’en va, il prend (${PIECE})`, ([front, behind], { now, reader }) => pieces(now, other(reader)).some(({ square }) => through(now, front!, behind!, square))],
    ['Deux menaces, et un seul coup pour y répondre', (_, { now, answers }) => answers.every((square) => risk(now, square) > 0)],
    [`Tu dois répondre à l’échec, et (${PIECE}) tombe`, ([name], { now, reader, answers }) => new Chess(now.fen).isCheck() && isNamed(now, answers[1], name!, reader)],
    [`C’étaient (${PIECE}) et (${PIECE})`, (names, { now, reader, answers }) => names.every((name, i) => isNamed(now, answers[i], name, reader))],
    [`(${SAN}) attaque (${PIECE}) : (?:il|elle) doit repartir`, ([san, name], { now, own, reader }) => {
        const chase = play(now.fen, [san!])?.[0];
        return !!chase && isNamed(now, own.to, name!, reader) && strikes(chase, own.to) && risk(new Board(chase.after, reader), own.to) > 0.5 && risk(new Board(chase.after, reader), chase.to) < 0.5;
    }],
    [`(${SAN}) : ton roi n’a plus une seule case`, ([san], { now }) => mates(now.fen).some((mate) => mate.san === english(san!))],
    [`Plus rien n’arrête (${PIECE}) : il fait une dame`, ([name], { now }) => now.find(name!).squares.some((square) => legal(now.fen).some(({ from, promotion, after, to }) => promotion === 'q' && from === square && atRisk(after, to) < 9))],
    [`(${PIECE}) reprend (${PIECE})\\. Sinon, il a pris (${LOTS}) pour rien`, ([who, name, lots], { now, last, reader }) => captures(now, last!.to, reader).some(({ from }) => now.find(who!).squares.includes(from)) && isNamed(now, last!.to, name!, reader) && !!last!.captured && Math.abs(worth(lots!)[0] + 0.8 - PRICE[last!.captured]) < 0.1],
    [`(${SAN}) d’abord : tu prends en attaquant (${PIECE}), et tu reprendras en ([a-h][1-8]) ensuite`, ([san, name, square], { now, reader }) => {
        const first = play(now.fen, [san!])?.[0];
        return !!first?.captured && new Board(first.after, reader).struck(name!, first.to) && legal(turned(first.after, reader)!).some(({ to, captured: taken }) => taken && to === square);
    }],
    [`(${SAN}) mate aussi, comme (${SAN})`, (sans, { now }) => sans.every((san) => mates(now.fen).some((mate) => mate.san === english(san)))],
    [`(${SAN}) est presque aussi fort\\. Le plus précis : (${SAN})`, ([san, best], { now, answer }) => !!play(now.fen, [san!]) && answer[0]?.san === english(best!)],
    [`(${SAN}) est fort aussi\\. Le plus simple : (${SAN})`, ([san, best], stand) => stand.answer[0]?.san === english(san!) && stand.best?.san === english(best!)],
];

/** Why it is not that one. */
const WRONGS: Wordings = [
    ['Touche une de (tes|ses) pièces', (_, { now, touched }) => !at(now, touched!)],
    ['Cette pièce est à (lui|toi)', ([whose], { now, touched, reader }) => (at(now, touched!)?.color === reader) === (whose === 'toi')],
    [`(${PIECE}) est en échec, oui, mais une autre pièce est visée`, ([name], { now, touched, reader, answers }) => new Chess(now.fen).isCheck() && isNamed(now, touched, name!, reader) && roleOf(name!) === 'k' && answers.some((answer) => risk(now, answer) > 0)],
    [`(${PIECE}) est en danger aussi, mais tu as plus à perdre`, (_, { now, touched, answers }) => risk(now, touched!) > 0 && answers.some((answer) => at(now, answer)!.type !== 'k' && risk(now, touched!) < risk(now, answer))],
    [`(${PIECE}) est attaquée?, mais bien défendue?`, (_, { now, touched }) => risk(now, touched!) <= 0.5 && now.attackers(touched!, other(at(now, touched!)!.color)).length > 0 && now.attackers(touched!, at(now, touched!)!.color).length > 0],
    [`Rien n’attaque (${PIECE})`, (_, { now, touched }) => !now.attackers(touched!, other(at(now, touched!)!.color)).length],
    [`Il n’attaque pas (${PIECE})`, (_, { moves, touched }) => !strikes(moves[1]!, touched!)],
    [`(${PIECE}) est devant`, (_, { moves, touched }) => strikes(moves[1]!, touched!)],
    [`(${PIECE}) est plus loin`, (_, { now, moves, touched, reader, answers: [answer] }) => pieces(now, moves[1]!.color).some(({ square }) => through(now, called(now, answer!, reader), called(now, touched!, reader), square) || between(square, answer as Square, touched!))],
    [`Regarde juste derrière (${PIECE})`, ([front], { now, moves, reader, answers: [answer] }) => pieces(now, moves[1]!.color).some(({ square }) => through(now, front!, called(now, answer!, reader), square))],
    [`(${PIECE}) n’est pas sur cette ligne`, (_, { now, moves, touched, reader, answers: [answer] }) => pieces(now, moves[1]!.color).every(({ square }) => !through(now, called(now, touched!, reader), called(now, answer!, reader), square) && !through(now, called(now, answer!, reader), called(now, touched!, reader), square))],
    [`(${PIECE}) ne défendait pas (${PIECE})`, (_, { was, moves, touched, reader }) => {
        const guard = moves[1]!.captured ? moves[1]!.to : targets(moves[1]!).find((square) => at(was, square)?.color === reader);
        return !!guard && !was.attackers(touched!, reader).includes(guard);
    }],
    ['Oui, (?:il|elle) défendait quelque chose', (_, { moves, touched }) => targets(moves[1]!).includes(touched!)],
    [`(${PIECE}) ne va pas jusqu’en ([a-h][1-8])`, ([, square], { now, touched }) => !now.attackers(square as Square, at(now, touched!)!.color).includes(touched!)],
    [`(${PIECE}) ne peut pas bouger : clouée? devant (?:ton|son) roi`, (_, { now, touched, own, last, moves }) => {
        const square = moves.length ? own.to : last!.to;
        return now.attackers(square, at(now, touched!)!.color).includes(touched!) && !captures(now, square, at(now, touched!)!.color).some(({ from }) => from === touched);
    }],
    [`(${PIECE}) pourrait, mais (?:il|elle) serait reprise?`, (_, { now, touched, own, last, moves }) => captures(now, moves.length ? own.to : last!.to, at(now, touched!)!.color).filter(({ from }) => from === touched).every((move) => swap(move) < 0.5)],
    [`(${PIECE}) ne peut pas l’attaquer tout de suite sans risque`, (_, { now, touched, own, reader }) => !legal(now.fen).some((move) => move.from === touched && !move.captured && !move.promotion && new Chess(move.after).attackers(own.to, move.color).includes(move.to)
        && risk(new Board(move.after, reader), own.to) > 0.5 && risk(new Board(move.after, reader), move.to) <= 0)],
    [`(${PIECE}) ne mate pas`, (_, { now, touched }) => !mates(now.fen).some(({ from }) => from === touched)],
    [`(${PIECE}) a encore du chemin`, (_, { now, touched }) => !legal(now.fen).some(({ from, promotion }) => from === touched && promotion)],
    ['Cherche parmi ses pions', (_, { now, touched }) => at(now, touched!)?.type !== 'p'],
    ['Un roi ne se prend pas', (_, { now, touched }) => at(now, touched!)?.type === 'k'],
    [`Tu peux prendre (${PIECE}) aussi, mais il y a mieux`, (_, { now, touched, answers: [answer] }) => risk(now, touched!) > 0 && risk(now, touched!) < risk(now, answer!)],
    [`Aucune de tes pièces n’attaque (${PIECE})`, (_, { now, touched, reader }) => !now.attackers(touched!, reader).length],
    ['Le pion ne passera pas tout seul', (_, { now, touched }) => at(now, touched!)?.type !== 'k'],
];

/** What is said of a fine move, on the board it leaves: what stood there before, what it does. */
const PRAISES: Wordings = [
    [`(${PIECE}) n’avait aucun défenseur`, ([name], { was, own, reader }) => captured(own, name!, reader) && !was.attackers(takenOn(own), other(own.color)).length],
    [`(${PIECE}) était attaquée? (${COUNT}) et défendue? (${COUNT})`, ([name, attacked, guarded], { was, own, reader }) => captured(own, name!, reader) && counts(was, own.to, attacked!, guarded!)],
    ['Tu l’as prise? : ', (_, { own }) => !!own.captured],
    [`(Deux|Trois|Quatre) attaquants sur ([a-h][1-8]), (un seul|deux|trois) défenseurs?`, ([many, square, few], { was, own }) => own.to === square && !!own.captured && was.attackers(own.to, own.color).length >= { Deux: 2, Trois: 3, Quatre: 4 }[many!]! && was.attackers(own.to, other(own.color)).length === { 'un seul': 1, deux: 2, trois: 3 }[few!]],
    [`^Deux : (${PIECE}) et (${PIECE})\\. Il n’a qu’un coup`, (names, { now, own }) => names.every((name) => now.struck(name, own.to))],
    [`(${PIECE}) (attaquait|protégeait) (${PIECE})`, ([who, does, name], { was, reader }) => (colorOf(who!, reader) === colorOf(name!, reader)) === (does === 'protégeait') && was.find(who!).squares.some((from) => was.find(name!).squares.some((square) => was.attackers(square, at(was, from)!.color).includes(from)))],
    [`Même défendue?, une? (${NOUN}) vaut plus qu’une? (${NOUN})`, ([dear, cheap], { own }) => own.captured === ROLES[dear!] && own.piece === ROLES[cheap!] && PRICE[own.piece] < PRICE[own.captured!]],
    [`Il a pris (${PIECE}) avec (${PIECE})\\. Tu reprends`, ([name, who], { last, own, reader }) => captured(last, name!, reader) && moved(last, who!, reader) && !!own.captured && own.to === last!.to],
    [`: il perd (${LOTS}(?: contre ${LOTS})?)\\.`, ([lots], stand) => wins(lots!, stand, stand.reader)],
    ['Sa prise ne tenait pas', (_, { last, own }) => !!last?.captured && own.to === last.to && !!own.captured],
    [`(${PIECE}) n’a plus de défenseur`, ([name], { now, reader }) => now.find(name!).squares.some((square) => !now.attackers(square, colorOf(name!, reader)).length)],
    [`(${PIECE}) donne échec et attaque (${PIECE})`, ([, name], { own }) => own.san.includes('+') && new Board(own.after, own.color).struck(name!, own.to)],
    [`(${PIECE}) attaque (${PIECE})(?: et (${PIECE}))?`, ([who, name, second], { now }) => [name, second].every((one) => !one || now.find(who!).squares.some((from) => now.struck(one, from)))],
    [`(${PIECE}) attaque (${PIECE}), et (${PIECE}) est juste derrière`, ([who, front, behind], { now }) => now.find(who!).squares.some((from) => through(now, front!, behind!, from))],
    [`(${PIECE}) n’a plus une seule case sûre`, ([name], { now, reader }) => now.find(name!).squares.some((square) => legal(turned(now.fen, colorOf(name!, reader)) ?? now.fen).filter(({ from }) => from === square).every((move) => (move.captured ? swap(move) < 0 : atRisk(move.after, move.to) > 0)))],
    [`(${PIECE}), qui doit fuir : un coup de gagné`, ([name], { now }) => now.find(name!).squares.some((square) => risk(now, square) > 0.5)],
    [`(${PIECE}), qui vaut plus cher`, ([name], { own }) => PRICE[roleOf(name!)] > PRICE[own.piece]],
    [`(${PIECE}), que rien ne défend`, ([name], { now, reader }) => now.find(name!).squares.some((square) => !now.attackers(square, colorOf(name!, reader)).length)],
    [`Échec et mat : (${PIECE}) n’a plus`, ([king], stand) => stand.own.san.endsWith('#') && roleOf(king!) === 'k' && !ours(king!, stand)],
    ['Un échec d’abord : il doit y répondre', (_, { own }) => own.san.includes('+')],
    [`et (${PIECE}) tombe ensuite`, ([name], stand) => stand.now.has(name!) && after(stand).some((move) => move.color === stand.reader && move.captured === roleOf(name!))],
    [`(Deux|Trois|Quatre) attaquants, (un seul|deux|trois) défenseurs? : (${SAN}) gagne`, ([many, few, san], { was, own }) => own.san === english(san!) && was.attackers(own.to, own.color).length >= { Deux: 2, Trois: 3, Quatre: 4 }[many!]! && was.attackers(own.to, other(own.color)).length === { 'un seul': 1, deux: 2, trois: 3 }[few!]],
    [`(${SAN}) gagne (${LOTS}(?: contre ${LOTS})?)\\.`, ([san, lots], stand) => stand.own.san === english(san!) && wins(lots!, stand, stand.reader)],
    [`Il reprend mal : …?(${SAN}) ne laisse qu’un défenseur à ([a-h][1-8])\\. …?(${SAN}) tenait tout`, ([bad, square, good], { last, was, own }) => last?.san === english(bad!) && own.to === square && was.attackers(own.to, last!.color).length === 1 && new Board(play(last!.before, [good!])![0]!.after, 'w').attackers(own.to, last!.color).length > 1],

    // What it threatens.
    [`[Tt]u menaces de prendre (${PIECE})(, qui n’est pas défendue?)? \\((${SAN})\\)`, ([name, alone, san], { now, reader }) => {
        const taking = played(now, san!, reader);
        return captured(taking, name!, reader) && swap(taking!) > 0 && (!alone || !new Board(taking!.before, reader).attackers(taking!.to, other(reader)).length);
    }],
    [`[Tt]u menaces de faire une dame \\((${SAN})\\)`, ([san], { now, reader }) => !!played(now, san!, reader)?.promotion],
    [`[Tt]u menaces (${SAN})`, ([san], { now, reader }) => !!played(now, san!, reader)],

    // A threat answered.
    [`(${PIECE}) l[ea] défend\\.`, ([who], { now, own, reader }) => moved(own, who!, reader) && pieces(now, reader).some(({ square }) => now.attackers(square, reader).includes(own.to))],
    [`(${PIECE}) se met à l’abri( avec échec)?`, ([who, check], { own, now, reader }) => moved(own, who!, reader) && risk(now, own.to) <= 1.5 && (!check || own.san.includes('+'))],
    [`(${PIECE}) lui barre la route`, ([who], { own, now, reader }) => moved(own, who!, reader) && pieces(now, other(reader)).some(({ square, type }) => 'brq'.includes(type) && now.attackers(own.to, other(reader)).includes(square))],
    [`(${SAN}) donne échec : il doit d’abord y répondre`, ([san], { own }) => own.san === english(san!) && own.san.includes('+')],
    [`Maintenant, (?:sur|s’il joue) (${SAN}), (${SAN}) (?:reprend|prend cette dame)`, ([on, back], { now }) => {
        const line = play(now.fen, [on!, back!]);
        return !!line?.[1]!.captured && line[1]!.to === line[0]!.to;
    }],
    [`(${PIECE}) allait devenir une dame`, ([name], { was, reader }) => was.find(name!).squares.some((square) => legal(turned(was.fen, colorOf(name!, reader)) ?? was.fen).some(({ from, promotion }) => promotion === 'q' && from === square))],

    // The blow by its name, as the bubble has it (facts.ts reads the others).
    [`(${SAN})(?:, puis (${SAN}))* : c’est (?:mat|le mat)`, ([first], stand) => stand.own.san === english(first!) && after(stand).some(({ san }) => san.endsWith('#'))],
    [`(${SAN}) d’abord ; (?:sur|s’il joue) (${SAN}), (${SAN}) attaque (${PIECE}) et (${PIECE})`, ([first, answer, then, ...names], { own, now, reader }) => {
        const blow = play(now.fen, [answer!, then!])?.[1];
        return own.san === english(first!) && !!blow && names.every((name) => new Board(blow.after, reader).struck(name, blow.to));
    }],
    [`(${SAN}) d’abord, puis (${SAN}) prend (${PIECE})`, ([first, then, name], stand) => stand.own.san === english(first!) && after(stand).some((move) => move.san === english(then!) && captured(move, name!, stand.reader))],
    [`(${SAN}) d’abord : s’il reprend \\((${SAN})\\), (${SAN}) prend (${PIECE})`, ([first, back, then, name], { own, now, reader }) => {
        const line = play(now.fen, [back!, then!]);
        return own.san === english(first!) && !!line?.[1] && line[0]!.to === own.to && captured(line[1], name!, reader);
    }],
    [`(${SAN}) : (${PIECE}) s’écarte`, ([san, who], { own, reader }) => own.san === english(san!) && moved(own, who!, reader) && uncovers(own)],
    [`(${PIECE}) vise (${PIECE})(?:, avec (${PIECE}) juste derrière)?`, ([who, name, behind], { now }) => now.find(who!).squares.some((from) => now.struck(name!, from) && (!behind || through(now, name!, behind, from)))],
    [`(${PIECE}) donne échec`, ([who], { now, reader }) => now.find(who!).squares.some((from) => pieces(now, other(reader)).some(({ type, square }) => type === 'k' && now.attackers(square, reader).includes(from)))],
    [`(${PIECE}) s’écarte`, ([who], { own, reader }) => moved(own, who!, reader)],
    [`(${SAN}), et (?:s’il reprend|si tu reprends) \\((${SAN})\\), (${SAN})`, ([first, ...rest], { own, now }) => own.san === english(first!) && !!play(now.fen, rest)],
    [`et il attaque (${PIECE})`, ([name], { own, reader }) => new Board(own.after, reader).struck(name!, own.to)],
    [`(${SAN}) menace (${SAN}), une fourchette sur (${PIECE}) et (${PIECE})`, ([first, then, ...names], { own, now, reader }) => {
        const blow = played(now, then!, reader);
        return own.san === english(first!) && !!blow && names.every((name) => new Board(blow.after, reader).struck(name, blow.to));
    }],
    [`(${SAN}) attaque (${PIECE}|ses pions [a-h][1-8] et [a-h][1-8])(?: et (${PIECE}))?`, ([san, name, second], stand) => named(san!, stand)
        .some((move) => name !== second && (!second || !sameSpot(new Board(move.after, stand.reader), name!, second)) && [name, second].every((one) => !one || (/^ses/.test(one) ? [...one.matchAll(/[a-h][1-8]/g)].every(([square]) => joins(move, square)) : new Board(move.after, stand.reader).struck(one, move.to))))],
    [`(${PIECE}), qui n’a aucune fuite`, ([name], { now, line, reader }) => [now, ...line.map(({ after }) => new Board(after, reader))].some((board) => board.find(name!).squares.some((square) => risk(board, square) > 0.5))],
    [`(${SAN}) chasse (${PIECE}), puis`, ([san, name], { own, reader }) => own.san === english(san!) && new Board(own.after, reader).struck(name!, own.to)],
    [`Tu gagnes (${LOTS}(?: contre ${LOTS})?)\\.`, ([lots], stand) => wins(lots!, stand, stand.reader)],
    ['Il doit s’en occuper tout de suite', (_, { now, own }) => targets(own).some((square) => risk(now, square) > 0.5)],
    [`et s’il reprend \\((${SAN})\\), (${SAN})`, (sans, { now }) => !!play(now.fen, sans)],
    [`(${PIECE}) protégeait (?:${PIECE})\\. S’il reprend \\((${SAN})\\), (${SAN}) prend (${PIECE})`, ([guard, ...rest], { own, now, reader }) => captured(own, guard!, reader) && captured(play(now.fen, rest.slice(0, 2))?.[1], rest[2]!, reader)],
    [`(${SAN})(?:, puis (${SAN}))+ : (${PIECE}) n’a plus d’abri`, ([, , king], { own, line }) => roleOf(king!) === 'k' && [own, ...line].filter(({ san, color }) => color === own.color && san.includes('+')).length > 0],
    [`(${PIECE}) n’a plus d’abri, sous les échecs`, ([king], stand) => roleOf(king!) === 'k' && !ours(king!, stand) && hunts(after(stand), stand.reader)],
    [`(${PIECE}) est resté au centre`, ([king], { now, reader }) => colorOf(king!, reader) !== reader && now.find(king!).squares.some((square) => /[c-f]/.test(square[0]!))],
];

/** The moves a title is about: the player's own, the one he missed, or those of the opponent after a mistake. */
const strikers = (stand: Stand): readonly Move[] => (stand.kind === 'fine' ? after(stand).filter(({ color }) => color === stand.own.color) : stand.kind === 'chance' ? stand.better.filter(({ color }) => color === stand.own.color) : [...stand.answer, ...legal(stand.was.fen.replace(/ [wb] /, (turn) => (turn === ' w ' ? ' b ' : ' w ')).replace(/ \S+ (\d+ \d+)$/, ' - $1'))].filter(({ color }) => color !== stand.own.color));

const ours = (name: string, { reader }: Stand): boolean => colorOf(name, reader) === reader;
/** The piece his answer goes after, at once or with his next move. */
const chased = (name: string, { answer, reader }: Stand): boolean => colorOf(name, reader) === reader && [answer[0], answer[2]].some((move) => !!move && new Board(move.after, reader).find(name).squares.some((square) => joins(move, square)));
/** A king under fire: his own after a mistake, the other one otherwise. */
const hunted = (name: string, stand: Stand): boolean => {
    const { kind, reader, answer, last, own, better } = stand;
    if (roleOf(name) !== 'k' || ours(name, stand) !== (kind === 'fault')) return false;
    return kind === 'fault' ? hunts([...answer, ...(last ? [last] : [])], other(reader)) : hunts([own, ...answer, ...(kind === 'chance' ? better : [])], reader);
};

/** The titles that name a piece, a move or a number; the others are the names of what the answers show (beats.ts). */
const TITLES: Wordings = [
    [`^Trouve mieux que (${SAN})$`, ([san], { own }) => own.san === english(san!)],
    [`^…?(${SAN}) lâche (?:l[ea] (${NOUN})|([a-h][1-8]))$`, ([san, noun, square], stand) => stand.last?.san === english(san!) && after(stand).some((move) => move.color === stand.own.color && !!move.captured && (square ? move.to === square : move.captured === ROLES[noun!]))],
    // Véra asks what a move cost, and gives nothing away.
    [`^Que (?:coûte|lâche) …?(${SAN}) \\?$`, ([san], stand) => (stand.kind === 'fine' ? stand.last : stand.own)?.san === english(san!) && (stand.kind === 'fine' ? after(stand) : stand.answer).some((move) => !!move.captured && move.color === (stand.kind === 'fine' ? stand.reader : other(stand.reader)))],
    [`^Et après (${SAN}) \\?$`, ([san], { best, own, kind }) => (kind === 'fine' ? own : best)?.san === english(san!)],
    [`^Où est (${PIECE}) \\?$`, ([king], stand) => stand.own.san.startsWith('O-O') || hunted(king!, stand)],
    [`^Qui défend (${PIECE}) \\?$`, ([name], stand) => ours(name!, stand) && hit(name!, [stand.own, ...stand.answer], stand.reader)],
    [`^Qui défend ce(?:tte)? (${NOUN}) \\?$`, ([noun], stand) => strikers(stand).some(({ captured: taken }) => taken === ROLES[noun!])],
    [`^…?(${SAN}) permet le mat$`, ([san], stand) => stand.last?.san === english(san!) && after(stand).some((move) => move.san.endsWith('#'))],
    [`^(Deux|Trois|Quatre) contre (un|deux|trois)$`, ([many, few], { was, own }) => was.attackers(own.to, own.color).length >= { Deux: 2, Trois: 3, Quatre: 4 }[many!]! && was.attackers(own.to, other(own.color)).length === { un: 1, deux: 2, trois: 3 }[few!]],
    ['^Rien ne l([ea]) défendait$', ([gender], { was, own }) => !!own.captured && !was.attackers(takenOn(own), other(own.color)).length && (gender === 'a') === 'rq'.includes(own.captured)],
    ['^Le petit prend le gros$', (_, { own }) => !!own.captured && PRICE[own.piece] < PRICE[own.captured]],
    ['^Il avait mal compté$', (_, { last, own }) => !!last?.captured && !!own.captured && own.to === last.to],
    ['^Échec et mat$', (_, { own }) => own.san.endsWith('#')],
    ['^Le mat arrive$', (_, stand) => !stand.own.san.endsWith('#') && after(stand).some(({ san }) => san.endsWith('#'))],
    ['^(?:Le clouage|Il ne peut plus bouger|Clouée? sur place)$', (_, { own }) => pins(own)],
    ['^(?:La fourchette|Deux cibles d’un coup|Une fourchette (?:à jouer|à voir)|Un double danger)$', (_, stand) => strikers(stand).some((move) => targets(move).length > 1 || legal(turned(move.after, move.color) ?? move.before).some((next) => targets(next).length > 1))],
    ['^(?:Attaque à la découverte|(?:L’|Une )attaque cachée|Une découverte (?:à jouer|à voir)|Un danger caché)$', (_, stand) => strikers(stand).some((move) => uncovers(move))],
    [`^Une? (${NOUN}) à prendre$`, ([noun], { best }) => !!best && best.captured === ROLES[noun!] && swap(best) > 0.5],
    [`^Une? (${NOUN}) à reprendre$`, ([noun], { best, last }) => !!best && best.captured === ROLES[noun!] && !!last?.captured && best.to === last.to],
    [`^Une? (${NOUN}) à attaquer$`, ([noun], { best, was }) => pieces(was, other(best!.color)).some(({ type, square }) => type === ROLES[noun!] && strikes(best!, square))],
    [`^(${PIECE}) est (?:à prendre|en prise)$`, ([name], { own, now, reader }) => isNamed(now, own.to, name!, reader) && risk(now, own.to) > 0.5],
    [`^(${PIECE}) reste attaquée?$`, ([name], { was }) => was.find(name!).squares.some((square) => risk(was, square) > 0.5)],
    [`^(${PIECE}) est attaquée?$`, ([name], { own, answer, reader }) => hit(name!, [own, ...answer], reader)],
    [`^Un danger pour (${PIECE})$`, ([name], stand) => (roleOf(name!) === 'k' && hunted(name!, stand)) || (ours(name!, stand) && hit(name!, [stand.own, ...stand.answer.slice(0, 1)], stand.reader))],
    [`^(${PIECE}) est prise?$`, ([name], stand) => after(stand).some((move) => captured(move, name!, stand.reader)) || captured(stand.last, name!, stand.reader)],
    [`^(${PIECE}) est (?:perdue?|enfermée?)$`, ([name], stand) => ours(name!, stand) === (stand.kind === 'fault') && hit(name!, [stand.own, ...stand.answer], stand.reader)],
    [`^(${PIECE}) (?:sans abri|au grand air|est à découvert)$`, ([name], stand) => hunted(name!, stand)],
    [`^(${SAN}) ne pare rien$`, ([san], { own }) => own.san === english(san!)],
    [`^…?(${SAN}) perd ((?:une?|la|deux) (?:${NOUN}|pièces))$`, ([san, lots], stand) => {
        const theirs = stand.kind === 'fine';
        return (theirs ? stand.last?.san : stand.own.san) === english(san!) && falls(lots!, stand, theirs ? other(stand.reader) : stand.reader);
    }],
    [`^(${SAN})(?:, et mat|, la fourchette|, l’enfilade| gagne| attaque| cloue| découvre| menace| ouvre| casse| enferme| d’abord)`, ([san], { best, line }) => [best, ...line].some((move) => move?.san.replace(/[+#]$/, '') === english(san!).replace(/[+#]$/, ''))],
    [`^(${SAN}) gagne un temps$`, (_, { best }) => targets(best!).length > 0],
    [`^${SAN} gagne ((?:une?|la) (?:${NOUN}))$`, ([lot], { best }) => best?.captured === ROLES[lot!.split(' ')[1]!]],
    [`^${SAN} (?:attaque|cloue|enferme) l[ea] (${NOUN})$`, ([noun], { best, line }) => [best!, ...line].some((move) => pieces(new Board(move.after, 'w'), other(best!.color)).some(({ type, square }) => type === ROLES[noun!] && strikes(move, square)))],
    [`^${SAN} découvre l[ea] (${NOUN})$`, ([noun], { best }) => targets(best!).some((square) => new Board(best!.after, 'w').attackers(square, best!.color).some((from) => from !== best!.to && new Chess(best!.after).get(from)?.type === ROLES[noun!]))],
    ['^Il mate en un coup$', (_, { now }) => mates(now.fen).length > 0],
    ['^[Ss]on pion va à dame$', (_, { answer, reader }) => answer.some(({ color, promotion }) => color !== reader && !!promotion)],
    [`^Il menaçait (${PIECE})$`, ([name], { was }) => was.has(name!)],
    [`^Il (?:attaque|chasse) (${PIECE})$`, ([name], stand) => chased(name!, stand)],

    // What to play instead.
    [`^(?:Attaque|Chasse|Cloue|Enferme) (${PIECE})$`, ([name], { best, line, reader }) => [best, line[1]].some((move) => move?.color === reader && new Board(move.after, reader).find(name!).squares.some((square) => strikes(move, square)))],
    ['^Attaque deux pièces$|^Joue la fourchette$', (_, { best, line }) => [best!, ...line].some((move) => move.color === best!.color && targets(move).length > 1)],
    [`^Prends (${PIECE})$`, ([name], { best, reader }) => captured(best, name!, reader)],
    [`^Reprends (${PIECE})$`, ([name], { best, last, reader }) => captured(best, name!, reader) && best!.to === last?.to],
    [`^Reprends avec (${PIECE})$`, ([name], { best, reader }) => moved(best, name!, reader) && !!best!.captured],
    ['^Reprends$', (_, { best, last }) => !!best?.captured && best.to === last?.to],
    ['^Laisse (?:ce|cette) (.+)$', ([noun], { own }) => own.captured === ROLES[noun!]],
    [`^Laisse (${PIECE}) en ([a-h][1-8])$`, ([name, square], { own, reader }) => moved(own, name!, reader) && own.from === square],
    [`^Garde (${PIECE}) à l’abri$`, ([name], { own, reader }) => moved(own, name!, reader)],
    [`^Garde une case à (${PIECE})$`, ([name], { was }) => was.has(name!)],
    [`^Sauve d’abord (${PIECE})$`, ([name], { best, was, reader }) => moved(best, name!, reader) && was.attackers(best!.from, other(reader)).length > 0],
    [`^Défends (${PIECE})$`, ([name], { best, was, reader }) => was.find(name!).squares.some((square) => bearing(best!.after, square, reader) > bearing(best!.before, square, reader))],
    [`^Mets (${PIECE}) à l’abri$`, ([name], { best, own, answer, reader }) => colorOf(name!, reader) === reader && (roleOf(name!) === 'k' ? best!.san.startsWith('O-O') : moved(best, name!, reader) && hit(name!, [own, ...answer], reader))],
    [`^Protège (${PIECE})$`, ([name], stand) => ours(name!, stand) && stand.was.has(name!)],
    [`^Ouvre la voie à (${PIECE})$`, ([name], { better, reader }) => better.some((move) => move.color === reader && uncovers(move) && moved({ ...move, piece: roleOf(name!), from: spot(new Board(move.after, reader), name!)! } as Move, name!, reader))],
    [`^Poursuis (${PIECE})$`, ([name], { better, reader }) => roleOf(name!) === 'k' && colorOf(name!, reader) !== reader && hunts(better, reader)],
    ['^Prends l’attaquant$', (_, { best, was, reader }) => !!best?.captured && pieces(was, reader).some(({ square }) => was.attackers(square, other(reader)).includes(best.to))],
    ['^Donne le mat$', (_, { best, line }) => !!best && [best, ...line].some(({ san }) => san.endsWith('#'))],
    ['^Un échec d’abord$', (_, { best, own, kind }) => !!(kind === 'fine' ? own : best)?.san.includes('+')],
    ['^Échange les dames$', (_, { best, line }) => best?.piece === 'q' && [best, ...line.slice(0, 2)].some((move) => move.captured === 'q')],
];

/** Said for any board: what to do, not what is there. */
const GENERAL = new RegExp(`^(?:${[
    'Touche-l[ea]', 'Touche les deux', 'Laquelle \\?', 'Lequel \\?', 'Cherche encore', 'Trouve-l[ea]', 'Trouve l[ea] (?:parade|premier(?: coup)?|percée)', 'Trouve comment', 'Quel échec \\?', 'Joue ton coup sur l’échiquier', 'Prends-l[ea]', 'Élimine-le', 'Fais-le disparaître',
    'Mets-toi à sa place : joue son coup sur l’échiquier', 'Pousse-le', 'Attaque celle de devant', 'Casse son abri', 'Cherche le coup après lequel son idée ne marche plus', 'Regarde ses échecs, puis ses prises', 'C’est celui-ci',
    'En finale, il ne risque plus le mat : il devient une pièce forte', 'C’est ton roi', 'Regarde les cases autour de ton roi : qui peut y donner échec \\?', 'Il ouvre la route au pion et repousse le sien', 'Le pion suit', 'Bien vu !',
    'Cherche parmi l?es (?:tiennes|siennes)', 'Regarde plus loin sur la même ligne', 'Regarde autour de ton roi', 'Qui peut l’accompagner \\?', 'Avec laquelle de ses pièces \\?', 'Oui, (?:les deux|ce pion) !', 'C’était ce pion', 'Deux cibles à la fois',
    'Quelle pièce doit avancer la première \\?',
].join('|')})\\.?$`);

// —— The whole ——

const sentences = (text: string): string[] => text.split(/(?<=[.!?]) (?=[^:!?])/);

/** The wordings, compiled once. */
const compiled = new Map<string, RegExp>();
function matches(text: string, wording: string): IterableIterator<RegExpExecArray> {
    if (!compiled.has(wording)) compiled.set(wording, new RegExp(wording, 'g'));
    return text.matchAll(compiled.get(wording)!);
}

/** Reads a text on its board: what it claims, what it names, what it draws. */
function read(html: string, wordings: Wordings, stand: Stand, where: string, verdict: Verdict, shapes: readonly InsightShape[] = []): void {
    const wrong = (what: string) => verdict.faults.push(`${where} « ${text} » : ${what}`);
    // « à son tour » is no rook.
    const text = stated(plain(html).replace(/[\u00a0\u202f]/g, ' ')).replace(/ à (?:son|ton) tour\b/g, ' à tour');
    const claims = wordings.flatMap(([wording, holds]) => [...matches(text, wording)].map((match) => {
        let right = false;
        try {
            right = holds(match.slice(1), stand);
        } catch (error) {
            wrong(`« ${match[0]} » ne se vérifie pas (${(error as Error).message})`);
        }
        return { start: match.index, end: match.index + match[0].length, whole: match[0], right };
    }));
    for (const { whole, right } of claims) if (!right) wrong(`« ${whole} » ne se voit pas sur l’échiquier`);
    verdict.read += claims.length;
    const { own, last, line, reader } = stand;
    const boards = [stand.now, stand.was, ...[own, ...(last ? [last] : []), ...line].flatMap(({ before, after }) => [new Board(before, reader), new Board(after, reader)])];
    for (const [name] of text.matchAll(new RegExp(PIECE, 'g'))) if (!(squareIn(name) ? boards.slice(0, 4) : boards).some((board) => board.has(name))) wrong(`pas de « ${name} » sur l’échiquier`);
    let start = 0;
    for (const sentence of sentences(text)) {
        const [first, end] = [text.indexOf(sentence, start), text.indexOf(sentence, start) + sentence.length];
        if (sentence && !GENERAL.test(sentence) && !claims.some((claim) => claim.start < end && claim.end > first)) verdict.unread.push(sentence);
        start = end;
    }
    if (sentences(text).some((sentence) => sentence.length > 130) || /\bundefined\b|\bnull\b|NaN|\*|  /.test(text)) wrong('à revoir');
    if (shapes.length) for (const fault of misdrawn({ text: html, shapes }, stand.now.fen, () => true)) wrong(fault);
}

/** Once the move is played, as the player has the board and the lines around it. */
function standAt({ index, kind }: Pick<Moment, 'index' | 'kind'>, plies: readonly StoryPly[], reader: Color): Stand {
    const [ply, previous] = [plies[index]!, plies[index - 1]];
    const own = follow(ply.fen, [ply.uci])[0]!;
    const last = previous ? follow(previous.fen, [previous.uci])[0] ?? null : null;
    const [better, answer] = [follow(ply.fen, ply.evidence?.best?.moves), follow(own.after, ply.evidence?.reply?.moves)];
    return { kind, now: new Board(own.after, reader), was: new Board(ply.fen, reader), moves: [own], last, own, reader, answers: [], target: own.to, best: better[0] ?? null, line: answer, better, answer };
}

/** A stop, watched by the player: the card and its titles, the question, all he may answer, what he is told. */
export function judgeStop(moment: Moment, plies: readonly StoryPly[], reader: Color): Verdict {
    const verdict: Verdict = { faults: [], read: 0, unread: [] };
    const played = standAt(moment, plies, reader);
    const { own, better } = played;
    const missed: Stand = { ...played, now: played.was, moves: [], line: better.slice(1) };
    if (own.color !== reader) verdict.faults.push('un coup de l’autre camp');

    const lesson = moment.kind === 'chance' ? missed : played;
    read(moment.teaser, TITLES, lesson, 'titre', verdict);
    read(moment.lesson, TITLES, lesson, 'leçon', verdict);
    if (moment.remedy) read(moment.remedy, TITLES, missed, 'à jouer', verdict);
    if (moment.praise) readPraise(moment.praise.text, played, verdict, moment.praise.shapes);
    // A name is a name: only the titles about a piece or a move are read.
    verdict.unread = verdict.unread.filter((sentence) => new RegExp(`${PIECE}|${SAN}`).test(sentence));
    if (/\b[a-h][1-8]\b/.test(moment.rule) || !/[.?]$/.test(moment.rule)) verdict.faults.push(`règle « ${moment.rule} » : pas pour toutes les parties`);
    if (moment.kind !== 'fine' && better[0] && names(moment.teaser, better[0])) verdict.faults.push(`« ${moment.teaser} » donne la réponse`);
    if (moment.quiz) judgeQuiz(moment.quiz, played, 2, verdict);
    return verdict;
}

/** The same mistake asked again, in place of its stop's own question (Again.ts). @param hints how many there are to be */
export function judgeQuestion(quiz: Quiz, at: Pick<Moment, 'index' | 'kind'>, plies: readonly StoryPly[], reader: Color, hints: number): Verdict {
    const verdict: Verdict = { faults: [], read: 0, unread: [] };
    judgeQuiz(quiz, standAt(at, plies, reader), hints, verdict);
    return verdict;
}

/** Help with a move to find where nobody has played yet: a puzzle (PuzzleCoach.ts). @param moves the opponent's move, then the solution */
export function judgeHints(hints: readonly Hint[], fen: string, moves: readonly string[], at: number): Verdict {
    const verdict: Verdict = { faults: [], read: 0, unread: [] };
    const line = follow(fen, moves);
    const [last, best] = [line[at - 1]!, line[at]!];
    const now = new Board(best.before, best.color);
    const stand: Stand = { kind: 'chance', now, was: now, moves: [], last, own: best, reader: best.color, answers: [best.lan], target: best.to, best, line: line.slice(at + 1), better: line.slice(at), answer: [] };
    judgeHelp(hints, stand, verdict);
    return verdict;
}

/** Where to look, one step at a time: true, on a piece that is there, and never the answer. */
function judgeHelp(hints: readonly Hint[], stand: Stand, verdict: Verdict, gives = stand.best): void {
    for (const { text, marks } of hints) {
        read(text, QUESTIONS, stand, 'indice', verdict);
        if (marks.some((square) => !at(stand.now, square))) verdict.faults.push(`« ${text} » éclaire une case vide`);
        if (gives && names(text, gives)) verdict.faults.push(`« ${text} » donne la réponse`);
    }
}

/** What a move that is not the one has right all the same: the piece it takes, or that it is a check, a capture. */
const HALVES: ReadonlyArray<readonly [string, (move: Move, best: Move) => boolean]> = [
    ['La bonne cible, mais pas avec cette pièce.', (move, best) => sameTarget(move, best)],
    ['Un échec, oui, mais pas celui-là.', (move, best) => !sameTarget(move, best) && isCheck(move) && isCheck(best)],
    ['Une prise, oui, mais pas celle-là.', (move, best) => !sameTarget(move, best) && !!move.captured && !!best.captured],
];
const isCheck = ({ san }: Move): boolean => /[+#]/.test(san);
const sameTarget = (move: Move, best: Move): boolean => !!move.captured && !!best.captured && move.to === best.to;

const LETTER: Readonly<Record<string, string>> = { N: 'C', B: 'F', R: 'T', Q: 'D', K: 'R' };
const frenchSan = ({ san }: Move): string => san.replace(/[NBRQK]/g, (letter) => LETTER[letter]!);
/** Whether a text gives a move away. */
const names = (text: string, move: Move): boolean => [...plain(text).matchAll(new RegExp(SAN, 'g'))].some(([san]) => san.replace(/[+#]$/, '') === frenchSan(move).replace(/[+#]$/, ''));

/** What it says of a threat is read on the board the threat would leave. */
function readPraise(html: string, stand: Stand, verdict: Verdict, shapes: readonly InsightShape[]): void {
    const [, said, threat, rest] = stated(plain(html)).match(new RegExp(`^(.*[Tt]u menaces (?:mat )?\\(?(${SAN})\\)?\\.) (.+)$`)) ?? [];
    const next = threat && played(stand.now, threat, stand.reader);
    if (!said || !next || !rest) return read(html, PRAISES, stand, 'éloge', verdict, shapes);
    read(said, PRAISES, stand, 'éloge', verdict);
    read(rest, PRAISES, { ...stand, now: new Board(next.after, stand.reader), was: stand.now, own: next, answer: [], better: [], line: [] }, 'éloge', verdict);
}

function judgeQuiz(quiz: Quiz, played: Stand, hints: number, verdict: Verdict): void {
    const { own, last, reader, better, answer } = played;
    const wrong = (what: string) => verdict.faults.push(`« ${quiz.title} » : ${what}`);
    const moves = follow(own.before, quiz.after);
    if (moves.length !== quiz.after.length || (moves[0] && moves[0].lan !== own.lan) || (moves[1] && moves[1].lan !== answer[0]?.lan)) return void wrong('la question se pose sur un échiquier qui n’est pas celui de la partie');
    const now = new Board(moves.at(-1)?.after ?? own.before, reader);
    // How the engine goes on from that board: what the player should have done, or the answer to what he did.
    const ahead = moves.length ? answer.slice(moves.length - 1) : better;
    const touches = quiz.does === 'touch';
    const target = quiz.side !== reader ? own.to : /reprendre/.test(quiz.title) ? last!.to : quiz.answers[0]!;
    const stand: Stand = { ...played, now, was: new Board(moves.at(-1)?.before ?? own.before, reader), moves, answers: quiz.answers, target: (moves.length || quiz.side === reader ? target : quiz.answers[0]!) as Square, best: (touches ? null : follow(now.fen, [quiz.answers[0]!])[0]) ?? ahead[0] ?? null, line: ahead.slice(touches ? 0 : 1) };

    const { answers } = quiz;
    if (!answers.length || new Set(answers).size < answers.length) wrong('sans réponse, ou deux fois la même');
    if (touches && answers.some((square) => at(now, square)?.color !== quiz.side)) wrong('une réponse qui n’est pas une pièce de ce camp');
    if (!touches && (new Chess(now.fen).turn() !== quiz.side || answers.some((lan) => !legal(now.fen).some((move) => move.lan === lan)))) wrong('une réponse qui ne se joue pas');
    if (!touches && !answers.includes(ahead[0]?.lan ?? '')) wrong(`${ahead[0]?.san}, le coup du moteur, serait refusé`);

    read(quiz.title, QUESTIONS, stand, 'question', verdict);
    read(quiz.text, QUESTIONS, stand, 'question', verdict);
    judgeHelp(quiz.hints, stand, verdict, touches ? null : ahead[0] ?? null);
    if (quiz.hints.length !== hints) wrong(`${quiz.hints.length} indices`);

    for (const found of [null, ...answers]) {
        const { title, text, shapes } = quiz.tell(found);
        if (!title !== !text || (!text && !quiz.shown)) wrong('une réponse sans un mot');
        const told: Stand = { ...stand, ...(touches && found ? { touched: found as Square } : {}) };
        if (title) read(title, ANSWERS, told, 'réponse', verdict);
        if (text) read(text, [...ANSWERS, ...QUESTIONS], told, 'réponse', verdict, shapes);
    }
    if (touches) {
        for (const file of 'abcdefgh') for (const rank of '12345678') {
            const square = `${file}${rank}` as Square;
            if (!answers.includes(square)) read(quiz.wrong(square), [...WRONGS, ...QUESTIONS], { ...stand, touched: square }, `${square} touchée`, verdict);
        }
    } else {
        const elsewhere = new Set<string>();
        for (const move of legal(now.fen)) {
            if (answers.includes(move.lan)) continue;
            const [, san, said = ''] = plain(quiz.wrong(move.lan)).match(/^(\S+) \? (.+)$/) ?? [];
            const [, look] = said.match(/^(?:Il y a plus fort|Il y a mieux|Il a mieux)\. (.+[.?])$/) ?? [];
            const half = HALVES.find(([text]) => stated(said) === text);
            // Sent to look at the checks when it is one, or at the captures: he has looked there.
            const idle = !!look && ((isCheck(move) && stated(look) === 'Regarde d’abord tes échecs.') || (!!move.captured && stated(look) === 'Regarde d’abord tes prises.') || sameTarget(move, stand.best!));
            if (san !== frenchSan(move) || idle || !(look || half?.[1](move, stand.best!))) wrong(`à ${move.san} joué, « ${plain(quiz.wrong(move.lan))} »`);
            if (look) elsewhere.add(look);
        }
        for (const look of elsewhere) read(look, QUESTIONS, stand, 'où regarder', verdict);
    }
}
