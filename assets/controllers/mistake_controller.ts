import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { Chess } from 'chess.js';
import { BoardView } from '../chess/ui/BoardView.ts';
import { BoardArrows } from '../chess/ui/BoardArrows.ts';
import { StockfishEngine } from '../chess/infrastructure/StockfishEngine.ts';
import { winPercent } from '../chess/domain/WinningChances.ts';
import { type Evaluation, parseUci, turnOf, type Uci } from '../chess/domain/types.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { frenchSan } from '../chess/ui/MoveList.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, confetti, type Reward } from '../chess/ui/Celebration.ts';
import { Coach, REACTION_DELAY } from '../chess/ui/Coach.ts';
import { openSheet } from '../chess/ui/sheets.ts';
import { toast } from '../chess/ui/Toast.ts';
import { mistakeAnswer, mistakeChecking, mistakeFound, mistakeStart, puzzleHint, puzzleRetry } from '../chess/domain/Michel.ts';
import { hintOf, gameIdea } from '../chess/domain/coach/PuzzleCoach.ts';
import { explainBest, explainWrong } from '../chess/domain/coach/Refutation.ts';

/**
 * "Mes erreurs": the positions where the player went wrong in their games, served again. The engine's
 * move is the answer, but any move nearly as good (within 3 points of winning chances) counts too. A wrong move is
 * answered (what the opponent plays then), and can be tried again; the first verdict is the one that counts.
 * The same screen serves a step of the session, and a position sent by a friend.
 */
interface Mistake {
    id: number;
    fen: string;
    /** The move played in the game, in SAN. */
    played: string;
    best: Uci;
    resultUrl: string;
    opponent: string;
    moveLabel: string;
    motif: string | null;
    /** The friend who sent it, if any. */
    friend?: string;
    /** The game, to read the opponent's last move from; null when it is not the player's own. */
    pgn: string | null;
    ply: number;
    /** The engine's lines the review kept: its best move first, and the answer to the move played. */
    line: Uci[] | null;
    reply: Uci[] | null;
    gameUrl?: string;
}

interface Answer {
    reward: Reward;
    mastered: boolean;
    rest?: number | null;
}

type State = 'playing' | 'checking' | 'failed' | 'done';
/** What « Comprendre » shows: the right move, then the one played in the game. */
type Page = 'best' | 'played';

/** A move this close to the engine's (points of winning chances) is as good. */
const AS_GOOD = 3;
const SEARCH = { depth: 14, movetime: 1500 };

