import { Controller } from '@hotwired/stimulus';
import type { Move } from 'chess.js';
import { BoardView } from '../chess/ui/BoardView.ts';
import { LichessData } from '../chess/infrastructure/LichessData.ts';
import { bestReply, goalReached, goodMoves, keepsGoal, spoiledBecause, verdict, type EndgameGoal, type TablebaseAnswer } from '../chess/domain/Endgame.ts';
import { opposite, turnOf, type Color, type Uci } from '../chess/domain/types.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, confetti, type Reward } from '../chess/ui/Celebration.ts';
import { Coach, lines, REACTION_DELAY } from '../chess/ui/Coach.ts';
import { boardPill } from '../chess/ui/BoardPill.ts';
import { escapeHtml, type Mood, type Tone } from '../chess/domain/Speech.ts';
import { openSheet } from '../chess/ui/sheets.ts';

/** How long the opponent "thinks" before its reply, for the player to see their own move land (ms). */
const REPLY_DELAY = 450;

/**
 * A theoretical endgame against Lichess's tablebase. Each move of the player is judged by its verdict: one
 * that lets the win (or the draw) slip is taken back, the coach saying why; the others get the tablebase's
 * best reply, the longest defence when lost. The goal reached, the endgame is saved as done.
 */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['board', 'frame', 'coach', 'verdict', 'hint', 'takeBack', 'finishButton', 'finish', 'finishCoach'];
    static values = { fen: String, goal: String, moves: Number, title: String, body: String, hint: String, success: String, doneUrl: String };

    declare readonly boardTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly coachTarget: HTMLElement;
    declare readonly verdictTarget: HTMLElement;
    declare readonly hintTarget: HTMLButtonElement;
    declare readonly takeBackTarget: HTMLButtonElement;
    declare readonly finishButtonTarget: HTMLButtonElement;
    declare readonly finishTarget: HTMLDialogElement;
    declare readonly finishCoachTarget: HTMLElement;
    declare readonly fenValue: string;
    declare readonly goalValue: EndgameGoal;
    declare readonly movesValue: number;
    declare readonly titleValue: string;
    declare readonly bodyValue: string;
    declare readonly hintValue: string;
    declare readonly successValue: string;
    declare readonly doneUrlValue: string;

    private board: BoardView | null = null;
    private readonly tablebase = new LichessData();
    private coach!: Coach;
    /** The position where the player is to move, and the tablebase's answer for it. */
    private position = '';
    private lastMove: Uci | null = null;
    private answer: TablebaseAnswer | null = null;
    private playerMoves = 0;
    private done = false;
    /** Bumped on each restart: an answer arriving for an earlier attempt is dropped. */
    private attempt = 0;

    connect(): void {
        this.coach = new Coach(this.coachTarget);
        void this.restart();
    }

    disconnect(): void {
        this.attempt++;
        this.board?.destroy();
    }

    get player(): Color {
        return turnOf(this.fenValue);
    }

    async restart(): Promise<void> {
        const attempt = ++this.attempt;
        this.board?.destroy();
        this.board = new BoardView(this.boardTarget, {
            fen: this.fenValue,
            orientation: this.player,
            movable: 'none',
            settings: playerSettings(),
            onMove: (uci, move) => void this.played(uci, move),
        });
        this.playerMoves = 0;
        this.done = false;
        this.takeBackTarget.hidden = true;
        this.finishButtonTarget.hidden = true;
        this.hintTarget.hidden = false;
        this.hintTarget.disabled = false;
        this.say(this.titleValue, this.bodyValue, 'think', null, 'read');
        await this.reach(this.fenValue, null, attempt);
    }

    hint(): void {
        if (!this.board || !this.answer || this.done) return;
        const best = goodMoves(this.goalValue, this.answer)[0];
        if (best) this.board.setShapes([this.board.arrow(best, 'hint')]);
        // The endgame's hint is about its first move; afterwards, the arrow says it all.
        this.say('Indice', this.playerMoves === 0 ? this.hintValue : 'La flèche montre le meilleur coup selon la table de finales.', 'think', 'sun', 'read');
    }

    /** Takes back the move that spoiled the goal: the player tries again from the same position. */
    takeBack(): void {
        if (!this.board) return;
        this.board.setPosition(this.position, this.lastMove);
        this.board.setShapes([]);
        this.takeBackTarget.hidden = true;
        this.hintTarget.hidden = false;
        this.board.setMovable(this.player);
        this.say('À toi', this.bodyValue, 'think', null, 'read');
    }

    finish(): void {
        if (this.finishTarget.open) return;
        openSheet(this.finishTarget);
        new Coach(this.finishCoachTarget).say({ text: escapeHtml(this.successValue), mood: 'cheer' });
        confetti();
    }

    private async played(uci: Uci, move: Move): Promise<void> {
        const board = this.board;
        if (!board || this.done) return;
        const attempt = this.attempt;
        feedback().play(moveCue(move));
        board.setMovable('none');
        board.setShapes([]);
        const after = await this.tablebase.tablebase(board.chess.fen());
        if (attempt !== this.attempt) return;
        if (!after) {
            this.unreachable();
            board.setPosition(this.position, this.lastMove);
            board.setMovable(this.player);
            return;
        }
        if (!keepsGoal(this.goalValue, after.category)) {
            feedback().play('error');
            this.say('Pas ce coup-là', spoiledBecause(this.goalValue, after.category, board.chess.isStalemate()), 'oops', 'bad');
            this.hintTarget.hidden = true;
            this.takeBackTarget.hidden = false;
            return;
        }
        this.playerMoves++;
        if (this.reached(Boolean(move.promotion))) return;

        const reply = bestReply(after);
        if (!reply) return;
        await new Promise((resolve) => window.setTimeout(resolve, REPLY_DELAY));
        if (attempt !== this.attempt) return;
        const answer = board.play(reply);
        feedback().play(moveCue(answer));
        if (this.reached(false)) return;
        await this.reach(board.chess.fen(), reply, attempt);
        if (this.goalValue === 'draw' && attempt === this.attempt) {
            const left = this.movesValue - this.playerMoves;
            this.say(`Encore ${left} coup${left > 1 ? 's' : ''} à tenir`, this.bodyValue, 'think', null, 'update');
        }
    }

    /** The player to move in this position: the tablebase's verdict, then the board is theirs. */
    private async reach(fen: string, lastMove: Uci | null, attempt: number): Promise<void> {
        this.position = fen;
        this.lastMove = lastMove;
        this.answer = await this.tablebase.tablebase(fen);
        if (attempt !== this.attempt) return;
        if (!this.answer) {
            this.unreachable();
            return;
        }
        this.verdictTarget.textContent = verdict(this.answer);
        this.board?.setMovable(this.player);
    }

    /** Whether the goal is reached in the position on the board; if so, the endgame is done. */
    private reached(promoted: boolean): boolean {
        const chess = this.board!.chess;
        const theirs = opposite(this.player) === 'white' ? 'w' : 'b';
        const theirPieces = chess.board().flat().filter((square) => square?.color === theirs).length;
        const position = { theirPieces, checkmate: chess.isCheckmate(), deadDraw: chess.isDraw() || chess.isStalemate(), promoted };
        if (!goalReached(this.goalValue, position, this.playerMoves, this.movesValue)) return false;
        this.succeed();
        return true;
    }

    private succeed(): void {
        this.done = true;
        this.board?.setMovable('none');
        this.board?.setShapes([]);
        this.verdictTarget.textContent = '';
        feedback().play('success');
        boardPill(this.frameTarget, lines().STEP.solved, 'good', 900);
        this.say(lines().STEP.solved, this.successValue, 'cheer', 'good');
        this.hintTarget.hidden = true;
        this.finishButtonTarget.hidden = false;
        void postJson<{ reward: Reward | null }>(this.doneUrlValue, {}).then((answer) => celebrate(answer?.reward)).catch(() => null);
        window.setTimeout(() => this.finish(), 1100);
    }

    private unreachable(): void {
        this.say('Lichess ne répond pas', 'La table de finales de Lichess ne répond pas. Vérifie ta connexion, puis recommence.', 'oops', 'bad');
    }

    private say(title: string, body: string, mood: Mood, tone: Tone = null, how: 'react' | 'read' | 'update' = 'react'): void {
        this.coach.say({ text: escapeHtml(body), mood, tone }, { title, delay: how === 'react' ? REACTION_DELAY : 0, animate: how !== 'update' });
    }
}
