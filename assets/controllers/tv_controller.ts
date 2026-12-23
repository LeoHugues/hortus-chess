import { Controller } from '@hotwired/stimulus';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import { effectOn, MOVE_MS, MoveEffects } from '../chess/ui/MoveEffects.ts';
import { LichessData } from '../chess/infrastructure/LichessData.ts';
import { formatClock } from '../chess/domain/Clock.ts';
import { RETURN } from '../chess/ui/news.ts';
import { playerSettings } from '../chess/ui/page.ts';

/**
 * Lichess TV: the featured game of a channel, live, with the players and their clocks. Or, with a game's id, that
 * game alone (a friend's, from the home page), seen from the side of the player followed.
 */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['board', 'top', 'bottom', 'topClock', 'bottomClock', 'status'];
    static values = { channel: { type: String, default: 'best' }, game: { type: String, default: '' }, follow: { type: String, default: '' } };

    declare readonly boardTarget: HTMLElement;
    declare readonly topTarget: HTMLElement;
    declare readonly bottomTarget: HTMLElement;
    declare readonly topClockTarget: HTMLElement;
    declare readonly bottomClockTarget: HTMLElement;
    declare readonly statusTarget: HTMLElement;
    declare readonly channelValue: string;
    declare readonly gameValue: string;
    declare readonly followValue: string;

    private ground: Api | null = null;
    private effects: MoveEffects | null = null;
    private controller: AbortController | null = null;
    private clocks = { white: 0, black: 0, at: 0, turn: 'white' as 'white' | 'black' };
    private ticker = 0;
    private orientation: 'white' | 'black' = 'white';

    connect(): void {
        this.ground = Chessground(this.boardTarget, { viewOnly: true, coordinates: false, animation: { duration: MOVE_MS } });
        this.effects = new MoveEffects(this.ground, playerSettings().effects);
        this.tune();
        // Back in the app: the feed was cut meanwhile.
        document.addEventListener(RETURN, this.tune);
        this.ticker = window.setInterval(() => this.renderClocks(), 250);
    }

    disconnect(): void {
        document.removeEventListener(RETURN, this.tune);
        this.controller?.abort();
        window.clearInterval(this.ticker);
        this.effects?.destroy();
        this.ground?.destroy();
    }

    /** The channel's feed, from its current position. */
    private readonly tune = (): void => {
        this.controller?.abort();
        const controller = new AbortController();
        this.controller = controller;
        const data = new LichessData();
        if (this.gameValue) {
            this.statusTarget.textContent = 'Connexion à la partie…';
            data.game(this.gameValue, (event) => {
                if (!controller.signal.aborted) this.onGameEvent(event);
            }, controller.signal).then(() => {
                if (!controller.signal.aborted) this.over();
            }).catch(() => {
                if (!controller.signal.aborted) this.statusTarget.textContent = 'Lichess ne répond pas.';
            });
            return;
        }
        this.statusTarget.textContent = 'Connexion à Lichess TV…';
        data.tv(this.channelValue, (event) => {
            if (!controller.signal.aborted) this.onEvent(event);
        }, controller.signal).catch(() => {
            if (!controller.signal.aborted) this.statusTarget.textContent = 'Lichess TV ne répond pas.';
        });
    };

    /** A game's stream: the game first, as the TV's « featured » (the followed player at the bottom), then its moves. */
    private onGameEvent(event: Record<string, any>): void {
        if (event.players) {
            const players = event.players as Record<'white' | 'black', any>;
            const follow = this.followValue.toLowerCase();
            const orientation = players.black?.user?.id === follow || players.black?.user?.name?.toLowerCase() === follow ? 'black' : 'white';
            const fen = event.fen ?? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
            this.onEvent({ t: 'featured', d: {
                orientation, fen,
                players: (['white', 'black'] as const).map((color) => ({ color, user: players[color]?.user, rating: players[color]?.rating, seconds: color === 'white' ? event.wc : event.bc })),
            } });
            // No clock yet (none before the first move, none by correspondence): none shown.
            if (event.wc == null) {
                this.clocks.at = 0;
                this.topClockTarget.textContent = this.bottomClockTarget.textContent = '–:––';
            }
            if (event.lastMove) this.ground?.set({ lastMove: [event.lastMove.slice(0, 2) as Key, event.lastMove.slice(2, 4) as Key] });
            if (event.status && !['created', 'started'].includes(event.status.name ?? event.status)) this.over();
        } else if (event.fen) {
            this.onEvent({ t: 'fen', d: event });
        }
    }

    /** The game is over: the clocks stop. */
    private over(): void {
        this.clocks.at = 0;
        this.topClockTarget.classList.remove('is-running');
        this.bottomClockTarget.classList.remove('is-running');
        this.statusTarget.textContent = 'La partie est terminée.';
    }

    private onEvent(event: Record<string, any>): void {
        if (!this.ground) return;
        if (event.t === 'featured') {
            const data = event.d;
            this.orientation = data.orientation === 'black' ? 'black' : 'white';
            this.ground.set({ fen: data.fen, orientation: this.orientation, lastMove: undefined });
            const player = (color: string) => data.players.find((p: any) => p.color === color);
            const label = (p: any) => `${p?.user?.title ? p.user.title + ' ' : ''}${p?.user?.name ?? 'Anonyme'} · ${p?.rating ?? ''}`;
            const top = this.orientation === 'white' ? 'black' : 'white';
            this.topTarget.textContent = label(player(top));
            this.bottomTarget.textContent = label(player(this.orientation));
            this.clocks = { white: (player('white')?.seconds ?? 0) * 1000, black: (player('black')?.seconds ?? 0) * 1000, at: performance.now(), turn: String(data.fen).split(' ')[1] === 'b' ? 'black' : 'white' };
            this.statusTarget.textContent = '';
        } else if (event.t === 'fen') {
            const data = event.d;
            const lm: string = data.lm ?? '';
            const effect = lm.length >= 4 ? effectOn(this.ground, lm.slice(0, 2), lm.slice(2, 4)) : null;
            this.ground.set({ fen: data.fen, ...(lm.length >= 4 ? { lastMove: [lm.slice(0, 2) as Key, lm.slice(2, 4) as Key] } : {}) });
            if (effect) this.effects?.show(effect);
            this.clocks = { white: (data.wc ?? 0) * 1000, black: (data.bc ?? 0) * 1000, at: performance.now(), turn: String(data.fen).split(' ')[1] === 'b' ? 'black' : 'white' };
        }
    }

    private renderClocks(): void {
        if (!this.clocks.at) return;
        const elapsed = performance.now() - this.clocks.at;
        const left = (color: 'white' | 'black') => this.clocks[color] - (this.clocks.turn === color ? elapsed : 0);
        const top = this.orientation === 'white' ? 'black' : 'white';
        this.topClockTarget.textContent = formatClock(left(top));
        this.bottomClockTarget.textContent = formatClock(left(this.orientation));
        this.topClockTarget.classList.toggle('is-running', this.clocks.turn === top);
        this.bottomClockTarget.classList.toggle('is-running', this.clocks.turn === this.orientation);
    }
}
