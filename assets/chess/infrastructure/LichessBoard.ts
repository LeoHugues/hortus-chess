import type { OnlineGameFull, OnlineGameGateway, OnlineGameListener, OnlineGameState, OnlinePlayer, Seeker } from '../ports/OnlineGame.ts';
import type { Color, Uci } from '../domain/types.ts';
import { readNdjson } from './Ndjson.ts';

/**
 * Playing on Lichess through its Board API (https://lichess.org/api#tag/Board), straight from the
 * browser with the player's own token: the game is a stream of JSON lines held open.
 */
const LICHESS = 'https://lichess.org';

type Json = Record<string, any>;

export class LichessBoard implements OnlineGameGateway, Seeker {
    private controller: AbortController | null = null;

    constructor(private readonly token: string) {}

    follow(gameId: string, listener: OnlineGameListener): void {
        this.unfollow();
        const controller = new AbortController();
        this.controller = controller;
        const connect = async (attempt: number): Promise<void> => {
            try {
                const response = await fetch(`${LICHESS}/api/board/game/stream/${gameId}`, { headers: this.headers(), signal: controller.signal });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                await readNdjson<Json>(response, (event) => {
                    if (event.type === 'gameFull') listener.full(toFull(event));
                    else if (event.type === 'gameState') listener.state(toState(event));
                    else if (event.type === 'chatLine' && event.room === 'player') listener.chat?.(event.username, event.text);
                    else if (event.type === 'opponentGone') listener.opponentGone?.(event.gone, event.claimWinInSeconds ?? null);
                }, controller.signal);
            } catch {
                if (controller.signal.aborted) return;
            }
            if (controller.signal.aborted) return;
            // The stream closes when the game ends, or drops with the network: reconnect, slower each time.
            listener.disconnected();
            window.setTimeout(() => void connect(attempt + 1), Math.min(10_000, 1_000 * 2 ** attempt));
        };
        void connect(0);
    }

    unfollow(): void {
        this.controller?.abort();
        this.controller = null;
    }

    async move(gameId: string, uci: Uci, offeringDraw = false): Promise<void> {
        await this.post(`/api/board/game/${gameId}/move/${uci}${offeringDraw ? '?offeringDraw=true' : ''}`);
    }

    async resign(gameId: string): Promise<void> {
        await this.post(`/api/board/game/${gameId}/resign`);
    }

    async abort(gameId: string): Promise<void> {
        await this.post(`/api/board/game/${gameId}/abort`);
    }

    async draw(gameId: string, accept: boolean): Promise<void> {
        await this.post(`/api/board/game/${gameId}/draw/${accept ? 'yes' : 'no'}`);
    }

    async takeback(gameId: string, accept: boolean): Promise<void> {
        await this.post(`/api/board/game/${gameId}/takeback/${accept ? 'yes' : 'no'}`);
    }

    async claimVictory(gameId: string): Promise<void> {
        await this.post(`/api/board/game/${gameId}/claim-victory`);
    }

    /** The players' chat of the game so far (the stream brings the lines that follow). */
    async chat(gameId: string): Promise<{ user: string; text: string }[]> {
        const response = await fetch(`${LICHESS}/api/board/game/${gameId}/chat`, { headers: this.headers() });
        if (!response.ok) return [];
        const lines = (await response.json().catch(() => [])) as Json[];
        return Array.isArray(lines) ? lines.map((line) => ({ user: String(line.user ?? ''), text: String(line.text ?? '') })) : [];
    }

    async say(gameId: string, text: string): Promise<void> {
        await this.post(`/api/board/game/${gameId}/chat`, new URLSearchParams({ room: 'player', text }));
    }

