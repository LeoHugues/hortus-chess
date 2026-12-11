import { Controller } from '@hotwired/stimulus';
import { Chess } from 'chess.js';
import { BoardView } from '../chess/ui/BoardView.ts';
import { renderMoveList } from '../chess/ui/MoveList.ts';
import { LichessBoard } from '../chess/infrastructure/LichessBoard.ts';
import { Clock, formatClock } from '../chess/domain/Clock.ts';
import { opposite, parseUci, type Color, type Uci } from '../chess/domain/types.ts';
import type { OnlineGameFull, OnlineGameState } from '../chess/ports/OnlineGame.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';
import { toast } from '../chess/ui/Toast.ts';

/**
 * A game played on Lichess from the app: the board follows the game's stream, the player's moves are
 * sent to Lichess. When the game ends it is fetched by the server, kept and rewarded.
 */
const STATUS_TEXT: Record<string, string> = {
    mate: 'par mat',
    resign: 'par abandon',
    outoftime: 'au temps',
    timeout: 'l’adversaire est parti',
    stalemate: 'par pat',
    draw: 'nulle',
    aborted: 'partie annulée',
    noStart: 'partie annulée',
    cheat: 'tricherie détectée',
    variantEnd: 'fin de partie',
};

export default class extends Controller<HTMLElement> {
    static targets = ['board', 'moves', 'status', 'clockTop', 'clockBottom', 'nameTop', 'nameBottom', 'ratingTop', 'ratingBottom', 'drawOffer', 'takebackOffer', 'abort', 'resign', 'claim', 'result', 'resultTitle', 'resultText', 'reviewLink'];
    static values = { gameId: String, username: String, finishedUrl: String };

    declare readonly boardTarget: HTMLElement;
    declare readonly movesTarget: HTMLElement;
    declare readonly statusTarget: HTMLElement;
    declare readonly clockTopTarget: HTMLElement;
    declare readonly clockBottomTarget: HTMLElement;
    declare readonly nameTopTarget: HTMLElement;
    declare readonly nameBottomTarget: HTMLElement;
    declare readonly ratingTopTarget: HTMLElement;
    declare readonly ratingBottomTarget: HTMLElement;
    declare readonly drawOfferTarget: HTMLElement;
    declare readonly takebackOfferTarget: HTMLElement;
    declare readonly abortTarget: HTMLButtonElement;
    declare readonly resignTarget: HTMLButtonElement;
    declare readonly claimTarget: HTMLButtonElement;
    declare readonly resultTarget: HTMLDialogElement;
    declare readonly resultTitleTarget: HTMLElement;
    declare readonly resultTextTarget: HTMLElement;
    declare readonly reviewLinkTarget: HTMLAnchorElement;
    declare readonly gameIdValue: string;
    declare readonly usernameValue: string;
    declare readonly finishedUrlValue: string;

    private lichess!: LichessBoard;
    private board: BoardView | null = null;
    private game: OnlineGameFull | null = null;
    private chess = new Chess();
    private color: Color = 'white';
    private clock: Clock | null = null;
    private ticker = 0;
    private moves: Uci[] = [];
    private finished = false;

    connect(): void {
        const token = document.querySelector<HTMLMetaElement>('meta[name="lichess-token"]')?.content;
        if (!token) {
            this.statusTarget.textContent = 'Relie ton compte Lichess pour jouer en ligne.';
            return;
        }
        this.lichess = new LichessBoard(token);
        this.lichess.follow(this.gameIdValue, {
            full: (game) => this.onFull(game),
            state: (state) => this.onState(state),
            opponentGone: (gone, seconds) => this.onOpponentGone(gone, seconds),
            disconnected: () => {
                if (!this.finished) this.statusTarget.textContent = 'Reconnexion…';
            },
        });
        this.ticker = window.setInterval(() => this.renderClocks(), 200);
    }

    disconnect(): void {
        this.lichess?.unfollow();
        window.clearInterval(this.ticker);
        this.board?.destroy();
    }

    // —— Actions ——

    async resign(): Promise<void> {
        if (playerSettings().confirmResign && !window.confirm('Abandonner la partie ?')) return;
        await this.act(() => this.lichess.resign(this.gameIdValue));
    }

    async abort(): Promise<void> {
        await this.act(() => this.lichess.abort(this.gameIdValue));
    }

    async offerDraw(): Promise<void> {
        await this.act(() => this.lichess.draw(this.gameIdValue, true));
        toast('Nulle proposée.');
    }

    async acceptDraw(): Promise<void> {
        await this.act(() => this.lichess.draw(this.gameIdValue, true));
    }

    async declineDraw(): Promise<void> {
        await this.act(() => this.lichess.draw(this.gameIdValue, false));
    }

    async proposeTakeback(): Promise<void> {
        await this.act(() => this.lichess.takeback(this.gameIdValue, true));
        toast('Reprise demandée.');
    }

    async acceptTakeback(): Promise<void> {
        await this.act(() => this.lichess.takeback(this.gameIdValue, true));
    }

    async declineTakeback(): Promise<void> {
        await this.act(() => this.lichess.takeback(this.gameIdValue, false));
    }

    async claimVictory(): Promise<void> {
        await this.act(() => this.lichess.claimVictory(this.gameIdValue));
    }

    flip(): void {
        this.board?.flip();
        this.renderPlayers();
    }

    // —— The stream ——

