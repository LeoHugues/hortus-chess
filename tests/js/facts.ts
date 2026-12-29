import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

/**
 * A coach's sentences read back, as a player with the board in front of him would: each claim is checked with chess.js
 * alone, never with the code that wrote it. Here, what is said of a move as one comes to it; the answers, played out on the
 * board, are read in beats.ts. The wordings are Michel's: what Véra says is put back into them first (vera.ts).
 *
 * Only the wordings listed below are read. The test counts them, so that a sentence written another way tomorrow does not
 * slip out unread: it then has to be added here.
 */
export interface Scene {
    /** The position before the move commented, the move, and the one the opponent has just played. */
    fen: string;
    uci: string;
    previous: { fen: string; uci: string } | null;
    /** The player spoken to: « ton », « ta ». */
    reader: Color;
}

export interface Claim {
    text: string;
    holds: boolean;
}

// —— Words into pieces and moves ——

export const ROLES: Readonly<Record<string, PieceSymbol>> = { pion: 'p', cavalier: 'n', fou: 'b', tour: 'r', dame: 'q', roi: 'k' };
const LETTERS: Readonly<Record<string, string>> = { C: 'N', F: 'B', T: 'R', D: 'Q', R: 'K' };
export const TIMES: Readonly<Record<string, number>> = { 'une seule fois': 1, 'deux fois': 2, 'trois fois': 3, 'quatre fois': 4 };

export const PIECE = '(?:[Tt]on|[Tt]a|[Ss]on|[Ss]a) (?:pion|cavalier|fou|tour|dame|roi)(?: [a-h][1-8])?';
export const PAIR = '(?:[Tt]es|[Ss]es) (?:pions [a-h][1-8] et [a-h][1-8]|deux (?:fous|tours|cavaliers))';
export const SAN = '(?:O-O-O|O-O|[CFTDR]?[a-h]?[1-8]?x?[a-h][1-8](?:=[CFTD])?)[+#]?';
export const COUNT = 'une seule fois|deux fois|trois fois|quatre fois';
/** What comes before the blow in its sentence: nothing, or the moves that lead to it. */
const LEAD = `(?:(?:^|\\. )(?:Après (${SAN}(?: ${SAN})*), )?|(${SAN})(?:, et| :) (?:si tu reprends|s’il reprend) \\((${SAN})\\), )`;

/** What the move does, not what it threatens to do next. */
const NOW = `(?<!menaces? ${SAN}\\. )`;

export const other = (color: Color): Color => (color === 'w' ? 'b' : 'w');
export const english = (san: string) => san.replace(/[CFTDR](?=[a-h1-8x])|(?<==)[CFTD]/g, (letter) => LETTERS[letter]!);

/** The same boards come back from one claim to the next: what chess.js finds there is kept. */
export function kept<T>(find: (fen: string) => T): (fen: string) => T {
    const found = new Map<string, T>();
    return (fen) => {
        if (!found.has(fen)) found.set(fen, find(fen));
        return found.get(fen)!;
    };
}

/** A board to look at, never to play on: the same one comes back. */
export const seen = kept((fen): Chess => new Chess(fen));

/** Every move that can be played on a board. */
export const legal = kept((fen): readonly Move[] => new Chess(fen).moves({ verbose: true }));

const played = kept((asked): Move | null => {
    const [fen, san] = asked.split('|');
    try {
        return new Chess(fen).move(san!);
    } catch {
        return null;
    }
});

/** The moves played one after the other, or null when one of them cannot be. */
export function play(fen: string, sans: readonly string[]): Move[] | null {
    const moves: Move[] = [];
    for (const san of sans) {
        const move = played(`${moves.at(-1)?.after ?? fen}|${english(san)}`);
        if (!move) return null;
        moves.push(move);
    }
    return moves;
}

/** The same position, the other side to move: what it threatens. */
export const passed = kept((fen): string | null => {
    const [board, turn, castling] = fen.split(' ');
    const flipped = `${board} ${turn === 'w' ? 'b' : 'w'} ${castling} - 0 1`;
    try {
        // The king left in check, there is no such position.
        return legal(flipped).length ? flipped : null;
    } catch {
        return null;
    }
});

