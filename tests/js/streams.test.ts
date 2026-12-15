import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LichessBoard } from '../../assets/chess/infrastructure/LichessBoard.ts';
import { SilenceGuard } from '../../assets/chess/infrastructure/SilenceGuard.ts';

/** A game's stream as Lichess holds it open: what is sent is decided by the test, it never ends by itself. */
function openStream(signal: AbortSignal) {
    let out!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (controller) => void (out = controller) });
    signal.addEventListener('abort', () => {
        try {
            out.error(new DOMException('Aborted', 'AbortError'));
        } catch {
            // Closed already.
        }
    });
    return { response: new Response(body), send: (line: unknown) => out.enqueue(new TextEncoder().encode(`${line === '' ? '' : JSON.stringify(line)}\n`)) };
}

const full = (moves: string) => ({ type: 'gameFull', id: 'corresp1', white: { name: 'moi' }, black: { name: 'Margot' }, state: { moves, status: 'started' } });

describe('the game stream', () => {
    let streams: ReturnType<typeof openStream>[];
    const settle = () => vi.advanceTimersByTimeAsync(1);

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('window', globalThis);
        streams = [];
        vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
            const stream = openStream(init.signal!);
            streams.push(stream);
            return stream.response;
        }));
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    const follow = () => {
        const listener = { full: vi.fn(), state: vi.fn(), disconnected: vi.fn() };
        const board = new LichessBoard('token');
        board.follow('corresp1', listener);
        return { board, listener };
    };

    it('is opened again at once on coming back to the app, with what was missed', async () => {
        const { board, listener } = follow();
        await settle();
        streams[0]!.send(full('e2e4'));
        await settle();
        board.renew();
        await settle();
        expect(streams).toHaveLength(2);
        streams[1]!.send(full('e2e4 e7e5'));
        await settle();
        expect(listener.full).toHaveBeenLastCalledWith(expect.objectContaining({ state: expect.objectContaining({ moves: ['e2e4', 'e7e5'] }) }));
        expect(listener.disconnected).not.toHaveBeenCalled();
        board.unfollow();
    });

    it('is opened again when it falls silent, not while Lichess keeps it alive', async () => {
        const { board } = follow();
        await settle();
        for (let i = 0; i < 10; i++) {
            streams[0]!.send('');
            await vi.advanceTimersByTimeAsync(15_000);
        }
        expect(streams).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(50_000);
        expect(streams).toHaveLength(2);
        board.unfollow();
    });

    it('stays closed once the game is left', async () => {
        const { board } = follow();
        await settle();
        board.unfollow();
        board.renew();
        await vi.advanceTimersByTimeAsync(120_000);
        expect(streams).toHaveLength(1);
    });

    it('waits longer and longer when Lichess refuses, and stops waiting on coming back', async () => {
        const refused = vi.fn(async () => new Response('', { status: 502 }));
        vi.stubGlobal('fetch', refused);
        const { board, listener } = follow();
        await settle();
        expect(listener.disconnected).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1_000 + 2_000 + 10);
        expect(refused).toHaveBeenCalledTimes(3);
        board.renew();
        await settle();
        expect(refused).toHaveBeenCalledTimes(4);
        board.unfollow();
    });
});

describe('a search taken up again', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('opens the game that started meanwhile, not one already under way', async () => {
        const fetched = vi.fn(async () => Response.json({ nowPlaying: [{ gameId: 'ancienne' }, { gameId: 'nouvelle' }] }));
        vi.stubGlobal('fetch', fetched);
        const id = await new LichessBoard('token').seek(10, 0, false, new AbortController().signal, new Set(['ancienne']));
        expect(id).toBe('nouvelle');
        expect(fetched).toHaveBeenCalledTimes(1); // no new search sent
    });
});

describe('SilenceGuard', () => {
    it('calls only after the silence, counted again from each word', () => {
        vi.useFakeTimers();
        const onSilence = vi.fn();
        const guard = new SilenceGuard(1_000, onSilence);
        guard.heard();
        vi.advanceTimersByTime(900);
        guard.heard();
        vi.advanceTimersByTime(900);
        expect(onSilence).not.toHaveBeenCalled();
        vi.advanceTimersByTime(200);
        expect(onSilence).toHaveBeenCalledTimes(1);
        guard.heard();
        guard.stop();
        vi.advanceTimersByTime(5_000);
        expect(onSilence).toHaveBeenCalledTimes(1);
        vi.useRealTimers();
    });
});