    private onFull(game: OnlineGameFull): void {
        this.game = game;
        const me = this.usernameValue.toLowerCase();
        this.color = game.black.name.toLowerCase() === me ? 'black' : 'white';
        if (game.clock) {
            this.clock = new Clock(game.clock.initial, game.clock.increment);
        }
        this.board?.destroy();
        this.board = new BoardView(this.boardTarget, {
            fen: game.initialFen,
            orientation: this.color,
            movable: 'none',
            settings: playerSettings(),
            onMove: (uci) => void this.onPlayerMove(uci),
        });
        this.moves = [];
        this.chess = new Chess(game.initialFen);
        this.renderPlayers();
        this.onState(game.state);
    }

    private onState(state: OnlineGameState): void {
        if (!this.board || !this.game) return;
        // Moves not yet shown are played on the board; a takeback rebuilds it.
        const known = this.moves;
        const isContinuation = state.moves.length >= known.length && known.every((m, i) => state.moves[i] === m);
        if (!isContinuation) {
            this.chess = new Chess(this.game.initialFen);
            state.moves.forEach((m) => this.chess.move(parseUci(m)));
            this.board.setPosition(this.chess.fen(), state.moves.at(-1) ?? null);
        } else {
            for (const uci of state.moves.slice(known.length)) {
                const move = this.chess.move(parseUci(uci));
                if (this.board.chess.fen() !== this.chess.fen()) this.board.play(uci);
                feedback().play(moveCue(move));
            }
        }
        this.moves = [...state.moves];
        const turn: Color = this.chess.turn() === 'w' ? 'white' : 'black';
        this.clock?.sync(state.wtime, state.btime, state.status === 'started' && state.moves.length >= 2 ? turn : null);
        const playing = state.status === 'started';
        this.board.setMovable(playing ? this.color : 'none');
        this.drawOfferTarget.hidden = !(playing && state.drawOffer === opposite(this.color));
        this.takebackOfferTarget.hidden = !(playing && state.takebackOffer === opposite(this.color));
        this.abortTarget.hidden = !(playing && state.moves.length < 2);
        this.resignTarget.hidden = !(playing && state.moves.length >= 2);
        renderMoveList(this.movesTarget, this.chess.history().map((san) => ({ san })), this.chess.history().length, () => undefined);
        if (playing) {
            this.statusTarget.textContent = turn === this.color ? (this.chess.inCheck() ? 'Échec ! À toi de jouer' : 'À toi de jouer') : 'Au tour de l’adversaire';
        } else {
            void this.onFinished(state);
        }
        this.renderClocks();
    }

    private onOpponentGone(gone: boolean, seconds: number | null): void {
        this.claimTarget.hidden = !(gone && seconds === 0);
        if (gone && seconds !== null && seconds > 0) {
            this.statusTarget.textContent = `L’adversaire est parti. Victoire réclamable dans ${seconds} s.`;
        }
    }

    private async onPlayerMove(uci: Uci): Promise<void> {
        try {
            await this.lichess.move(this.gameIdValue, uci);
        } catch (error) {
            toast(error instanceof Error ? error.message : 'Coup refusé.', 'error');
            this.board?.setPosition(this.chess.fen(), this.moves.at(-1) ?? null);
            this.board?.setMovable(this.color);
        }
    }

    private async onFinished(state: OnlineGameState): Promise<void> {
        if (this.finished) return;
        this.finished = true;
        this.lichess.unfollow();
        this.clock?.stop();
        feedback().play('end');
        const how = STATUS_TEXT[state.status] ?? state.status;
        const title = state.winner === null ? (state.status === 'aborted' || state.status === 'noStart' ? 'Partie annulée' : 'Nulle') : state.winner === this.color ? 'Victoire !' : 'Défaite';
        this.statusTarget.textContent = `${title} · ${how}`;
        this.resultTitleTarget.textContent = title;
        this.resultTextTarget.textContent = how;
        this.resultTarget.showModal();
        if (state.status === 'aborted' || state.status === 'noStart') return;
        try {
            // Lichess needs a moment before the finished game can be exported.
            await new Promise((resolve) => setTimeout(resolve, 1500));
            const saved = await postJson<{ reviewUrl: string | null; reward: Reward }>(this.finishedUrlValue, {});
            if (saved.reviewUrl) {
                this.reviewLinkTarget.href = saved.reviewUrl;
                this.reviewLinkTarget.hidden = false;
            }
            celebrate(saved.reward);
        } catch {
            // The game will come with the next import.
        }
    }

    private async act(action: () => Promise<void>): Promise<void> {
        try {
            await action();
        } catch (error) {
            toast(error instanceof Error ? error.message : 'Lichess a refusé.', 'error');
        }
    }

    // —— Display ——

    private renderPlayers(): void {
        if (!this.game || !this.board) return;
        const bottom = this.board.orientation;
        const top = opposite(bottom);
        const player = (color: Color) => this.game![color];
        this.nameTopTarget.textContent = [player(top).title, player(top).name].filter(Boolean).join(' ');
        this.nameBottomTarget.textContent = [player(bottom).title, player(bottom).name].filter(Boolean).join(' ');
        this.ratingTopTarget.textContent = player(top).rating?.toString() ?? '';
        this.ratingBottomTarget.textContent = player(bottom).rating?.toString() ?? '';
    }

    private renderClocks(): void {
        if (!this.board) return;
        if (!this.clock) {
            this.clockTopTarget.hidden = this.clockBottomTarget.hidden = true;
            return;
        }
        const state = this.clock.state();
        const bottom = this.board.orientation;
        const top = opposite(bottom);
        this.clockTopTarget.textContent = formatClock(state[top]);
        this.clockBottomTarget.textContent = formatClock(state[bottom]);
        this.clockTopTarget.classList.toggle('is-running', state.running === top);
        this.clockBottomTarget.classList.toggle('is-running', state.running === bottom);
        this.clockBottomTarget.classList.toggle('is-low', state[bottom] < 20_000);
    }
}
