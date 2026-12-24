import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Engine } from '../ports/Engine.ts';
import { toUci, type Evaluation, type Uci } from './types.ts';

/** What a bot likes, among moves about as good (App\Play\Bot::$taste). */
export type Taste = 'knights' | 'attack' | 'tactics' | 'trades';

/** How a bot plays, as the server describes it (App\Play\Bot::engineSettings). */
export interface BotSettings {
    skill: number;
    depth: number | null;
    movetime: number;
    uciElo: number | null;
    /** The chance of a slip, and the same in an endgame. */
    randomness: number;
    endgameRandomness?: number;
    taste?: Taste | null;
    /** The openings it knows, lines in SAN. */
    repertoire?: string[];
}

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** How much worse (centipawns) than the engine's choice a move to its liking may be. */
const LEEWAY: Record<Taste, number> = { knights: 80, attack: 90, tactics: 40, trades: 35 };

/**
 * Chooses a bot's moves, in character. First the openings it knows; then, now and then, a slip (a beginner's: he
 * takes what he sees, and does not look at what he leaves); otherwise Stockfish at the bot's level, and among the moves
 * it finds about as good, the one the bot likes.
 */
export class BotPlayer {
    private readonly book: Map<string, Set<string>>;

    constructor(
        private readonly engine: Engine,
        private readonly settings: BotSettings,
        private readonly random: () => number = Math.random,
    ) {
        this.book = openingBook(settings.repertoire ?? []);
    }

    async choose(fen: string): Promise<Uci> {
        const chess = new Chess(fen);
        const legal = chess.moves({ verbose: true });
        if (legal.length === 0) {
            throw new Error('No legal move.');
        }
        if (legal.length === 1) {
            return toUci(legal[0]!);
        }

        const known = [...(this.book.get(position(fen)) ?? [])];
        if (known.length > 0) {
            return toUci(new Chess(fen).move(this.pick(known)));
        }

        const taste = this.settings.taste ?? null;
        const free = legal.filter((move) => gain(chess, move) > 0).sort((a, b) => gain(chess, b) - gain(chess, a));
        const slip = isEndgame(chess) ? (this.settings.endgameRandomness ?? this.settings.randomness) : this.settings.randomness;
        if (this.random() < slip) {
            // A piece given for nothing is seen even by a beginner; always by who likes tactics.
            if (free.length > 0 && (taste === 'tactics' || this.random() < 0.6)) return toUci(free[0]!);
            return toUci(this.pick(this.slips(legal, taste)));
        }

        const result = await this.engine.search(fen, {
            skill: this.settings.skill,
            depth: this.settings.depth,
            movetime: this.settings.movetime,
            elo: this.settings.uciElo,
            ...(taste ? { multipv: 4 } : {}),
        });
        const best = result.best ?? toUci(legal[0]!);
        return taste ? this.favourite(chess, legal, best, result.lines, taste) : best;
    }

    /** A human-looking pause before the move, longer when the position is complex. */
    thinkingTime(fen: string): number {
        const legal = new Chess(fen).moves().length;
        return Math.min(1800, 250 + legal * 15 + this.random() * 400);
    }

    /** Where a slip is drawn from: what the bot likes to do, when it can. */
    private slips(legal: Move[], taste: Taste | null): Move[] {
        const liked = legal.filter((move) => (taste === 'knights' ? move.piece === 'n' : taste === 'attack' ? Boolean(move.captured) || move.san.includes('+') : false));
        return liked.length > 0 && this.random() < 0.5 ? liked : legal;
    }

    /** Among the lines about as good as the engine's choice, the one most to the bot's liking. */
    private favourite(chess: Chess, legal: Move[], best: Uci, lines: Evaluation[], taste: Taste): Uci {
        const reference = lines.find((line) => line?.pv[0] === best);
        // A mate in sight, for or against: no fancy.
        if (!reference || reference.mate !== null || reference.cp === null) return best;
        let choice = best;
        let liking = -1;
        for (const line of [reference, ...lines]) {
            const move = legal.find((m) => toUci(m) === line?.pv[0]);
            if (!move || line.cp === null || line.cp < reference.cp - LEEWAY[taste]) continue;
            const liked = appeal(chess, move, taste);
            if (liked > liking) {
                liking = liked;
                choice = toUci(move);
            }
        }
        return choice;
    }

    private pick<T>(from: T[]): T {
        return from[Math.min(from.length - 1, Math.floor(this.random() * from.length))]!;
    }
}

/** A position without its counters: the same by another order of moves. */
const position = (fen: string): string => fen.split(' ').slice(0, 3).join(' ');

/** Every position of the lines, and the moves they play there. */
function openingBook(lines: string[]): Map<string, Set<string>> {
    const book = new Map<string, Set<string>>();
    for (const line of lines) {
        const chess = new Chess();
        for (const san of line.split(' ')) {
            const key = position(chess.fen());
            book.set(key, (book.get(key) ?? new Set()).add(san));
            chess.move(san);
        }
    }
    return book;
}

/** Six pieces or fewer besides the kings and the pawns. */
function isEndgame(chess: Chess): boolean {
    return chess.board().flat().filter((square) => square && !'kp'.includes(square.type)).length <= 6;
}

/** What a capture wins at first sight: the piece, less one's own when it is taken back. */
function gain(chess: Chess, move: Move): number {
    if (!move.captured) return 0;
    const guarded = chess.attackers(move.to as Square, move.color === 'w' ? 'b' : 'w').length > 0;
    return VALUE[move.captured] - (guarded ? VALUE[move.piece] : 0);
}

function appeal(chess: Chess, move: Move, taste: Taste): number {
    const capture = move.captured ? VALUE[move.captured] : 0;
    const check = move.san.includes('+') ? 1 : 0;
    switch (taste) {
        case 'knights':
            return move.piece === 'n' ? 1 : 0;
        case 'attack':
            return check * 4 + capture + nearer(chess, move);
        case 'tactics':
            return check * 2 + Math.max(0, gain(chess, move));
        case 'trades':
            // Towards the rook endgames: the queens and the minor pieces go, the rooks stay.
            return move.captured && move.captured !== 'p' && move.captured !== 'r' && move.piece !== 'r' ? capture : 0;
    }
}

/** How much closer to the enemy king the move brings a piece. */
function nearer(chess: Chess, move: Move): number {
    if (move.piece === 'k') return 0;
    const king = chess.findPiece({ type: 'k', color: move.color === 'w' ? 'b' : 'w' })[0];
    if (!king) return 0;
    const distance = (square: string) => Math.max(Math.abs(square.charCodeAt(0) - king.charCodeAt(0)), Math.abs(Number(square[1]) - Number(king[1])));
    return Math.max(0, distance(move.from) - distance(move.to));
}
