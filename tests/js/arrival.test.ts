import { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bringTo, bringToGlance, places, type Glance, type Known } from '../../assets/chess/domain/Arrival.ts';
import { parseUci, type Color, type Uci } from '../../assets/chess/domain/types.ts';
import { WebFeedback } from '../../assets/chess/infrastructure/WebFeedback.ts';
import { MoveTeller } from '../../assets/chess/ui/MoveTeller.ts';
import { moveCue } from '../../assets/chess/ui/page.ts';

/** The game after these moves. */
function after(moves: readonly Uci[]): Chess {
    const chess = new Chess();
    moves.forEach((uci) => chess.move(parseUci(uci)));
    return chess;
}

/** Eighty half-moves: the knights come and go, then Black has just answered 1. e4. */
const LONG: Uci[] = [...Array.from({ length: 19 }, () => ['g1f3', 'g8f6', 'f3g1', 'f6g8']).flat(), 'g1f3', 'g8f6', 'e2e4', 'e7e5'];
const SPANISH: Uci[] = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'];

const nothing: Known = { moves: [], shown: null, seen: null };
const at = (moves: readonly Uci[]) => places(after(moves).fen());
const bring = (moves: Uci[], me: Color, known: Partial<Known> = {}) => bringTo(after(moves), moves, me, { ...nothing, ...known });

describe('Coming to a game', () => {
    it('shows the position before the opponent’s last move, then that move alone', () => {
        const scene = bring(SPANISH, 'white');
        expect(places(scene.fen)).toBe(at(SPANISH.slice(0, -1)));
        expect(scene).toMatchObject({ lastMove: 'f1b5', news: 'a7a6' });
    });

    it('shows it as it stands when the last move is the player’s own, or when there is none', () => {
        expect(bring(SPANISH, 'black')).toMatchObject({ fen: after(SPANISH).fen(), lastMove: 'a7a6', news: null });
        expect(bring([], 'white')).toMatchObject({ fen: new Chess().fen(), lastMove: null, news: null });
    });

    it('does not play again a move the player has seen', () => {
        expect(bring(SPANISH, 'white', { seen: at(SPANISH) })).toMatchObject({ fen: after(SPANISH).fen(), lastMove: 'a7a6', news: null });
    });

    it('plays a promotion with its piece', () => {
        const chess = new Chess('8/P6k/8/8/8/8/8/K7 w - - 0 1');
        chess.move('a8=N');
        expect(bringTo(chess, ['a7a8n'], 'black', nothing).news).toBe('a7a8n');
    });
});

describe('Coming back to a game', () => {
    const known = (n: number): Partial<Known> => ({ moves: SPANISH.slice(0, n), shown: at(SPANISH.slice(0, n)), seen: at(SPANISH.slice(0, n)) });

    it('plays the one move missed, whoever made it, from the board as it was', () => {
        expect(bring(SPANISH, 'white', known(5))).toMatchObject({ fen: after(SPANISH.slice(0, 5)).fen(), news: 'a7a6' });
        expect(bring(SPANISH.slice(0, 5), 'white', known(4))).toMatchObject({ news: 'f1b5' });
    });

    it('plays the last alone when several were missed', () => {
        expect(bring(SPANISH, 'white', known(2))).toMatchObject({ fen: after(SPANISH.slice(0, 5)).fen(), news: 'a7a6' });
        // The last is the player's own, made elsewhere: nothing to tell them.
        expect(bring(SPANISH, 'black', known(2))).toMatchObject({ fen: after(SPANISH).fen(), news: null });
    });

    it('changes nothing when nothing happened', () => {
        expect(bring(SPANISH, 'white', known(6))).toMatchObject({ fen: after(SPANISH).fen(), news: null });
    });

    it('goes back in silence when moves were taken back', () => {
        expect(bring(SPANISH.slice(0, 4), 'white', known(6))).toMatchObject({ fen: after(SPANISH.slice(0, 4)).fen(), lastMove: 'b8c6', news: null });
    });
});

describe('A game known before Lichess answers', () => {
    const before = after(SPANISH.slice(0, 5)).fen();
    const glance: Glance = { color: 'white', correspondence: true, fen: before, lastMove: 'f1b5', news: { fen: after(SPANISH).fen(), squares: 'a7a6' } };

    it('plays the opponent’s last move, found between the two positions', () => {
        expect(bringToGlance(glance, null)).toEqual({ fen: before, lastMove: 'f1b5', news: 'a7a6' });
    });

    it('shows where it led when no move leads there', () => {
        const lost = { ...glance, news: { fen: after(SPANISH.slice(0, 3)).fen(), squares: 'g1f3' } };
        expect(bringToGlance(lost, null)).toEqual({ fen: after(SPANISH.slice(0, 3)).fen(), lastMove: 'g1f3', news: null });
    });

    it('shows what the phone saw last when the server has not heard of more', () => {
        const seen = (n: number, moves = [...SPANISH, 'b5a4']) => ({ fen: after(moves.slice(0, n)).fen(), lastMove: moves[n - 1]! });
        // The move was seen, then the player’s own was made here.
        expect(bringToGlance(glance, seen(6))).toEqual({ ...seen(6), news: null });
        expect(bringToGlance(glance, seen(7))).toEqual({ ...seen(7), news: null });
        // Seen earlier: the opponent has moved since.
        expect(bringToGlance(glance, seen(5)).news).toBe('a7a6');
    });

    it('is shown as it is when there is nothing new', () => {
        expect(bringToGlance({ ...glance, news: null }, null)).toEqual({ fen: before, lastMove: 'f1b5', news: null });
    });
});

