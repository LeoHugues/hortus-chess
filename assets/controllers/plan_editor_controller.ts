import { Controller } from '@hotwired/stimulus';
import { Chess } from 'chess.js';
import { BoardView } from '../chess/ui/BoardView.ts';
import { frenchSan } from '../chess/ui/MoveList.ts';
import { boardPill } from '../chess/ui/BoardPill.ts';
import { toast } from '../chess/ui/Toast.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { MAX_PLANNED, type GamePoint, type PlannedMove } from '../chess/domain/Plan.ts';
import { answerElsewhere, linesOfPlan, planOfDraft, writeLine, type PlanDraft } from '../chess/domain/PlanLines.ts';
import { parseUci, type Color, type Uci } from '../chess/domain/types.ts';
import { openSheet } from '../chess/ui/sheets.ts';

/** What the game (online_game_controller.ts) gives the screen, and how it keeps the lines. */
export interface PlanRequest {
    point: GamePoint;
    me: Color;
    plan: PlannedMove[];
    opponent: string;
    /** The move planned « whatever he plays » (made on the board during the opponent's turn), kept apart. */
    anyway: PlannedMove | null;
    /** Keeps the plan (and plays `first` before): true once done. */
    keep: (first: Uci | null, plan: PlannedMove[]) => Promise<boolean>;
}

/** How long before the answer another line gives is played in this one. */
const ECHO_MS = 380;