// —— The board ——

export class Board {
    private readonly chess: Chess;

    constructor(readonly fen: string, private readonly reader: Color) {
        this.chess = seen(fen);
    }

    /** Where « ton cavalier f6 », « sa dame », « tes pions b7 et f7 » stand. */
    find(name: string): { squares: Square[]; color: Color } {
        const color = /^t/i.test(name) ? this.reader : other(this.reader);
        const role = Object.keys(ROLES).find((word) => new RegExp(`\\b${word}s?\\b`).test(name))!;
        const named = [...name.matchAll(/\b[a-h][1-8]\b/g)].map((m) => m[0]);
        const squares = this.chess.findPiece({ type: ROLES[role]!, color }).filter((s) => !named.length || named.includes(s));
        return { squares, color };
    }

    has = (name: string) => this.find(name).squares.length > 0;
    attackers = (square: Square, by: Color) => this.chess.attackers(square, by);

    /** Whether one of the pieces so named is attacked by `by` (from `from`, or a line piece behind the one there). */
    struck(name: string, from: Square): boolean {
        const { squares, color } = this.find(name);
        const by = other(color);
        return squares.some((square) => {
            if (this.attackers(square, by).includes(from)) return true;
            return this.attackers(square, by).some((front) => {
                const open = new Chess(this.fen, { skipValidation: true });
                open.remove(front);
                return this.attackers(front, by).includes(from) && open.attackers(square, by).includes(from);
            });
        });
    }
}

/** Whether a piece bears from a square on one piece, and through it on another. */
export function through(board: Board, front: string, behind: string, from: Square): boolean {
    const by = new Chess(board.fen).get(from)?.color;
    if (!by || !board.struck(front, from)) return false;
    return board.find(front).squares.some((square) => {
        const open = new Chess(board.fen, { skipValidation: true });
        open.remove(square);
        return board.attackers(square, by).includes(from) && board.find(behind).squares.some((s) => open.attackers(s, by).includes(from) && !board.attackers(s, by).includes(from));
    });
}

/** Whether a piece that steps aside lets another give check, or attack a piece it did not. */
export function uncovers(before: Board, after: Board, move: Move, slider: string, name: string | undefined): boolean {
    const [king] = new Chess(after.fen).findPiece({ type: 'k', color: other(move.color) });
    const targets = name ? after.find(name).squares : [king!];
    return after.find(slider).squares.some((from) => from !== move.to && targets.some((s) => after.attackers(s, move.color).includes(from) && !before.attackers(s, move.color).includes(from)));
}

/** Whether every answer here leads to a mate in so many moves. */
function matesIn(fen: string, moves: number): boolean {
    const answers = legal(fen);
    return answers.length > 0 && answers.every(({ after }) => legal(after).some((m) => (m.san.endsWith('#') ? true : moves > 1 && m.san.endsWith('+') && matesIn(m.after, moves - 1))));
}

// —— What the sentences claim ——

interface Stage {
    before: Board;
    after: Board;
    own: Move;
    last: Move | null;
    reader: Color;
}

type Check = (found: string[], stage: Stage) => boolean;

/** The move strikes all it is said to, played from this position, once the moves of its lead have been. */
const strikes = (board: Board, reader: Color, san: string, names: readonly string[], lead: ReadonlyArray<string | undefined> = []): boolean => {
    const move = play(board.fen, [...lead.flatMap((sans) => sans?.split(' ') ?? []), san])?.at(-1);
    return !!move && names.every((name) => new Board(move.after, reader).struck(name, move.to));
};

const piecesOf = (fen: string, color: Color) => new Chess(fen).board().flat().filter((piece) => piece !== null).filter((piece) => piece.color === color);
/** « ton cavalier f6 »: a piece by its name. */
export function nameAt(fen: string, square: Square, reader: Color): string {
    const { type, color } = new Chess(fen).get(square)!;
    return `${color === reader ? 'ton' : 'son'} ${Object.keys(ROLES).find((word) => ROLES[word] === type)} ${square}`;
}
/** What a move attacks on the other side: its pieces and its king. */
const attacked = ({ after, to, color }: Move): Square[] => piecesOf(after, other(color)).filter(({ type, square }) => type !== 'p' && new Chess(after).attackers(square, color).includes(to)).map(({ square }) => square);