/** A board without its drawing: what is asked of it, and the position it holds. */
class FakeBoard {
    chess = new Chess();
    readonly calls: string[] = [];

    setPosition(fen: string): void {
        this.calls.push('laid');
        this.chess = new Chess(fen);
    }

    play(uci: Uci) {
        this.calls.push(uci);
        return this.chess.move(parseUci(uci));
    }
}

describe('On the phone', () => {
    let page: EventTarget & { visibilityState: string };
    let app: { hortusAside?: boolean };
    let vibrations: string[];
    let sounds: number;
    let board: FakeBoard;
    let teller: MoveTeller;
    let told: (string | null)[];

    /** The same as the page of a game (online_game_controller.ts): brought to what Lichess says, heard as it is played. */
    const heard = (moves: readonly Uci[], known: Known, beat: number | null = 400) => teller.show(bringTo(after(moves), moves, 'white', known), beat);
    const show = (tab: { aside?: boolean; visible?: boolean }) => {
        if (tab.aside !== undefined) app.hortusAside = tab.aside;
        if (tab.visible !== undefined) page.visibilityState = tab.visible ? 'visible' : 'hidden';
        page.dispatchEvent(new Event(tab.aside === undefined ? 'visibilitychange' : 'hortus:tab'));
    };

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
        vi.stubGlobal('requestAnimationFrame', (draw: () => void) => setTimeout(draw, 16));
        vi.stubGlobal('cancelAnimationFrame', (frame: ReturnType<typeof setTimeout>) => clearTimeout(frame));
        page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
        app = {};
        vibrations = [];
        sounds = 0;
        page.addEventListener('haptic', (event) => vibrations.push((event as CustomEvent<{ cue: string }>).detail.cue));
        vi.stubGlobal('document', page);
        vi.stubGlobal('window', app);
        const node = { type: '', connect: (to: unknown) => to, start: () => void sounds++, stop: () => undefined, frequency: { value: 0 }, gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined } };
        vi.stubGlobal('AudioContext', class {
            state = 'running';
            currentTime = 0;
            createOscillator = () => node;
            createGain = () => node;
        });
        const feedback = new WebFeedback({ sound: true, haptics: true });
        board = new FakeBoard();
        told = [];
        teller = new MoveTeller(board, (move) => {
            told.push(move?.san ?? null);
            if (move) feedback.play(moveCue(move));
        });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('a game of eighty moves opens with one vibration and one sound, once its board has been seen', async () => {
        heard(LONG, nothing);
        expect(board.calls).toEqual(['laid']);
        await vi.advanceTimersByTimeAsync(300);
        expect(vibrations).toEqual([]);
        await vi.advanceTimersByTimeAsync(300);
        expect(board.calls).toEqual(['laid', 'e7e5']);
        expect(vibrations).toEqual(['move']);
        expect(sounds).toBe(1);
        expect(places(board.chess.fen())).toBe(at(LONG));
    });

    it('back in the app after eighty moves, one vibration and one sound as well', async () => {
        heard(LONG, { moves: [], shown: at([]), seen: at([]) }, 0);
        await vi.advanceTimersByTimeAsync(1000);
        expect(board.calls).toEqual(['laid', 'e7e5']);
        expect(vibrations).toEqual(['move']);
        expect(sounds).toBe(1);
    });

    it('nothing is played on a tab that is not shown: the move waits for its board to be looked at', async () => {
        show({ aside: true });
        heard(SPANISH, nothing);
        await vi.advanceTimersByTimeAsync(5000);
        expect(told).toEqual([]);
        show({ aside: false });
        await vi.advanceTimersByTimeAsync(200);
        // Left again too soon: it still waits.
        show({ aside: true });
        await vi.advanceTimersByTimeAsync(5000);
        expect(told).toEqual([]);
        show({ aside: false });
        await vi.advanceTimersByTimeAsync(600);
        expect(told).toEqual(['a6']);
        expect(vibrations).toHaveLength(1);
        show({ visible: false });
        show({ visible: true });
        await vi.advanceTimersByTimeAsync(5000);
        expect(told).toEqual(['a6']);
    });

    it('a game with a clock does not wait: its move is heard wherever the player looks', () => {
        show({ visible: false });
        heard(SPANISH, nothing, null);
        expect(told).toEqual(['a6']);
    });

    it('told the same again while it waits, a move keeps its turn', async () => {
        heard(SPANISH, nothing);
        await vi.advanceTimersByTimeAsync(300);
        heard(SPANISH, { moves: SPANISH, shown: places(board.chess.fen()), seen: null });
        await vi.advanceTimersByTimeAsync(150);
        expect(told).toEqual(['a6']);
        await vi.advanceTimersByTimeAsync(1000);
        expect(told).toEqual(['a6']);
    });

    it('left for something else, the move is not played any more', async () => {
        heard(SPANISH, nothing);
        const settled = vi.fn();
        void teller.settled.then(settled);
        expect(teller.isWaiting).toBe(true);
        teller.drop();
        await vi.advanceTimersByTimeAsync(1000);
        expect(teller.isWaiting).toBe(false);
        expect(settled).toHaveBeenCalledOnce();
        expect(told).toEqual([]);
        expect(vibrations).toEqual([]);
    });
});