/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['board', 'arrows', 'frame', 'coach', 'context', 'counter', 'progress', 'playing', 'failed', 'done', 'hint', 'explain', 'game', 'share', 'friends'];
    static values = { mistakes: Array, doneUrl: String, sendUrl: String };

    declare readonly boardTarget: HTMLElement;
    declare readonly arrowsTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly coachTarget: HTMLElement;
    declare readonly contextTarget: HTMLElement;
    declare readonly counterTargets: HTMLElement[];
    declare readonly progressTargets: HTMLElement[];
    declare readonly playingTarget: HTMLElement;
    declare readonly failedTarget: HTMLElement;
    declare readonly doneTarget: HTMLElement;
    declare readonly hintTarget: HTMLButtonElement;
    declare readonly explainTarget: HTMLButtonElement;
    declare readonly gameTargets: HTMLAnchorElement[];
    declare readonly friendsTarget: HTMLDialogElement;
    declare readonly mistakesValue: Mistake[];
    declare readonly doneUrlValue: string;
    declare readonly sendUrlValue: string;

    private board: BoardView | null = null;
    private arrows!: BoardArrows;
    private engine: StockfishEngine | null = null;
    private coach!: Coach;
    /** Read once: Stimulus makes new objects each time the value is read, and « still the same one? » compares them. */
    private mistakes: Mistake[] = [];
    private index = 0;
    private recorded = false;
    private hints = 0;
    private page: Page | null = null;
    /** The engine's own line of the position, once it was asked for. */
    private evaluation: Promise<Evaluation | null> | null = null;

    connect(): void {
        this.mistakes = this.mistakesValue;
        this.coach = new Coach(this.coachTarget);
        this.arrows = new BoardArrows(this.arrowsTarget, (marks) => this.board?.paint(marks));
        this.load();
    }

    disconnect(): void {
        this.board?.destroy();
        this.engine?.terminate();
        this.engine = null;
        this.arrowsTarget.replaceChildren();
    }

    next(): void {
        this.index++;
        if (this.index >= this.mistakes.length) {
            visit(this.doneUrlValue, { action: 'replace' });
            return;
        }
        this.load();
    }

    /** Help, a step at a time: the idea when it has a name, the piece to move, then the arrow. */
    hint(): void {
        const mistake = this.current();
        if (!mistake || !this.board) return;
        const idea = hintOf(this.motif(mistake));
        const steps = idea ? 3 : 2;
        if (this.hints >= steps) return;
        this.hints++;
        this.hintTarget.disabled = this.hints >= steps;
        if (idea && this.hints === 1) {
            this.coach.say(idea);
            return;
        }
        const level = (idea ? this.hints - 1 : this.hints) as 1 | 2;
        if (level === 1) this.board.mark([mistake.best.slice(0, 2)]);
        else this.board.setShapes([this.board.arrow(mistake.best, 'paleBlue')]);
        this.coach.say(puzzleHint(level));
    }

    retry(): void {
        const mistake = this.current();
        if (!mistake || !this.board) return;
        this.arrows.clear();
        this.board.setShapes([]);
        this.board.setPosition(mistake.fen);
        this.board.setMovable(turnOf(mistake.fen));
        this.show('playing');
        this.coach.say(puzzleRetry());
    }

    showAnswer(): void {
        const mistake = this.current();
        if (!mistake || !this.board) return;
        this.arrows.clear();
        this.board.setPosition(mistake.fen);
        this.board.setShapes([this.board.arrow(mistake.best, 'green')]);
        this.board.setMovable('none');
        this.coach.say(mistakeAnswer(this.bestSan(mistake)));
        this.show('done');
        void this.record(false);
    }

    /** « Comprendre »: why the right move is right, then what the one of the game allowed; and again. */
    async explain(): Promise<void> {
        const mistake = this.current();
        if (!mistake || !this.board) return;
        this.page = this.page === 'best' ? 'played' : 'best';
        this.renderExplain();
        const page = this.page;
        this.board.setShapes([]);
        this.arrows.clear();
        let said;
        if (page === 'best') {
            this.board.setPosition(mistake.fen);
            said = explainBest(mistake.fen, await this.line(mistake), this.before(mistake));
        } else {
            const game = new Chess(mistake.fen);
            const played = game.move(mistake.played.replace(/^\d+[.…]+\s*/, ''));
            this.board.setPosition(game.fen(), played.lan);
            const answer = mistake.reply ? { pv: mistake.reply, cp: null, mate: null } : await this.search(game.fen());
            said = explainWrong(mistake.fen, played.lan, answer ?? { pv: [], cp: null, mate: null });
        }
        // Another tap, or another position, meanwhile.
        if (this.page !== page || this.current() !== mistake || !this.board) return;
        this.coach.say(said, { animate: false });
        this.arrows.draw(said.shapes, this.board.orientation, { delay: 200 });
    }

    /** « Défier »: the position sent to a friend, who tries to do better. */
    share(): void {
        openSheet(this.friendsTarget);
    }

    async send(event: Event & { params: { friend: number } }): Promise<void> {
        const mistake = this.current();
        const button = event.currentTarget as HTMLButtonElement;
        if (!mistake) return;
        button.disabled = true;
        try {
            const { sent } = await postJson<{ sent: string }>(this.sendUrlValue, { mistake: mistake.id, friend: event.params.friend });
            toast(`Position envoyée à ${sent}.`);
            this.friendsTarget.close();
        } catch (error) {
            toast(error instanceof Error ? error.message : 'La position n’est pas partie.', 'error');
        }
        button.disabled = false;
    }

    private load(): void {
        const mistake = this.current();
        if (!mistake) return;
        this.recorded = false;
        this.hints = 0;
        this.page = null;
        this.evaluation = null;
        this.hintTarget.disabled = false;
        this.arrows.clear();
        this.board?.destroy();
        this.board = new BoardView(this.boardTarget, {
            fen: mistake.fen,
            orientation: turnOf(mistake.fen),
            movable: turnOf(mistake.fen),
            settings: playerSettings(),
            onMove: (uci) => void this.onMove(uci),
        });
        const side = turnOf(mistake.fen) === 'white' ? 'les Blancs jouent' : 'les Noirs jouent';
        if (mistake.opponent) this.contextTarget.textContent = `Contre ${mistake.opponent} · ${side}`;
        this.counterTargets.forEach((target) => (target.textContent = `${this.index + 1} / ${this.mistakes.length}`));
        this.progressTargets.forEach((target) => (target.style.width = `${(this.index / this.mistakes.length) * 100}%`));
        this.gameTargets.forEach((link) => {
            link.hidden = !mistake.gameUrl;
            if (mistake.gameUrl) link.href = `${mistake.gameUrl}?coup=${mistake.ply}`;
        });
        this.coach.say(mistakeStart(mistake.opponent, `<strong>${frenchSan(mistake.moveLabel)}</strong>`, Math.random, mistake.friend));
        this.renderExplain();
        this.show('playing');
        // Ready by the time a move is played: Michel then answers sooner.
        void this.evaluate(mistake).catch(() => null);
    }

    private async onMove(uci: Uci): Promise<void> {
        const mistake = this.current();
        if (!mistake || !this.board) return;
        const move = this.board.chess.history({ verbose: true }).at(-1);
        if (move) feedback().play(moveCue(move));
        this.board.setMovable('none');
        this.board.setShapes([]);
        if (uci === mistake.best || this.board.chess.isCheckmate()) {
            this.succeed(true);
            return;
        }
        this.show('checking');
        this.coach.say(mistakeChecking(), { animate: false });
        const best = await this.evaluate(mistake);
        const reply = this.board.chess.isGameOver() ? null : await this.search(this.board.chess.fen());
        if (this.current() !== mistake || !this.board) return;
        // The reply is evaluated for the opponent: the player's chances are the rest.
        if (best && reply && winPercent(best) - (100 - winPercent(reply)) <= AS_GOOD) {
            this.succeed(false);
            return;
        }
        feedback().play('error');
        const said = explainWrong(mistake.fen, uci, reply ?? { pv: [], cp: null, mate: null });
        this.coach.say(said, { delay: REACTION_DELAY });
        this.board.setShapes([this.board.circle(uci.slice(2, 4), 'red')]);
        this.arrows.draw(said.shapes, this.board.orientation, { delay: 200 });
        this.frameTarget.classList.remove('is-shaken');
        void this.frameTarget.offsetWidth;
        this.frameTarget.classList.add('is-shaken');
        this.show('failed');
        void this.record(false);
    }

    private succeed(exact: boolean): void {
        feedback().play('success');
        this.show('done');
        this.coach.say(mistakeFound(exact, false), { delay: REACTION_DELAY });
        void this.record(true, exact);
    }

    /** The first verdict, and only that one. */
    private async record(found: boolean, exact = true): Promise<void> {
        const mistake = this.current();
        if (!mistake || this.recorded) return;
        this.recorded = true;
        const answer = await postJson<Answer>(mistake.resultUrl, { found, helped: this.hints > 0, motif: this.motif(mistake) }).catch(() => null);
        if (!answer) {
            toast('Le résultat n’a pas été enregistré.', 'error');
            return;
        }
        if (found && this.current() === mistake && this.page === null && (answer.mastered || answer.rest)) {
            this.coach.say(mistakeFound(exact, answer.mastered, answer.rest), { animate: false });
            if (answer.mastered) window.setTimeout(() => confetti(), 300);
        }
        celebrate(answer.reward, { later: true });
    }

    private show(state: State): void {
        this.element.dataset.state = state;
        this.playingTarget.hidden = state !== 'playing' && state !== 'checking';
        this.playingTarget.inert = state === 'checking';
        this.failedTarget.hidden = state !== 'failed';
        this.doneTarget.hidden = state !== 'done';
    }

    private renderExplain(): void {
        const step = this.page === null ? 'start' : this.page === 'best' ? 'next' : 'again';
        this.explainTarget.querySelectorAll<HTMLElement>('[data-step]').forEach((part) => (part.hidden = part.dataset.step !== step));
    }

    /** The idea missed: the one the review found, else read from the line it kept. */
    private motif(mistake: Mistake): string | null {
        if (mistake.motif) return mistake.motif;
        const before = this.before(mistake);
        return before && mistake.line ? gameIdea(before.fen, [before.uci, ...mistake.line]) : null;
    }

    /** The opponent's move that led to the position. */
    private before(mistake: Mistake): { fen: string; uci: Uci } | null {
        if (!mistake.pgn || mistake.ply < 2) return null;
        try {
            const game = new Chess();
            game.loadPgn(mistake.pgn);
            const last = game.history({ verbose: true })[mistake.ply - 2];
            return last ? { fen: last.before, uci: last.lan } : null;
        } catch {
            return null;
        }
    }

    /** The right move and what follows: the review's line, else the engine's. */
    private async line(mistake: Mistake): Promise<readonly Uci[]> {
        if (mistake.line) return mistake.line;
        const pv = (await this.evaluate(mistake))?.pv ?? [];
        return pv[0] === mistake.best ? pv : [mistake.best];
    }

    private evaluate(mistake: Mistake): Promise<Evaluation | null> {
        this.evaluation ??= this.search(mistake.fen);
        return this.evaluation;
    }

    private async search(fen: string): Promise<Evaluation | null> {
        this.engine ??= new StockfishEngine();
        return (await this.engine.search(fen, SEARCH)).lines[0] ?? null;
    }

    /** The engine's move, as a French move ("Cf3"), bold for Michel's bubble. */
    private bestSan(mistake: Mistake): string {
        try {
            return `<strong>${frenchSan(new Chess(mistake.fen).move(parseUci(mistake.best)).san)}</strong>`;
        } catch {
            return 'un autre coup';
        }
    }

    private current(): Mistake | undefined {
        return this.mistakes[this.index];
    }
}
