import type { OnlineGameFull, OnlineGameGateway, OnlineGameListener, OnlineGameState, OnlinePlayer, Seeker } from '../ports/OnlineGame.ts';
import type { Color, Uci } from '../domain/types.ts';
import { readNdjson } from './Ndjson.ts';
import { SilenceGuard } from './SilenceGuard.ts';

/**
 * Playing on Lichess through its Board API (https://lichess.org/api#tag/Board), straight from the
 * browser with the player's own token: the game is a stream of JSON lines held open.
 */
const LICHESS = 'https://lichess.org';

/** A stream silent for that long is dead: Lichess sends an empty line every few seconds. */
const SILENCE = 45_000;
/** A move, an offer: no answer after that long, the player is told. */
const PATIENCE = 15_000;

type Json = Record<string, any>;

export class LichessBoard implements OnlineGameGateway, Seeker {
    private controller: AbortController | null = null;

    constructor(private readonly token: string) {}

    /**
     * The game's stream, opened again for as long as the game is followed: when it drops, when it falls silent
     * (the phone cuts it in the background without saying so), or when asked (renew).
     */
    follow(gameId: string, listener: OnlineGameListener): void {
        this.unfollow();
        const followed = new AbortController();
        this.controller = followed;
        void this.keepStreaming(gameId, listener, followed.signal);
    }

    unfollow(): void {
        this.controller?.abort();
        this.controller = null;
        this.renew = () => undefined;
    }

    /** Back in the app: the stream held open before is taken as dead, and opened again at once. */
    renew: () => void = () => undefined;