    /**
     * A public seek: Lichess keeps the request open until someone accepts, and the game then appears
     * on the account's event stream, which is listened to meanwhile.
     */
    async seek(minutes: number, increment: number, rated: boolean, signal: AbortSignal): Promise<string> {
        const started = this.nextGameStart(signal);
        const body = new URLSearchParams({ rated: String(rated), time: String(minutes), increment: String(increment), variant: 'standard', color: 'random' });
        const seek = fetch(`${LICHESS}/api/board/seek`, { method: 'POST', headers: this.headers(), body, signal }).then(async (response) => {
            if (!response.ok) {
                const error = (await response.json().catch(() => ({}))) as Json;
                throw new Error(typeof error.error === 'string' ? error.error : 'Lichess a refusé la recherche.');
            }
        });
        return Promise.race([started, seek.then(() => started)]);
    }

    /**
     * The id of the next game that starts on the account (a seek met, a challenge accepted), read
     * from its event stream; a challenge declined rejects with Lichess's reason.
     */
    nextGameStart(signal: AbortSignal, challengeId: string | null = null): Promise<string> {
        const events = new AbortController();
        signal.addEventListener('abort', () => events.abort());
        return new Promise<string>((resolve, reject) => {
            fetch(`${LICHESS}/api/stream/event`, { headers: this.headers(), signal: events.signal })
                .then((response) => readNdjson<Json>(response, (event) => {
                    if (event.type === 'gameStart') {
                        events.abort();
                        resolve(String(event.game.gameId ?? event.game.id));
                    } else if (event.type === 'challengeDeclined' && challengeId && event.challenge?.id === challengeId) {
                        events.abort();
                        reject(new Error(event.challenge.declineReason ? `Défi refusé : ${event.challenge.declineReason}` : 'Défi refusé.'));
                    } else if (event.type === 'challengeCanceled' && challengeId && event.challenge?.id === challengeId) {
                        events.abort();
                        reject(new Error('Défi annulé.'));
                    }
                }, events.signal))
                .catch((error) => (events.signal.aborted ? undefined : reject(error)));
        });
    }

    private async post(path: string, body?: URLSearchParams): Promise<void> {
        const response = await fetch(LICHESS + path, { method: 'POST', headers: this.headers(), body: body ?? null });
        if (!response.ok) {
            const error = (await response.json().catch(() => ({}))) as Json;
            throw new Error(typeof error.error === 'string' ? error.error : `Lichess a refusé (${response.status}).`);
        }
    }

    private headers(): HeadersInit {
        return { Authorization: `Bearer ${this.token}` };
    }
}

function toPlayer(side: Json): OnlinePlayer {
    return {
        name: side.aiLevel ? `Stockfish niveau ${side.aiLevel}` : String(side.name ?? side.id ?? 'Anonyme'),
        rating: typeof side.rating === 'number' ? side.rating : null,
        title: side.title ?? null,
        aiLevel: side.aiLevel ?? null,
    };
}

function toState(state: Json): OnlineGameState {
    const drawOffer: Color | null = state.wdraw ? 'white' : state.bdraw ? 'black' : null;
    const takebackOffer: Color | null = state.wtakeback ? 'white' : state.btakeback ? 'black' : null;
    return {
        moves: String(state.moves ?? '').split(' ').filter(Boolean),
        wtime: Number(state.wtime ?? 0),
        btime: Number(state.btime ?? 0),
        status: String(state.status ?? 'started'),
        winner: state.winner ?? null,
        drawOffer,
        takebackOffer,
    };
}

function toFull(event: Json): OnlineGameFull {
    return {
        id: String(event.id),
        white: toPlayer(event.white ?? {}),
        black: toPlayer(event.black ?? {}),
        initialFen: event.initialFen && event.initialFen !== 'startpos' ? event.initialFen : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        clock: event.clock ? { initial: event.clock.initial, increment: event.clock.increment } : null,
        daysPerTurn: event.daysPerTurn ?? null,
        rated: Boolean(event.rated),
        speed: String(event.speed ?? ''),
        state: toState(event.state ?? {}),
    };
}
