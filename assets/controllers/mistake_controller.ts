import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { BoardView } from '../chess/ui/BoardView.ts';
import { StockfishEngine } from '../chess/infrastructure/StockfishEngine.ts';
import { winPercent } from '../chess/domain/WinningChances.ts';
import { turnOf, type Uci } from '../chess/domain/types.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { frenchSan } from '../chess/ui/MoveList.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';

/**
 * "Mes erreurs": the positions where the player went wrong in their games, served again. The engine's
 * move is the answer, but any move nearly as good (within 3 points of winning chances) counts too.
 */
interface Mistake {
    id: number;
    fen: string;
    played: string;
    best: Uci;
    resultUrl: string;
    opponent: string;
    moveLabel: string;
}

export default class extends Controller<HTMLElement> {
    static targets = ['board', 'title', 'text', 'context', 'counter', 'actions', 'next', 'empty'];
    static values = { mistakes: Array, doneUrl: String };

    declare readonly boardTarget: HTMLElement;
    declare readonly titleTarget: HTMLElement;
    declare readonly textTarget: HTMLElement;
    declare readonly contextTarget: HTMLElement;
    declare readonly counterTarget: HTMLElement;
    declare readonly actionsTarget: HTMLElement;
    declare readonly nextTarget: HTMLButtonElement;
    declare readonly mistakesValue: Mistake[];
    declare readonly doneUrlValue: string;

    private board: BoardView | null = null;
    private engine: StockfishEngine | null = null;
    private index = 0;
    private answered = false;

    connect(): void {
        this.engine = new StockfishEngine();
        this.load();
    }

    disconnect(): void {
        this.board?.destroy();
        this.engine?.terminate();
    }

    next(): void {
        this.index++;
        if (this.index >= this.mistakesValue.length) {
            visit(this.doneUrlValue);
            return;
        }
        this.load();
    }

    showAnswer(): void {
        const mistake = this.current();
        if (!mistake || !this.board) return;
        this.board.setShapes([this.board.arrow(mistake.best, 'green')]);
        if (!this.answered) void this.record(false);
    }

    private load(): void {
        const mistake = this.current();
        if (!mistake) return;
        this.answered = false;
        this.board?.destroy();
        this.board = new BoardView(this.boardTarget, {
            fen: mistake.fen,
            orientation: turnOf(mistake.fen),
            movable: turnOf(mistake.fen),
            settings: playerSettings(),
            onMove: (uci) => void this.onMove(uci),
        });
        this.counterTarget.textContent = `${this.index + 1} / ${this.mistakesValue.length}`;
        this.contextTarget.textContent = `Contre ${mistake.opponent} · tu avais joué ${frenchSan(mistake.moveLabel)}`;
        this.titleTarget.textContent = 'Trouve mieux';
        this.textTarget.textContent = 'Dans la partie, ce coup t’a coûté cher. Quel était le bon ?';
        this.element.dataset.tone = 'neutral';
        this.nextTarget.hidden = true;
    }

    private async onMove(uci: Uci): Promise<void> {
        const mistake = this.current();
        if (!mistake || !this.board || !this.engine) return;
        const move = this.board.chess.history({ verbose: true }).at(-1);
        if (move) feedback().play(moveCue(move));
        this.board.setMovable('none');
        let good = uci === mistake.best;
        if (!good) {
            this.textTarget.textContent = 'Le moteur regarde ton coup…';
            const fenAfter = this.board.chess.fen();
            // One search at a time: the engine stops the running one when a new one starts.
            const bestEval = await this.engine.search(mistake.fen, { depth: 14 });
            const mine = await this.engine.search(fenAfter, { depth: 14 });
            const best = bestEval.lines[0];
            const reply = mine.lines[0];
            if (best && reply) {
                // The reply is evaluated for the opponent: the player's chances are the rest.
                good = winPercent(best) - (100 - winPercent(reply)) <= 3;
            }
        }
        if (good) {
            feedback().play('success');
            this.titleTarget.textContent = uci === mistake.best ? 'Exactement !' : 'Très bien !';
            this.textTarget.textContent = uci === mistake.best ? 'C’est le coup du moteur.' : 'Pas le coup du moteur, mais tout aussi bon.';
            this.element.dataset.tone = 'good';
        } else {
            feedback().play('error');
            this.titleTarget.textContent = 'Pas encore';
            this.textTarget.textContent = 'Voici le coup qu’il fallait jouer.';
            this.element.dataset.tone = 'bad';
            this.board.setShapes([this.board.arrow(mistake.best, 'green')]);
        }
        this.nextTarget.hidden = false;
        if (!this.answered) await this.record(good);
    }

    private async record(found: boolean): Promise<void> {
        const mistake = this.current();
        if (!mistake) return;
        this.answered = true;
        this.nextTarget.hidden = false;
        const answer = await postJson<{ reward: Reward; mastered: boolean }>(mistake.resultUrl, { found }).catch(() => null);
        if (answer?.mastered) this.textTarget.textContent += ' Erreur corrigée : elle quitte ta liste.';
        celebrate(answer?.reward);
    }

    private current(): Mistake | undefined {
        return this.mistakesValue[this.index];
    }
}