    private async keepStreaming(gameId: string, listener: OnlineGameListener, ended: AbortSignal): Promise<void> {
        let attempt = 0;
        while (!ended.aborted) {
            const link = new AbortController();
            const drop = (): void => link.abort();
            ended.addEventListener('abort', drop);
            // Dropped on purpose: opened again without a wait, and without a word unless that fails.
            let quietly = false;
            let wake = (): void => undefined;
            const reopen = (): void => {
                quietly = true;
                link.abort();
                wake();
            };
            const guard = new SilenceGuard(SILENCE, reopen);
            this.renew = reopen;
            guard.heard();
            try {
                const response = await fetch(`${LICHESS}/api/board/game/stream/${gameId}`, { headers: this.headers(), signal: link.signal });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                await readNdjson<Json>(response, (event) => {
                    if (link.signal.aborted) return;
                    if (event.type === 'gameFull') listener.full(toFull(event));
                    else if (event.type === 'gameState') listener.state(toState(event));
                    else if (event.type === 'chatLine' && event.room === 'player') listener.chat?.(event.username, event.text);
                    else if (event.type === 'opponentGone') listener.opponentGone?.(event.gone, event.claimWinInSeconds ?? null);
                }, link.signal, () => {
                    attempt = 0;
                    guard.heard();
                });
            } catch {
                // Dropped with the network, or refused: opened again below.
            }
            guard.stop();
            if (!ended.aborted && !quietly) {
                // The stream closes when the game ends, or drops with the network: reconnect, slower each time.
                listener.disconnected();
                const pause = Math.min(10_000, 1_000 * 2 ** attempt++);
                await new Promise<void>((resolve) => {
                    wake = resolve;
                    ended.addEventListener('abort', () => resolve(), { once: true });
                    window.setTimeout(resolve, pause);
                });
            }
            ended.removeEventListener('abort', drop);
        }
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

    async claimDraw(gameId: string): Promise<void> {
        await this.post(`/api/board/game/${gameId}/claim-draw`);
    }

    /** The players' chat of the game so far (the stream brings the lines that follow); null when Lichess does not say. */
    async chat(gameId: string): Promise<{ user: string; text: string }[] | null> {
        const response = await fetch(`${LICHESS}/api/board/game/${gameId}/chat`, { headers: this.headers() });
        if (!response.ok) return null;
        const lines = (await response.json().catch(() => [])) as Json[];
        return Array.isArray(lines) ? lines.map((line) => ({ user: String(line.user ?? ''), text: String(line.text ?? '') })) : [];
    }

    async say(gameId: string, text: string): Promise<void> {
        await this.post(`/api/board/game/${gameId}/chat`, new URLSearchParams({ room: 'player', text }));
    }

    /**
     * A public seek: Lichess keeps the request open until someone accepts, and the game then appears
     * on the account's event stream, which is listened to meanwhile.
     *
     * [known]: the games already under way when the player began to look (ongoingGames), the new one is the game
     * not among them. Given again when the search is taken up after a while away: the game may have started.
     */
    async seek(minutes: number, increment: number, rated: boolean, signal: AbortSignal, known: Set<string>): Promise<string> {
        const already = [...((await this.ongoingGames()) ?? [])].find((id) => !known.has(id));
        if (already) return already;
        signal.throwIfAborted();
        const started = this.nextGameStart(signal, null, known);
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
     *
     * The stream opens with the games already under way (correspondence ones included): those are not the
     * one awaited. With a challenge, only its own game is (a challenge's game takes its id).
     */
    nextGameStart(signal: AbortSignal, challengeId: string | null = null, known: Set<string> | null = null): Promise<string> {
        const events = new AbortController();
        signal.addEventListener('abort', () => events.abort());
        return new Promise<string>((resolve, reject) => {
            (known ? Promise.resolve(known) : this.ongoingGames())
                .then((ongoing) => ongoing ?? new Set<string>())
                .then((ongoing) => fetch(`${LICHESS}/api/stream/event`, { headers: this.headers(), signal: events.signal }).then((response) => readNdjson<Json>(response, (event) => {
                    if (event.type === 'gameStart') {
                        const gameId = String(event.game.gameId ?? event.game.id);
                        if (challengeId ? gameId !== challengeId : ongoing.has(gameId)) return;
                        events.abort();
                        resolve(gameId);
                    } else if (event.type === 'challengeDeclined' && challengeId && event.challenge?.id === challengeId) {
                        events.abort();
                        reject(new Error(event.challenge.declineReason ? `Défi refusé : ${event.challenge.declineReason}` : 'Défi refusé.'));
                    } else if (event.type === 'challengeCanceled' && challengeId && event.challenge?.id === challengeId) {
                        events.abort();
                        reject(new Error('Défi annulé.'));
                    }
                }, events.signal)))
                .catch((error) => (events.signal.aborted ? undefined : reject(error)));
        });
    }

    /** The ids of the games under way on the account; null when Lichess does not say. */
    async ongoingGames(): Promise<Set<string> | null> {
        const response = await fetch(`${LICHESS}/api/account/playing?nb=50`, { headers: this.headers() }).catch(() => null);
        const answer = response?.ok ? ((await response.json().catch(() => null)) as Json | null) : null;
        return Array.isArray(answer?.nowPlaying) ? new Set<string>(answer.nowPlaying.map((game: Json) => String(game.gameId))) : null;
    }

    /**
     * Challenges a player to a game with a clock, kept alive as long as the signal is not aborted (Lichess's
     * keepAliveStream: without it, a challenge expires after 20 seconds). [onCreated] gets the challenge's id
     * once Lichess has it; the promise ends with Lichess's last word: « accepted », « declined », « canceled »,
     * or null when the stream closed without one.
     */
    async challenge(
        username: string,
        clock: { limit: number; increment: number; color: string; rated: boolean },
        signal: AbortSignal,
        onCreated: (id: string) => void,
    ): Promise<string | null> {
        const body = new URLSearchParams({
            'clock.limit': String(clock.limit),
            'clock.increment': String(clock.increment),
            color: clock.color,
            rated: String(clock.rated),
            variant: 'standard',
            keepAliveStream: 'true',
        });
        const response = await fetch(`${LICHESS}/api/challenge/${encodeURIComponent(username)}`, { method: 'POST', headers: this.headers(), body, signal });
        if (!response.ok) {
            const error = (await response.json().catch(() => ({}))) as Json;
            throw new Error(lichessError(error, response.status));
        }
        let done: string | null = null;
        let created = false;
        await readNdjson<Json>(response, (line) => {
            if (typeof line.done === 'string') {
                done = line.done;
                return;
            }
            const challenge = (line.challenge ?? line) as Json;
            if (!created && typeof challenge.id === 'string') {
                created = true;
                onCreated(challenge.id);
            }
        }, signal);
        return done;
    }

    /** Whether a challenge sent still waits for its answer; null when Lichess does not say. */
    async isChallengePending(challengeId: string): Promise<boolean | null> {
        const response = await fetch(`${LICHESS}/api/challenge`, { headers: this.headers() }).catch(() => null);
        const answer = response?.ok ? ((await response.json().catch(() => null)) as Json | null) : null;
        return Array.isArray(answer?.out) ? answer.out.some((challenge: Json) => challenge.id === challengeId) : null;
    }

    async cancelChallenge(challengeId: string): Promise<void> {
        await this.post(`/api/challenge/${challengeId}/cancel`);
    }

    private async post(path: string, body?: URLSearchParams): Promise<void> {
        const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(PATIENCE) : null;
        const response = await fetch(LICHESS + path, { method: 'POST', headers: this.headers(), body: body ?? null, signal }).catch(() => {
            throw new Error('Lichess ne répond pas : vérifie ta connexion.');
        });
        if (!response.ok) {
            const error = (await response.json().catch(() => ({}))) as Json;
            throw new Error(typeof error.error === 'string' ? error.error : `Lichess a refusé (${response.status}).`);
        }
    }

    private headers(): HeadersInit {
        return { Authorization: `Bearer ${this.token}` };
    }
}

/** Lichess's error, as a sentence: its own words when it gave some, often an object of field errors. */
export function lichessError(error: Json, status: number): string {
    if (typeof error.error === 'string') return error.error;
    if (error.error && typeof error.error === 'object') {
        const first = Object.values(error.error as Json).flat()[0];
        if (typeof first === 'string') return first;
    }
    if (status === 404) return 'Ce joueur n’existe pas sur Lichess.';
    if (status === 429) return 'Lichess limite les défis : réessaie dans une minute.';
    return `Lichess a refusé le défi (${status}).`;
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