/**
 * « Coups prévus »: a screen of its own over the game, for the answers planned ahead in a correspondence game.
 *
 * The board at the top, the lines under it (« Ligne 1 », « Ligne 2 »…), each the moves of both sides from the game
 * as it stands; under the thumb, « Supprimer le coup », « Ajouter une ligne » (the board back on the game's position)
 * and « Confirmer », which keeps every line at once. A position has one answer (chess/domain/PlanLines.ts): where
 * another line answers already, its answer is played here too, and a different one is refused.
 */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLDialogElement> {
    static targets = ['board', 'frame', 'guide', 'lines', 'card', 'anyway', 'deleteMove', 'addLine', 'confirm', 'leave', 'sub'];

    declare readonly boardTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly guideTarget: HTMLElement;
    declare readonly linesTarget: HTMLElement;
    declare readonly cardTarget: HTMLTemplateElement;
    declare readonly anywayTarget: HTMLTemplateElement;
    declare readonly deleteMoveTarget: HTMLButtonElement;
    declare readonly addLineTarget: HTMLButtonElement;
    declare readonly confirmTarget: HTMLButtonElement;
    declare readonly leaveTarget: HTMLElement;
    declare readonly subTarget: HTMLElement;

    private request: PlanRequest | null = null;
    private draft: PlanDraft = { first: null, lines: [[]] };
    private current = 0;
    private anyway: PlannedMove | null = null;
    /** The plan as it was opened: leaving without a change asks nothing. */
    private opened = '';
    private board: BoardView | null = null;
    private echo = 0;
    private busy = false;

    connect(): void {
        this.element.addEventListener('cancel', this.onCancel);
    }

    disconnect(): void {
        this.element.removeEventListener('cancel', this.onCancel);
        window.clearTimeout(this.echo);
        this.board?.destroy();
    }

    /** The screen opened on what is planned: each line in full, the last one on the board. */
    open(request: PlanRequest): void {
        this.request = request;
        const lines = linesOfPlan(request.point, request.me, request.plan);
        this.draft = { first: null, lines: lines.length ? lines : [[]] };
        this.current = this.draft.lines.length - 1;
        this.anyway = request.anyway;
        this.opened = this.signature();
        this.subTarget.textContent = `Contre ${request.opponent}`;
        this.leaveTarget.hidden = true;
        openSheet(this.element);
        // Drawn once the screen is shown: the board measures itself.
        this.board?.destroy();
        this.board = new BoardView(this.boardTarget, {
            fen: request.point.fen,
            orientation: request.me,
            movable: 'both',
            settings: playerSettings(),
            onMove: (uci, move) => this.onMove(uci, move),
        });
        this.show();
        feedback().play('select');
    }

    /** The game moved under the screen: the lines started from a position that is gone. */
    gameMoved(): void {
        if (!this.element.open) return;
        toast(`${this.request?.opponent ?? 'Ton adversaire'} a joué : rouvre les coups prévus sur la nouvelle position.`);
        this.close();
    }

    /** « Supprimer le coup »: the last move of the line; the player's own first move once every line is empty. */
    deleteMove(): void {
        this.stopEcho();
        const line = this.line();
        if (line.length) line.pop();
        else if (this.draft.first && this.draft.lines.every((l) => !l.length)) this.draft.first = null;
        else return;
        feedback().play('select');
        this.show();
    }

    /** « Ajouter une ligne »: a new line, from the game as it stands. */
    addLine(): void {
        this.stopEcho();
        if (!this.line().length) return;
        this.draft.lines = this.draft.lines.filter((l) => l.length);
        this.draft.lines.push([]);
        this.current = this.draft.lines.length - 1;
        feedback().play('select');
        this.show();
        this.linesTarget.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    /** « Confirmer »: every line kept at once, the screen closed. */
    async confirm(): Promise<void> {
        const request = this.request;
        if (!request || this.busy) return;
        this.stopEcho();
        if (this.signature() === this.opened) {
            this.close();
            return;
        }
        const plan = [...planOfDraft(request.point, request.me, this.draft, frenchSan), ...(this.anyway ? [this.anyway] : [])];
        if (plan.length > MAX_PLANNED) {
            toast(`Pas plus de ${MAX_PLANNED} coups prévus par partie.`, 'error');
            return;
        }
        this.busy = true;
        this.confirmTarget.disabled = true;
        try {
            if (await request.keep(this.draft.first, plan)) this.close();
        } finally {
            this.busy = false;
            this.confirmTarget.disabled = false;
        }
    }

    /** The way back: at once when nothing changed, else asked over the board. */
    back(): void {
        if (this.signature() === this.opened) this.close();
        else {
            this.leaveTarget.hidden = false;
            feedback().play('select');
        }
    }

    stay(): void {
        this.leaveTarget.hidden = true;
    }

    close(): void {
        this.stopEcho();
        this.leaveTarget.hidden = true;
        if (this.element.open) this.element.close();
    }

    flip(): void {
        feedback().play('select');
        this.board?.flip();
    }

    /** Back on Android, Échap: the same as the way back. */
    private readonly onCancel = (event: Event): void => {
        event.preventDefault();
        this.back();
    };

    private onMove(uci: Uci, move: { flags: string; san: string }): void {
        const request = this.request;
        if (!request) return;
        this.stopEcho();
        this.leaveTarget.hidden = true;
        // Whose move it was: the board has already played it.
        const myTurn = this.sideAt(this.played().length) === request.me;
        if (myTurn && this.draft.first === null && !this.played().length) {
            this.draft.first = uci;
        } else {
            // A position has one answer: the one another line gives, or none other.
            const elsewhere = myTurn ? answerElsewhere(request.point, request.me, this.draft, this.current) : null;
            if (elsewhere && elsewhere.uci !== uci) {
                this.show();
                const [answer] = writeLine(this.fenPoint(), request.me, [elsewhere.uci], frenchSan);
                boardPill(this.frameTarget, `Ligne ${elsewhere.line + 1} répond déjà ${answer?.san ?? ''} ici`, 'sun', 2400);
                feedback().play('error');
                return;
            }
            this.line().push(uci);
        }
        feedback().play(moveCue(move));
        this.render();
        this.answerAsElsewhere();
    }

    /** After the opponent's move, the answer another line gives in that position, played for the player. */
    private answerAsElsewhere(): void {
        const request = this.request;
        if (!request) return;
        const elsewhere = answerElsewhere(request.point, request.me, this.draft, this.current);
        if (!elsewhere) return;
        this.echo = window.setTimeout(() => {
            if (!this.board) return;
            const move = this.board.play(elsewhere.uci);
            this.line().push(elsewhere.uci);
            feedback().play(moveCue(move));
            boardPill(this.frameTarget, `Comme dans la ligne ${elsewhere.line + 1}`, null, 1400);
            this.render();
            this.answerAsElsewhere();
        }, ECHO_MS);
    }

    private stopEcho(): void {
        window.clearTimeout(this.echo);
    }

    private line(): Uci[] {
        return (this.draft.lines[this.current] ??= []);
    }

    /** Every move of the current line, from the game's position. */
    private played(index = this.current): Uci[] {
        const line = this.draft.lines[index] ?? [];
        return this.draft.first ? [this.draft.first, ...line] : line;
    }

    /** The board on the end of the current line. */
    private show(): void {
        if (!this.board || !this.request) return;
        const moves = this.played();
        const chess = new Chess(this.request.point.fen);
        moves.forEach((uci) => chess.move(parseUci(uci)));
        this.board.setPosition(chess.fen(), moves.at(-1) ?? null);
        this.render();
    }

    /** Who is to move after so many moves from the game's position. */
    private sideAt(moves: number): Color {
        const base: Color = this.request?.point.fen.split(' ')[1] === 'b' ? 'black' : 'white';
        return moves % 2 === 0 ? base : base === 'white' ? 'black' : 'white';
    }

    private fen(): string {
        return this.board?.chess.fen() ?? this.request?.point.fen ?? '';
    }

    /** The board's position, as a point the lines can be written from. */
    private fenPoint(): GamePoint {
        return { fen: this.fen(), ply: (this.request?.point.ply ?? 0) + this.played().length };
    }

    /** What is planned, to tell a change. */
    private signature(): string {
        if (!this.request) return '';
        const plan = planOfDraft(this.request.point, this.request.me, this.draft).map((m) => `${m.ply}${m.position}${m.uci}`).sort();
        return JSON.stringify([this.draft.first, plan, this.anyway?.uci ?? null]);
    }

    private render(): void {
        const request = this.request;
        if (!request) return;
        this.renderLines(request);
        const line = this.line();
        const first = this.draft.first;
        this.deleteMoveTarget.disabled = !line.length && !(first && this.draft.lines.every((l) => !l.length));
        this.addLineTarget.disabled = !line.length;
        this.guideTarget.textContent = this.guide(request);
    }

    /** Under the board, what to play next. */
    private guide(request: PlanRequest): string {
        const myTurn = this.sideAt(this.played().length) === request.me;
        const label = `Ligne ${this.current + 1}`;
        if (!this.played().length && myTurn) return 'D’abord ton coup : il part à la confirmation';
        if (!this.line().length) return `${label} · le coup que tu attends de ${request.opponent}`;
        if (myTurn) return `${label} · et là, que réponds-tu ?`;
        return `${label} · prévue. Continue, ou confirme`;
    }

    private renderLines(request: PlanRequest): void {
        const cards = this.draft.lines.map((moves, index) => {
            const card = (this.cardTarget.content.cloneNode(true) as DocumentFragment).firstElementChild as HTMLElement;
            const pick = card.querySelector<HTMLButtonElement>('.plan-card-pick')!;
            card.classList.toggle('is-current', index === this.current);
            card.querySelector('.plan-card-title')!.textContent = `Ligne ${index + 1}`;
            const list = card.querySelector<HTMLElement>('.plan-card-moves')!;
            const written = writeLine(request.point, request.me, this.played(index), frenchSan);
            if (!moves.length && !(this.draft.first && index === this.current)) {
                const empty = document.createElement('span');
                empty.className = 'plan-card-empty';
                empty.textContent = index === this.current ? 'Joue sur l’échiquier' : 'Vide';
                list.append(empty);
            }
            written.forEach((move, i) => {
                if (!moves.length && i === 0 && index !== this.current) return;
                const item = document.createElement('span');
                item.className = 'plan-move';
                item.dataset.side = i === 0 && this.draft.first ? 'now' : move.mine ? 'mine' : 'theirs';
                item.textContent = move.san;
                list.append(item);
            });
            pick.setAttribute('aria-label', `Ligne ${index + 1}${written.length ? ` : ${written.map((m) => m.san).join(' ')}` : ''}`);
            pick.addEventListener('click', () => this.select(index));
            const bin = card.querySelector<HTMLButtonElement>('.plan-card-remove')!;
            bin.setAttribute('aria-label', `Supprimer la ligne ${index + 1}`);
            bin.hidden = !moves.length;
            bin.addEventListener('click', () => this.removeLine(index));
            return card;
        });
        if (this.anyway) {
            const card = (this.anywayTarget.content.cloneNode(true) as DocumentFragment).firstElementChild as HTMLElement;
            card.querySelector('.plan-card-moves')!.textContent = this.anyway.label.replace(/ quoi qu.il joue$/, '');
            card.querySelector('.plan-card-remove')!.addEventListener('click', () => {
                this.anyway = null;
                feedback().play('select');
                this.render();
            });
            cards.push(card);
        }
        this.linesTarget.replaceChildren(...cards);
    }

    private select(index: number): void {
        if (index === this.current) return;
        this.stopEcho();
        // An empty line left behind is no line.
        const kept = this.draft.lines.filter((l, i) => l.length || i === index);
        this.current = kept.indexOf(this.draft.lines[index]!);
        this.draft.lines = kept;
        feedback().play('select');
        this.show();
    }

    private removeLine(index: number): void {
        this.stopEcho();
        this.draft.lines.splice(index, 1);
        if (!this.draft.lines.length) this.draft.lines.push([]);
        this.current = Math.min(index <= this.current ? Math.max(this.current - 1, 0) : this.current, this.draft.lines.length - 1);
        feedback().play('select');
        this.show();
    }
}