const CLAIMS: ReadonlyArray<readonly [string, Check]> = [
    // A piece attacked already, by whom, how many times.
    [`(${PIECE}) était (?:déjà |à prendre, )attaquée?(?: (${COUNT}))? et défendue? (${COUNT})`, ([name, attacked, guarded], { before }) => {
        const { squares: [square], color } = before.find(name!);
        return !!square && before.attackers(square, other(color)).length >= (TIMES[attacked!] ?? 1) && before.attackers(square, color).length >= TIMES[guarded!]!;
    }],
    [`(${PIECE}) était (?:déjà |à prendre, )attaquée?, et sans défense`, ([name], { before }) => {
        const { squares: [square], color } = before.find(name!);
        return !!square && before.attackers(square, other(color)).length > 0 && before.attackers(square, color).length === 0;
    }],
    [`(${PIECE}) était (?:déjà |à prendre, )attaquée? par (${PIECE})`, ([name, by], { before }) => before.find(by!).squares.some((from) => before.struck(name!, from))],
    // A chance missed: what there was to see, and that the move has not done.
    [`(${PIECE}) (?:était à prendre|n’était pas (défendue?))\\.`, ([name, loose], { before, own }) => {
        const { squares, color } = before.find(name!);
        return squares.some((square) => square !== own.to && legal(before.fen).some(({ to, captured }) => captured && to === square) && !(loose && before.attackers(square, color).length));
    }],
    [`ven(?:ait|ais) de prendre en ([a-h][1-8]) : il fallait reprendre`, ([square], { before, last, own }) =>
        !!last?.captured && last.to === square && own.to !== square && legal(before.fen).some(({ to }) => to === square)],
    ['Il y avait mat en un coup', (_, { before }) => legal(before.fen).some(({ san }) => san.includes('#'))],
    [`(?:pouvais|pouvait) clouer (${PIECE}) sur (${PIECE})`, ([name, behind], { before, reader }) => legal(before.fen).some((move) => through(new Board(move.after, reader), name!, behind!, move.to))],
    [`(?:pouvais|pouvait) gagner un (?:coup|temps) en attaquant (${PIECE})`, ([name], { before, reader }) => legal(before.fen).some((move) => new Board(move.after, reader).struck(name!, move.to))],
    ['Une fourchette était possible', (_, { before }) => legal(before.fen).some((move) => attacked(move).length > 1)],
    ['Une enfilade était possible', (_, { before, reader }) => legal(before.fen).some((move) => {
        const board = new Board(move.after, reader);
        const theirs = piecesOf(move.after, other(move.color)).map(({ square }) => nameAt(move.after, square, reader));
        return attacked(move).some((front) => theirs.some((behind) => through(board, nameAt(move.after, front, reader), behind, move.to)));
    })],
    // What it took was guarded.
    [`(${PIECE}) était défendue? par ([^.]+)`, ([name, guards], { after, own }) =>
        own.captured === ROLES[name!.split(' ')[1]!] && [...guards!.matchAll(new RegExp(PIECE, 'g'))].every(([guard]) => after.find(guard).squares.some((s) => after.attackers(own.to, own.color === 'w' ? 'b' : 'w').includes(s)))],
    // What it was doing where it stood.
    [`(?<!Élimination du défenseur : )(${PIECE}) (?:défendait|protégeait) (${PIECE})(?= :|\\.)`, ([guard, name], { before, after, own }) => {
        const { squares, color } = before.find(name!);
        return before.find(guard!).squares.includes(own.from) && squares.some((s) => before.attackers(s, color).includes(own.from) && !after.attackers(s, color).includes(own.to));
    }],
    [`(${PIECE}) fermait la (?:diagonale|colonne|rangée)`, ([name], { before, own }) => before.find(name!).squares.includes(own.from)],
    [`(${PIECE}) était clouée? devant (${PIECE})`, ([name, behind], { before, own }) => {
        const { squares: [square], color } = before.find(behind!);
        const open = new Chess(before.fen, { skipValidation: true });
        open.remove(own.from);
        return before.find(name!).squares.includes(own.from) && !!square && open.attackers(square, other(color)).length > before.attackers(square, other(color)).length;
    }],
    // Where it has just been put.
    [`(?:[Pp]oses?|[Pp]ousses?) (${PIECE}) en ([a-h][1-8]), où (${PIECE}) l[ea] prend \\((${SAN})\\)`, ([name, square, by, san], { after, own }) => {
        const taking = play(after.fen, [san!])?.[0];
        return own.to === square && own.piece === ROLES[name!.split(' ')[1]!] && taking?.to === square && after.find(by!).squares.includes(taking!.from);
    }],
    [`(?:[Pp]oses?|[Pp]ousses?) (${PIECE}) en ([a-h][1-8]), où (${SAN}) l’attaque`, ([name, square, san], { after, own, reader }) => own.to === square && strikes(after, reader, san!, [name!])],
    // The blow: his answer in the present, the chance missed in the past.
    [`${LEAD}(${SAN}) attaque (${PIECE}) et (${PIECE}) en même temps`, ([a, b, c, san, ...both], { after, reader }) => strikes(after, reader, san!, both, [a, b, c])],
    [`${LEAD}(${SAN}) attaque (${PAIR}) en même temps`, ([a, b, c, san, pair], { after, reader }) => strikes(after, reader, san!, [pair!], [a, b, c])],
    [`${LEAD}(${SAN}) attaque (${PIECE})(?=[.,])`, ([a, b, c, san, name], { after, reader }) => strikes(after, reader, san!, [name!], [a, b, c])],
    [`(?:^|\\. )(${SAN}) prend (${PIECE}), qui défend (${PIECE})`, ([san, guard, name], { after }) => {
        const taking = play(after.fen, [san!])?.[0];
        const { squares, color } = after.find(name!);
        return !!taking?.captured && after.find(guard!).squares.includes(taking.to) && squares.some((s) => after.attackers(s, color).includes(taking.to));
    }],
    [`(${SAN}) menace (${SAN}), une fourchette sur (${PIECE}) et (${PIECE})`, ([san, next, ...both], { after, reader }) => {
        const quiet = play(after.fen, [san!])?.[0];
        const then = quiet ? passed(quiet.after) : null;
        return !!then && strikes(new Board(then, reader), reader, next!, both);
    }],
    // A piece steps aside, the one behind strikes.
    [`(${SAN}) : (${PIECE}) s’écarte(?:,| et) (${PIECE}) vise (${PIECE})(?:, avec (${PIECE}) juste derrière)?`, ([san, aside, slider, name, behind], { after, reader }) => {
        const move = play(after.fen, [san!])?.[0];
        if (!move || move.piece !== ROLES[aside!.split(' ')[1]!]) return false;
        const board = new Board(move.after, reader);
        const [square] = after.find(slider!).squares;
        const open = new Chess(move.after, { skipValidation: true });
        for (const front of board.find(name!).squares) open.remove(front);
        return board.struck(name!, square!) && (!behind || board.find(behind).squares.some((s) => open.attackers(s, move.color).includes(square!)));
    }],
    [`(${SAN}) : (${PIECE}) s’écarte, ${PIECE} donne échec, et (?:il|elle) attaque (${PIECE})`, ([san, , name], { after, reader }) => strikes(after, reader, san!, [name!]) && new Chess(play(after.fen, [san!])![0]!.after).isCheck()],
    [`(?<!(?:pion|cavalier|fou|tour|dame|roi) )(${SAN}) cloue (${PIECE}) sur (${PIECE})`, ([san, name, behind], { after, reader }) => {
        const move = play(after.fen, [san!])?.[0];
        return !!move && through(new Board(move.after, reader), name!, behind!, move.to);
    }],
    // Taken back, and then.
    [`(?:Il menaçait|Tu menaçais) (${SAN}) : (${PIECE}) protège (${PIECE})\\. (?:Si tu reprends|S’il reprend) \\((${SAN})\\), (${SAN}) prend ${PIECE}`, ([first, guard, name, back, last], { after }) => {
        const line = play(after.fen, [first!, back!, last!]);
        const { squares, color } = after.find(name!);
        return !!line && squares.includes(line[2]!.to) && after.find(guard!).squares.some((s) => s === line[0]!.to && after.attackers(line[2]!.to, color).includes(s));
    }],
    [`(?:Il reprend|Tu reprends) \\((${SAN})\\), et (${PIECE}) est toujours attaquée?`, ([san, name], { after, own, reader }) => {
        const move = play(after.fen, [san!])?.[0];
        if (!move) return false;
        const { squares, color } = new Board(move.after, reader).find(name!);
        return move.to === own.to && squares.some((s) => new Chess(move.after).attackers(s, other(color)).length > 0);
    }],
    // A pawn that goes to the last rank, whatever is answered to the check that comes first.
    [`Plus rien n’arrête (${PIECE}) : (?:tu fais|il fait) une dame \\((${SAN})\\)`, ([name, san], { after }) => {
        const queens = play(after.fen, [san!])?.[0];
        return queens?.promotion === 'q' && after.find(name!).squares.includes(queens.from);
    }],
    [`(${SAN}) d’abord, puis (${SAN}) : (${PIECE}) devient une dame`, ([first, san, name], { after }) => {
        const opens = play(after.fen, [first!])?.[0];
        return !!opens && after.find(name!).squares.length > 0 && legal(opens.after).every((answer) => play(answer.after, [san!])?.[0]?.promotion === 'q');
    }],
    // The king, the pawns.
    [`(${PIECE}) est resté au centre`, ([king], { after }) => after.find(king!).squares.some((s) => /[de][18]/.test(s))],
    [`(${PIECE}) a bougé : il ne pourra plus roquer`, ([king], { before, after, own }) => after.find(king!).squares.includes(own.to) && before.fen.split(' ')[2] !== after.fen.split(' ')[2]],
    [`(?:Après (${SAN}(?: ${SAN})*), )?([TtSs])es pions ([a-h]) sont doublés et isolés`, ([line, whose, file], { after, reader }) => {
        const color = whose!.toLowerCase() === 't' ? reader : other(reader);
        const files = new Chess(line ? play(after.fen, line.split(' '))?.at(-1)?.after ?? after.fen : after.fen).findPiece({ type: 'p', color }).map((s) => s.charCodeAt(0) - file!.charCodeAt(0));
        return files.filter((f) => f === 0).length > 1 && !files.some((f) => Math.abs(f) === 1);
    }],
    // What was threatened, the opponent to play.
    [`(?:Il menaçait|Tu menaçais) mat : (${SAN})(?=\\.)`, ([san], { before }) => new Chess(play(passed(before.fen) ?? before.fen, [san!])?.[0]?.after ?? before.fen).isCheckmate()],
    [`(?:Tu menaces|Il menace) (${SAN})(?=[. ])`, ([san], { after }) => !!passed(after.fen) && !!play(passed(after.fen)!, [san!])],
    [`(?:Il menaçait|Tu menaçais) (${SAN})`, ([san], { before }) => {
        const theirs = passed(before.fen);
        return !!theirs && !!play(theirs, [san!]);
    }],
    [`(?:Il menaçait|Tu menaçais) (${SAN}), une fourchette sur (${PIECE}) et (${PIECE})`, ([san, ...both], { before, reader }) => {
        const theirs = passed(before.fen);
        return !!theirs && strikes(new Board(theirs, reader), reader, san!, both);
    }],
    // The moves that follow one another.
    [`Après (${SAN}(?: ${SAN})*), `, ([line], { before, after }) => !!(play(after.fen, line!.split(' ')) ?? play(before.fen, line!.split(' ')))],
    // Mates.
    [`(?<!coup, ${SAN}, et |[A-Z])(${SAN.replace('[+#]?', '#')})(?: est mat|, et c’est le mat )`, ([san], { after }) => new Chess(play(after.fen, [san!])?.[0]?.after ?? after.fen).isCheckmate()],
    ['C’est pat', (_, { after }) => new Chess(after.fen).isStalemate()],
    // —— A good move ——
    // What it takes.
    [`(${PIECE}) prend (${PIECE})(, qui n’était pas défendue?)?(?= :)`, ([name, taken, loose], { before, own }) => {
        const { squares, color } = before.find(taken!);
        return before.find(name!).squares.includes(own.from) && squares.includes(own.to) && (!loose || before.attackers(own.to, color).length === 0);
    }],
    [`(${PIECE}) reprend (${PIECE})`, ([name, taken], { before, own, last }) => !!last?.captured && last.to === own.to && before.find(name!).squares.includes(own.from) && before.find(taken!).squares.includes(own.to)],
    // What it threatens, the opponent passing.
    [`[Mm]enaces? de prendre (${PIECE})(, qui n’est pas défendue?)? \\((${SAN})\\)`, ([name, loose, san], { after, reader }) => {
        const then = passed(after.fen);
        const taking = then ? play(then, [san!])?.[0] : null;
        const { squares, color } = after.find(name!);
        return !!taking?.captured && new Board(then!, reader).find(name!).squares.includes(taking.to) && squares.includes(taking.to) && (!loose || after.attackers(taking.to, color).length === 0);
    }],
    [`[Mm]enaces? mat \\((${SAN})\\)`, ([san], { after }) => {
        const then = passed(after.fen);
        return !!then && new Chess(play(then, [san!])?.[0]?.after ?? then).isCheckmate();
    }],
    [`[Mm]enaces? (${SAN})\\. (?:Fourchette|Enfilade) : (${PIECE}) attaque (${PIECE})(?: et (${PIECE})|, avec (${PIECE}) juste derrière)`, ([san, , name, second, behind], { after, reader }) => {
        const then = passed(after.fen);
        const move = then ? play(then, [san!])?.[0] : null;
        if (!move) return false;
        // Castling, it is the rook that attacks.
        const from = move.san.startsWith('O-O') ? (`${move.san.startsWith('O-O-O') ? 'd' : 'f'}${move.to[1]}` as Square) : move.to;
        const board = new Board(move.after, reader);
        return board.struck(name!, from) && (second ? board.struck(second, from) : through(board, name!, behind!, from));
    }],
    [`[Mm]enaces? (${SAN})\\. Élimination du défenseur : (${PIECE}) protège (${PIECE})`, ([san, guard, name], { after }) => {
        const then = passed(after.fen);
        const taking = then ? play(then, [san!])?.[0] : null;
        const { squares, color } = after.find(name!);
        return !!taking?.captured && after.find(guard!).squares.includes(taking.to) && squares.some((s) => after.attackers(s, color).includes(taking.to));
    }],
    [`[Mm]enaces? (${SAN})\\. Attaque à la découverte : (${PIECE}) s’écarte, (${PIECE}) (?:donne échec|attaque (${PIECE}))`, ([san, aside, slider, name], { after, reader }) => {
        const then = passed(after.fen);
        const move = then ? play(then, [san!])?.[0] : null;
        return !!move && after.find(aside!).squares.includes(move.from) && uncovers(after, new Board(move.after, reader), move, slider!, name);
    }],
    [`[Mm]enaces? (${SAN})\\. Pièce piégée : (${PIECE}) n’a plus aucune case`, ([san, name], { after, reader }) => {
        const then = passed(after.fen);
        return !!then && strikes(new Board(then, reader), reader, san!, [name!]);
    }],
    [`[Mm]enaces? (${SAN})\\. Échec double`, ([san], { after }) => {
        const then = passed(after.fen);
        const position = then ? new Chess(play(then, [san!])?.[0]?.after ?? then) : null;
        return !!position?.isCheck() && position.attackers(position.findPiece({ type: 'k', color: position.turn() })[0]!, other(position.turn())).length === 2;
    }],
    // The tactic it plays.
    [`${NOW}Fourchette : (${PIECE}) attaque (${PIECE}) et (${PIECE})`, ([name, ...both], { after, own }) => after.find(name!).squares.includes(own.to) && both.every((target) => after.struck(target!, own.to))],
    [`Fourchette : (?:après|s’il reprend|si tu reprends) \\(?(${SAN})\\)?, (${SAN}) attaque (${PIECE}) et (${PIECE})`, ([answer, san, ...both], { after, reader }) => strikes(after, reader, san!, both as string[], [answer])],
    [`Enfilade : après (${SAN}), (${SAN}) attaque (${PIECE}), avec (${PIECE}) juste derrière`, ([answer, san, name, behind], { after, reader }) => {
        const move = play(after.fen, [answer!, san!])?.[1];
        return !!move && through(new Board(move.after, reader), name!, behind!, move.to);
    }],
    [`(${PIECE}) cloue (${PIECE}) sur (${PIECE})(, | : (?:il|elle) ne peut plus bouger)?`, ([name, pinned, behind, stuck], { after }) => {
        const { squares, color } = after.find(pinned!);
        const board = new Chess(after.fen);
        // Told to be stuck, it has no move left; and it never can take the piece that pins it.
        if (stuck?.includes('bouger') && !squares.some((s) => board.moves({ square: s }).length === 0)) return false;
        return after.find(name!).squares.some((from) => through(after, pinned!, behind!, from) && !after.attackers(from, color).some((s) => squares.includes(s)));
    }],
    [`${NOW}Attaque à la découverte : (${PIECE}) s’écarte, (${PIECE}) (?:donne échec|attaque (${PIECE}))`, ([aside, slider, name], { before, after, own }) =>
        before.find(aside!).squares.includes(own.from) && uncovers(before, after, own, slider!, name)],
    [`Déviation : (${PIECE}) doit lâcher (${PIECE})`, ([guard, name], { after }) => {
        const { squares, color } = after.find(name!);
        const guards = after.find(guard!).squares;
        return squares.some((s) => after.attackers(s, color).some((from) => guards.includes(from)));
    }],
    [`Élimination du défenseur : (${PIECE}) protégeait (${PIECE})`, ([guard, name], { before, own }) => {
        const { squares, color } = before.find(name!);
        return before.find(guard!).squares.includes(own.to) && squares.some((s) => before.attackers(s, color).includes(own.to));
    }],
    [`(${PIECE}) n’a plus aucune case pour s’échapper`, ([name], { before, after }) => [after, before].some((board) => board.has(name!))],
    [`Pièce piégée : après (${SAN}), (${SAN}) enferme (${PIECE})`, ([answer, san, name], { after, reader }) => {
        const move = play(after.fen, [answer!, san!])?.[1];
        if (!move) return false;
        const { squares, color } = new Board(move.after, reader).find(name!);
        return squares.some((s) => new Chess(move.after).attackers(s, other(color)).length > 0);
    }],
    [`(${PIECE}) n’a plus ses pions pour l’abriter`, ([king], { after }) => {
        const { squares: [square], color } = after.find(king!);
        const ahead = Number(square![1]) + (color === 'w' ? 1 : -1);
        const near = [-1, 0, 1].map((d) => `${String.fromCharCode(square!.charCodeAt(0) + d)}${ahead}` as Square);
        return !near.some((s) => /^[a-h][1-8]$/.test(s) && new Chess(after.fen).get(s)?.type === 'p' && new Chess(after.fen).get(s)?.color === color);
    }],
    [`Promotion en vue : (${PIECE}) file vers la dame`, ([name], { after }) => after.has(name!) && /pion/.test(name!)],
    [`(${PIECE}) va tomber`, ([name], { after }) => {
        const { squares, color } = after.find(name!);
        return squares.some((s) => after.attackers(s, other(color)).length > 0);
    }],
    [`(?:[Ss]’il reprend|[Ss]i tu reprends) \\((${SAN})\\), (${SAN}) gagne (?:(${PIECE})|)`, ([back, san, name], { after, reader }) => {
        // Told of the move, or of what it threatens.
        const lines = [play(after.fen, [back!, san!]), ...(passed(after.fen) ? legal(passed(after.fen)!).map((m) => play(m.after, [back!, san!])) : [])];
        return lines.some((line) => !!line && line[0]!.captured !== undefined && (!name || new Board(line[1]!.before, reader).find(name).squares.includes(line[1]!.to)));
    }],
    // A mate no one can stop.
    [`n’as? qu’un coup, (${SAN}), et (${SAN}) est mat`, ([answer, san], { after }) => {
        const chess = new Chess(after.fen);
        return chess.moves().length === 1 && english(answer!) === chess.moves()[0] && new Chess(play(after.fen, [answer!, san!])?.[1]?.after ?? after.fen).isCheckmate();
    }],
    [`mat \\((${SAN})\\), et plus rien ne peut l’empêcher`, ([san], { after }) => {
        const then = passed(after.fen);
        return !!then && new Chess(play(then, [san!])?.[0]?.after ?? then).isCheckmate() && matesIn(after.fen, 1);
    }],
    [`Mat au prochain coup, quoi (?:qu’il joue|que tu joues) : après (${SAN}), (${SAN})`, ([answer, san], { after }) => matesIn(after.fen, 1) && new Chess(play(after.fen, [answer!, san!])?.[1]?.after ?? after.fen).isCheckmate()],
    [`Mat en deux coups, quoi (?:qu’il joue|que tu joues) : (${SAN}(?: ${SAN})+)`, ([line], { after }) => matesIn(after.fen, 2) && new Chess(play(after.fen, line!.split(' '))?.at(-1)?.after ?? after.fen).isCheckmate()],
    [`peu[xt] mater tout de suite : (${SAN})`, ([san], { after }) => new Chess(play(after.fen, [san!])?.[0]?.after ?? after.fen).isCheckmate()],
    [`peu[xt] mater en deux coups : (${SAN}(?: ${SAN})+)`, ([line], { after }) => {
        const moves = play(after.fen, line!.split(' '));
        return moves?.length === 3 && matesIn(moves[0]!.after, 1) && new Chess(moves[2]!.after).isCheckmate();
    }],
    [`peu[xt] mater en trois coups, en commençant par (${SAN})`, ([san], { after }) => matesIn(play(after.fen, [san!])?.[0]?.after ?? after.fen, 2)],
    // What it parries, unties, pushes.
    [`(?:[Tt]u pares|[Ii]l pare) (?:sa|ta) menace \\((${SAN})\\)`, ([san], { before }) => {
        const theirs = passed(before.fen);
        return !!theirs && !!play(theirs, [san!]);
    }],
    [`lève le clouage : (${PIECE}) (?:n’est plus clouée? sur (${PIECE})|peut de nouveau bouger)`, ([name, behind], { before, after, reader }) => {
        const { squares: [square], color } = before.find(name!);
        const ties = (board: Board) => piecesOf(board.fen, color).filter((piece) => (behind ? board.find(behind).squares.includes(piece.square) : piece.square !== square))
            .some((piece) => piecesOf(board.fen, other(color)).some((by) => through(board, name!, nameAt(board.fen, piece.square, reader), by.square)));
        return ties(before) && !(behind && ties(after));
    }],
    [`(${PIECE}) devient un pion passé`, ([name], { after }) => {
        const { squares: [square], color } = after.find(name!);
        const ahead = (s: Square) => (color === 'w' ? Number(s[1]) > Number(square![1]) : Number(s[1]) < Number(square![1]));
        return !new Chess(after.fen).findPiece({ type: 'p', color: other(color) }).some((s) => ahead(s) && Math.abs(s.charCodeAt(0) - square!.charCodeAt(0)) <= 1);
    }],
    [`(${PIECE}) entre en jeu(?: et contrôle ([a-h][1-8])(?: et ([a-h][1-8]))?)?`, ([name, ...centre], { after, own }) => {
        const { squares, color } = after.find(name!);
        return squares.includes(own.to) && centre.every((s) => !s || after.attackers(s as Square, color).includes(own.to));
    }],
    ['Le roi se met à l’abri et la tour entre en jeu', (_, { own }) => own.san.startsWith('O-O')],
];

/** Everything these sentences claim, checked on the board. */
export function claimsOf(text: string, { fen, uci, previous, reader }: Scene): Claim[] {
    const move = (from: string, lan: string) => new Chess(from).move({ from: lan.slice(0, 2), to: lan.slice(2, 4), ...(lan[4] ? { promotion: lan[4] } : {}) });
    const own = move(fen, uci);
    const stage: Stage = { before: new Board(fen, reader), after: new Board(own.after, reader), own, last: previous ? move(previous.fen, previous.uci) : null, reader };
    return CLAIMS.flatMap(([wording, holds]) => [...text.matchAll(new RegExp(wording, 'g'))].map(([whole, ...found]) => ({ text: whole, holds: holds(found, stage) })));
}
