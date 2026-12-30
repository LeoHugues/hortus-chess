import { Chess, type Move } from 'chess.js';
import type { Color, Uci } from './types.ts';

/**
 * A game that went on without its player: they come to it, or come back to it. What the board shows at once, and the
 * one move worth playing before their eyes, the last. Never the game replayed move after move: eighty sounds and as
 * many vibrations in a tenth of a second.
 */
export interface Scene {
    /** Laid at once, without a word. */
    fen: string;
    lastMove: Uci | null;
    /** Then played, once; null when there is nothing the player does not know. */
    news: Uci | null;
}

/** What is known of a game before Lichess has said anything: drawn with the page (src/Play/GameGlance.php). */
export interface Glance {
    color: Color;
    correspondence: boolean;
    /** The position drawn: the game's or, when the player has not seen the opponent's last move, the one before it. */
    fen: string;
    lastMove: Uci | null;
    /** That last move: where it leads, and its two squares as Lichess lists them. */
    news: { fen: string; squares: string } | null;
}

/** What is known of the game already. */
export interface Known {
    /** Its moves so far, as the page had them. */
    moves: readonly Uci[];
    /** The pieces' places on the board now; null when there is no board yet. */
    shown: string | null;
    /** The pieces' places the player last saw in this game, on this phone; null when they never did. */
    seen: string | null;
}

/** The pieces' places alone (the first field of a FEN): what says that two positions are the same to the eye. */
export function places(fen: string): string {
    return fen.split(' ')[0] ?? '';
}

/** The last move of a game, with the position before it. The game is left as it was. */
export function lastMoveOf(chess: Chess): Move | null {
    const last = chess.undo();
    if (last) chess.move(last.lan);
    return last;
}

/**
 * The board brought to a game as it stands.
 *
 * One move behind, it plays that move, whoever made it. Further behind, or at first sight, it is laid on the position
 * before the opponent's last move, which is then played. It is laid on the game as it stands, without a word, when
 * the player knows that position, when the last move is their own, or when moves were taken back.
 *
 * @param chess the game as it stands
 * @param moves its moves
 */
export function bringTo(chess: Chess, moves: readonly Uci[], me: Color, known: Known): Scene {
    const now: Scene = { fen: chess.fen(), lastMove: moves.at(-1) ?? null, news: null };
    const last = lastMoveOf(chess);
    if (!last || [known.shown, known.seen].includes(places(now.fen)) || known.moves.some((move, i) => moves[i] !== move)) return now;
    const mine = (last.color === 'w' ? 'white' : 'black') === me;
    if (mine && places(last.before) !== known.shown) return now;
    return { fen: last.before, lastMove: moves.at(-2) ?? null, news: last.lan };
}

/** How far a game has got, by its position: half-moves, counted from the FEN. */
function ply(fen: string): number {
    const [, turn, , , , number] = fen.split(' ');
    return 2 * Number(number) + (turn === 'b' ? 1 : 0);
}

/**
 * The same from what was known when the page was drawn, before Lichess has said anything.
 *
 * @param seen the position the player last saw in this game, on this phone, and the move that led there
 */
export function bringToGlance({ fen, lastMove, news }: Glance, seen: Omit<Scene, 'news'> | null): Scene {
    // The phone may have seen more of the game than the server has heard of: the player's own move, just made.
    if (seen && ply(seen.fen) >= ply(news?.fen ?? fen)) return { fen: seen.fen, lastMove: seen.lastMove, news: null };
    if (!news) return { fen, lastMove, news: null };
    // Two positions a move apart tell the move: its squares alone would not say what a pawn became.
    const move = new Chess(fen).moves({ verbose: true }).find((one) => places(one.after) === places(news.fen));
    return move ? { fen, lastMove, news: move.lan } : { fen: news.fen, lastMove: news.squares, news: null };
}
