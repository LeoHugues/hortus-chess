import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { BoardView } from '../chess/ui/BoardView.ts';
import { StockfishEngine } from '../chess/infrastructure/StockfishEngine.ts';
import { winPercent } from '../chess/domain/WinningChances.ts';
import { turnOf, type Uci } from '../chess/domain/types.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { frenchSan } from '../chess/ui/MoveList.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, confetti, type Reward } from '../chess/ui/Celebration.ts';
import { Coach, REACTION_DELAY } from '../chess/ui/Coach.ts';
import { mistakeAnswer, mistakeChecking, mistakeFound, mistakeMissed, mistakeStart } from '../chess/domain/Michel.ts';
import { Chess } from 'chess.js';
import { parseUci } from '../chess/domain/types.ts';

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

/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['board', 'frame', 'coach', 'context', 'counter', 'progress', 'answer', 'next'];
    static values = { mistakes: Array, doneUrl: String };

    declare readonly boardTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly coachTarget: HTMLElement;
    declare readonly contextTarget: HTMLElement;
    declare readonly counterTarget: HTMLElement;
    declare readonly progressTarget: HTMLElement;
    declare readonly answerTarget: HTMLButtonElement;
    declare readonly nextTarget: HTMLButtonElement;
    declare readonly mistakesValue: Mistake[];
    declare readonly doneUrlValue: string;

    private board: BoardView | null = null;
    private engine: StockfishEngine | null = null;
    private index = 0;
    private answered = false;
    private coach!: Coach;

    connect(): void {
        this.coach = new Coach(this.coachTarget);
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
            visit(this.doneUrlValue, { action: 'replace' });
            return;
        }
        this.load();
    }

    showAnswer(): void {
        const mistake = this.current();
        if (!mistake || !this.board) return;
        this.board.setShapes([this.board.arrow(mistake.best, 'green')]);
        this.board.setMovable('none');
        this.coach.say(mistakeAnswer(this.bestSan(mistake)));
        this.answerTarget.disabled = true;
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
        this.progressTarget.style.width = `${(this.index / this.mistakesValue.length) * 100}%`;
        this.contextTarget.textContent = `Contre ${mistake.opponent} · ${turnOf(mistake.fen) === 'white' ? 'les Blancs jouent' : 'les Noirs jouent'}`;
        this.coach.say(mistakeStart(mistake.opponent, `<strong>${frenchSan(mistake.moveLabel)}</strong>`));
        this.answerTarget.disabled = false;
        this.nextTarget.disabled = true;
    }

    private async onMove(uci: Uci): Promise<void> {
        const mistake = this.current();
        if (!mistake || !this.board || !this.engine) return;
        const move = this.board.chess.history({ verbose: true }).at(-1);
        if (move) feedback().play(moveCue(move));
        this.board.setMovable('none');
        let good = uci === mistake.best;
        this.answerTarget.disabled = true;
        if (!good) {
            this.coach.say(mistakeChecking(), { animate: false });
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
        this.found = good ? (uci === mistake.best ? 'exact' : 'good') : null;
        if (good) {
            feedback().play('success');
            this.coach.say(mistakeFound(uci === mistake.best, false), { delay: REACTION_DELAY });
        } else {
            feedback().play('error');
            this.coach.say(mistakeMissed(this.bestSan(mistake)), { delay: REACTION_DELAY });
            this.board.setShapes([this.board.arrow(mistake.best, 'green')]);
            this.frameTarget.classList.remove('is-shaken');
            void this.frameTarget.offsetWidth;
            this.frameTarget.classList.add('is-shaken');
        }
        this.nextTarget.disabled = false;
        if (!this.answered) await this.record(good);
    }

    private found: 'exact' | 'good' | null = null;

    /** The engine's move, as a French move ("Cf3"), bold for Michel's bubble. */
    private bestSan(mistake: Mistake): string {
        try {
            const move = new Chess(mistake.fen).move(parseUci(mistake.best));
            return `<strong>${frenchSan(move.san)}</strong>`;
        } catch {
            return 'un autre coup';
        }
    }

    private async record(found: boolean): Promise<void> {
        const mistake = this.current();
        if (!mistake) return;
        this.answered = true;
        this.nextTarget.disabled = false;
        const answer = await postJson<{ reward: Reward; mastered: boolean }>(mistake.resultUrl, { found }).catch(() => null);
        if (answer?.mastered && this.found) {
            this.coach.say(mistakeFound(this.found === 'exact', true), { animate: false });
            window.setTimeout(() => confetti(), 300);
        }
        celebrate(answer?.reward);
    }

    private current(): Mistake | undefined {
        return this.mistakesValue[this.index];
    }
}
