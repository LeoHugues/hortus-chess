import { Controller } from '@hotwired/stimulus';
import { Chess, type Move } from 'chess.js';
import { BoardView } from '../chess/ui/BoardView.ts';
import { renderMoveList, frenchSan } from '../chess/ui/MoveList.ts';
import { renderEvalBar, toWhitePov } from '../chess/ui/EvalBar.ts';
import { StockfishEngine } from '../chess/infrastructure/StockfishEngine.ts';
import { LichessData, pieceCount, type ExplorerResult } from '../chess/infrastructure/LichessData.ts';
import { gameAccuracy, LABELS, review, type MoveClass, type PositionEval, type ReviewedPly } from '../chess/domain/Review.ts';
import { formatEvaluation, winPercent } from '../chess/domain/WinningChances.ts';
import type { Color, Evaluation, Uci } from '../chess/domain/types.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, confetti, type Reward } from '../chess/ui/Celebration.ts';
import { toast } from '../chess/ui/Toast.ts';
import { Coach } from '../chess/ui/Coach.ts';
import { analysing, commentMove, reviewStart, reviewSummary } from '../chess/domain/Michel.ts';

/**
 * The analysis screen: a game (or a position) to go through with the engine, the opening explorer and
 * the tablebase. For one of the player's games, the review with Michel: every move evaluated and
 * classified, then a summary (accuracies, the curve, the key moments, the count of each kind of move),
 * then the game replayed move by move, each one commented by Michel with its badge on the board.
 */
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** The sign of each class, as on the badges (and in chess books). */
export const GLYPHS: Record<MoveClass, string> = { best: '★', excellent: '!', good: '✓', inaccuracy: '?!', mistake: '?', blunder: '??', forced: '→' };
const SHOWN: MoveClass[] = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];

interface StoredPly {
    san: string;
    cp: number | null;
    mate: number | null;
    best: Uci | null;
    bestSan: string | null;
    class: MoveClass;
    loss: number;
}

type Accuracy = { white?: number | null; black?: number | null };

export default class extends Controller<HTMLElement> {
    static targets = ['board', 'frame', 'badges', 'evalBar', 'moves', 'lines', 'engineToggle', 'engineStatus', 'explorer', 'explorerTab', 'tablebase', 'panelTab', 'panelBody', 'coach', 'coachDock',
        'sheet', 'offer', 'progress', 'progressRing', 'progressValue', 'progressText', 'summary', 'summaryCoach', 'graph', 'moments', 'classTable', 'summaryButton', 'rerunButton', 'nextButton',
        'fenInput', 'pgnInput', 'importSheet'];
    static values = { pgn: String, fen: String, orientation: String, analysis: Array, accuracy: Object, saveUrl: String, player: String, result: String, autoReview: Boolean };

    declare readonly boardTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly badgesTarget: HTMLElement;
    declare readonly evalBarTarget: HTMLElement;
    declare readonly movesTarget: HTMLElement;
    declare readonly linesTarget: HTMLElement;
    declare readonly engineToggleTarget: HTMLInputElement;
    declare readonly engineStatusTarget: HTMLElement;
    declare readonly explorerTarget: HTMLElement;
    declare readonly tablebaseTarget: HTMLElement;
    declare readonly panelTabTargets: HTMLElement[];
    declare readonly panelBodyTargets: HTMLElement[];
    declare readonly coachTarget: HTMLElement;
    declare readonly hasCoachTarget: boolean;
    declare readonly coachDockTarget: HTMLElement;
    declare readonly hasSheetTarget: boolean;
    declare readonly sheetTarget: HTMLDialogElement;
    declare readonly offerTarget: HTMLElement;
    declare readonly progressTarget: HTMLElement;
    declare readonly progressRingTarget: HTMLElement;
    declare readonly progressValueTarget: HTMLElement;
    declare readonly progressTextTarget: HTMLElement;
    declare readonly summaryTarget: HTMLElement;
    declare readonly summaryCoachTarget: HTMLElement;
    declare readonly graphTarget: HTMLElement;
    declare readonly momentsTarget: HTMLElement;
    declare readonly classTableTarget: HTMLElement;
    declare readonly hasSummaryButtonTarget: boolean;
    declare readonly summaryButtonTarget: HTMLElement;
    declare readonly hasRerunButtonTarget: boolean;
    declare readonly rerunButtonTarget: HTMLButtonElement;
    declare readonly fenInputTarget: HTMLInputElement;
    declare readonly pgnInputTarget: HTMLTextAreaElement;
    declare readonly importSheetTarget: HTMLDialogElement;
    declare readonly pgnValue: string;
    declare readonly fenValue: string;
    declare readonly orientationValue: Color;
    declare readonly analysisValue: StoredPly[];
    declare readonly accuracyValue: Accuracy;
    declare readonly saveUrlValue: string;
    declare readonly autoReviewValue: boolean;
    declare readonly playerValue: string; // the reviewed player's colour ("white"/"black"), or "" for a free analysis
    declare readonly resultValue: string;

    private board!: BoardView;
    private coach: Coach | null = null;
    private engine: StockfishEngine | null = null;
    private lichessData!: LichessData;
    /** The line on the board: the starting position, then the moves (played or loaded). */
    private startFen = START;
    private moves: Move[] = [];
    private current = 0; // the ply shown (0: the start)
    private reviewed: StoredPly[] | null = null;
    private accuracy: Accuracy = {};
    private explorerDb: 'masters' | 'lichess' = 'lichess';
    private panelShown = 'engine';
    private searchId = 0;
    private reviewing = false;
    /** Whether the line is still the game's own (a review is saved only then). */
    private pristine = true;

    connect(): void {
        const token = document.querySelector<HTMLMetaElement>('meta[name="lichess-token"]')?.content ?? null;
        this.lichessData = new LichessData(token);
        this.load(this.pgnValue, this.fenValue);
        if (this.hasCoachTarget) this.coach = new Coach(this.coachTarget);
        this.board = new BoardView(this.boardTarget, {
            fen: this.fenAt(this.current),
            orientation: this.orientationValue || 'white',
            movable: 'both',
            settings: playerSettings(),
            onMove: (_uci, move) => this.onMove(move),
        });
        if (this.analysisValue.length) {
            this.reviewed = this.analysisValue;
            this.accuracy = this.accuracyValue;
        }
        // The engine runs by itself on a free analysis; on a game, Michel's review comes first.
        this.engineToggleTarget.checked = !this.playerValue;
        this.evalBarTarget.classList.toggle('is-flipped', this.board.orientation === 'black');
        this.show(this.current, true, false);
        this.element.addEventListener('keydown', this.onKey);
        if (this.hasSheetTarget) {
            // A tap outside the sheet closes it (not while Michel is working).
            this.sheetTarget.addEventListener('click', (event) => event.target === this.sheetTarget && !this.reviewing && this.sheetTarget.close());
            this.sheetTarget.addEventListener('cancel', (event) => this.reviewing && event.preventDefault());
        }
        if (this.hasSheetTarget && this.moves.length) {
            if (this.reviewed) {
                this.renderSummary(false);
                if (this.hasSummaryButtonTarget) this.summaryButtonTarget.hidden = false;
                this.openSheet('summary');
            } else if (this.autoReviewValue) {
                void this.runReview();
            } else {
                this.openSheet('offer');
            }
        }
    }

    disconnect(): void {
        this.engine?.terminate();
        this.board?.destroy();
        this.element.removeEventListener('keydown', this.onKey);
    }

    // —— Navigation ——

    first(): void { this.show(0); }
    previous(): void { this.show(Math.max(0, this.current - 1)); }
    next(): void { this.show(Math.min(this.moves.length, this.current + 1)); }
    last(): void { this.show(this.moves.length); }

    flip(): void {
        this.board.flip();
        this.evalBarTarget.classList.toggle('is-flipped', this.board.orientation === 'black');
        this.renderBadge(false);
    }

    toggleEngine(): void {
        this.analyse();
    }

    panel(event: Event): void {
        this.panelShown = (event.currentTarget as HTMLElement).dataset.panel ?? 'engine';
        this.panelTabTargets.forEach((tab) => tab.classList.toggle('is-active', tab.dataset.panel === this.panelShown));
        this.panelBodyTargets.forEach((body) => (body.hidden = body.dataset.panel !== this.panelShown));
        if (this.panelShown === 'explorer') void this.explore();
    }

    explorerSource(event: Event): void {
        this.explorerDb = (event.currentTarget as HTMLElement).dataset.db === 'masters' ? 'masters' : 'lichess';
        this.element.querySelectorAll<HTMLElement>('[data-db]').forEach((tab) => tab.classList.toggle('is-active', tab.dataset.db === this.explorerDb));
        void this.explore();
    }

    openImport(): void {
        this.importSheetTarget.showModal();
    }

    /** A PGN or a FEN pasted by the player. */
    import(event: Event): void {
        event.preventDefault();
        const pgn = this.pgnInputTarget.value.trim();
        const fen = this.fenInputTarget.value.trim();
        try {
            this.load(pgn, fen);
        } catch {
            toast('Ce PGN ou cette FEN n’est pas valide.', 'error');
            return;
        }
        this.reviewed = null;
        this.pristine = false;
        this.importSheetTarget.close();
        this.show(0);
    }

    copyFen(): void {
        void navigator.clipboard?.writeText(this.fenAt(this.current)).then(() => toast('FEN copiée.'));
    }

    copyPgn(): void {
        const chess = new Chess(this.startFen);
        this.moves.forEach((m) => chess.move(m.san));
        void navigator.clipboard?.writeText(chess.pgn()).then(() => toast('PGN copié.'));
    }

    // —— The review sheet ——

    openSummary(): void {
        if (this.reviewed) {
            this.renderSummary(true);
            this.openSheet('summary');
        } else {
            this.openSheet('offer');
        }
    }

    closeSummary(): void {
        if (this.hasSheetTarget) this.sheetTarget.close();
    }

    /** From the summary to the game, move by move, with Michel's comments. */
    startReview(event?: Event): void {
        this.closeSummary();
        const ply = Number((event?.currentTarget as HTMLElement | undefined)?.dataset.ply ?? 0);
        this.show(ply);
    }

    async runReview(): Promise<void> {
        if (!this.moves.length || this.reviewing) return;
        this.reviewing = true;
        this.engine ??= new StockfishEngine();
        this.engineToggleTarget.checked = false;
        this.analyse();
        if (this.hasRerunButtonTarget) this.rerunButtonTarget.disabled = true;
        this.openSheet('progress');
        const evals: PositionEval[] = [];
        const positions = [this.startFen, ...this.moves.map((m) => m.after)];
        let said = -1;
        for (const [i, fen] of positions.entries()) {
            const progress = Math.round((i / positions.length) * 100);
            this.progressRingTarget.style.setProperty('--p', String(progress));
            this.progressValueTarget.textContent = `${progress} %`;
            const stage = progress < 30 ? 0 : progress < 70 ? 1 : 2;
            if (stage !== said) {
                said = stage;
                this.progressTextTarget.textContent = analysing(progress).text;
            }
            const chess = new Chess(fen);
            if (chess.isCheckmate()) {
                // Mated: from White's point of view, lost if White is to move, won otherwise.
                evals.push({ cp: null, mate: chess.turn() === 'w' ? -1 : 1, best: null });
                continue;
            }
            if (chess.isGameOver()) {
                evals.push({ cp: 0, mate: null, best: null });
                continue;
            }
            const result = await this.engine.search(fen, { depth: 14, movetime: 1500 });
            const line = result.lines[0];
            const white = line ? toWhitePov(line, chess.turn()) : { cp: 0, mate: null };
            const bestSan = result.best ? new Chess(fen).move({ from: result.best.slice(0, 2), to: result.best.slice(2, 4), promotion: result.best[4] }).san : null;
            evals.push({ ...white, best: result.best, bestSan });
        }
        this.progressRingTarget.style.setProperty('--p', '100');
        this.progressValueTarget.textContent = '100 %';
        const plies = this.moves.map((move) => ({ san: move.san, uci: move.lan, fen: move.before, legalMoves: new Chess(move.before).moves().length }));
        const reviewedPlies = review(plies, evals);
        this.accuracy = { white: gameAccuracy(reviewedPlies, evals, 'white'), black: gameAccuracy(reviewedPlies, evals, 'black') };
        this.reviewed = reviewedPlies.map((p) => ({ san: p.san, cp: p.cp, mate: p.mate, best: p.best, bestSan: p.bestSan, class: p.class, loss: p.loss }));
        this.reviewing = false;
        if (this.hasRerunButtonTarget) this.rerunButtonTarget.disabled = false;
        if (this.hasSummaryButtonTarget) this.summaryButtonTarget.hidden = false;
        feedback().play('success');
        this.renderSummary(true);
        this.openSheet('summary');
        this.show(this.current, true, false);
        if (this.saveUrlValue && this.pristine) {
            try {
                const answer = await postJson<{ reward: Reward; mistakes: number }>(this.saveUrlValue, { plies: reviewedPlies.map(toPayload), accuracy: this.accuracy });
                if (answer.mistakes > 0) toast(`${answer.mistakes} position${answer.mistakes > 1 ? 's' : ''} ajoutée${answer.mistakes > 1 ? 's' : ''} à « Mes erreurs ».`);
                // The celebrations wait for the sheet: they would hide the summary.
                this.sheetTarget.addEventListener('close', () => celebrate(answer.reward), { once: true });
            } catch (error) {
                toast(error instanceof Error ? error.message : 'L’analyse n’a pas été enregistrée.', 'error');
            }
        }
    }

    // —— Internals ——

    private openSheet(which: 'offer' | 'progress' | 'summary'): void {
        if (!this.hasSheetTarget) return;
        this.offerTarget.hidden = which !== 'offer';
        this.progressTarget.hidden = which !== 'progress';
        this.summaryTarget.hidden = which !== 'summary';
        if (!this.sheetTarget.open) this.sheetTarget.showModal();
    }

    private load(pgn: string, fen: string): void {
        const chess = new Chess();
        if (pgn) {
            chess.loadPgn(pgn);
            const setUp = chess.getHeaders()['FEN'];
            this.startFen = setUp ?? START;
            this.moves = chess.history({ verbose: true });
            this.current = this.moves.length && (this.analysisValue.length || this.playerValue) ? 0 : this.moves.length;
        } else {
            this.startFen = fen ? new Chess(fen).fen() : START;
            this.moves = [];
            this.current = 0;
        }
    }

    private onMove(move: Move): void {
        feedback().play(moveCue(move));
        const next = this.moves[this.current];
        if (next && next.lan === move.lan) {
            this.show(this.current + 1, false);
            return;
        }
        // A new move: the line goes on from here (what followed is replaced, and the review no longer applies).
        this.moves = [...this.moves.slice(0, this.current), move];
        this.pristine = false;
        if (this.reviewed && this.reviewed.length > this.current) {
            this.reviewed = this.reviewed.slice(0, this.current);
        }
        this.show(this.current + 1, false);
    }

    private show(ply: number, setBoard = true, sound = true): void {
        const forward = ply === this.current + 1;
        this.current = ply;
        if (setBoard) {
            this.board.setPosition(this.fenAt(ply), ply > 0 ? this.moves[ply - 1]!.lan : null);
            if (sound && forward && ply > 0) feedback().play(moveCue(this.moves[ply - 1]!));
        }
        this.board.setShapes([]);
        renderMoveList(this.movesTarget, this.moves.map((m, i) => ({ san: m.san, badge: this.reviewed?.[i]?.class ?? null })), ply, (p) => this.show(p));
        this.renderComment();
        this.renderBadge(true);
        this.renderGraphCursor();
        this.analyse();
        if (this.panelShown === 'explorer') void this.explore();
        void this.tablebase();
    }

    private fenAt(ply: number): string {
        return ply === 0 ? this.startFen : this.moves[ply - 1]!.after;
    }

    private isMine(index: number): boolean {
        return !this.playerValue || (index % 2 === 0) === (this.playerValue === 'white') !== this.startsWithBlack();
    }

    private startsWithBlack(): boolean {
        return this.startFen.split(' ')[1] === 'b';
    }

    /** Michel's word on the move shown, with the arrow of the better move when there was one. */
    private renderComment(): void {
        const ply = this.current > 0 ? this.reviewed?.[this.current - 1] : null;
        if (ply && ply.best && ['inaccuracy', 'mistake', 'blunder'].includes(ply.class)) {
            this.board.setShapes([this.board.arrow(ply.best, 'green')]);
        }
        if (!this.coach || !this.reviewed) return;
        if (this.current === 0) {
            this.coach.say(reviewStart());
            return;
        }
        if (!ply) {
            this.coach.say({ text: 'Ce coup n’est pas dans l’analyse : le moteur te dira ce qu’il en pense.', mood: 'think' });
            return;
        }
        const line = commentMove(ply.class, frenchSan(ply.san), ply.bestSan ? frenchSan(ply.bestSan) : null, this.isMine(this.current - 1));
        this.coach.say(line);
        if (ply.class === 'blunder' && this.isMine(this.current - 1)) feedback().play('heavy');
    }

    /** The badge of the move's class, dropped on the square it went to. */
    private renderBadge(animate: boolean): void {
        this.badgesTarget.replaceChildren();
        const ply = this.current > 0 ? this.reviewed?.[this.current - 1] : null;
        const move = this.moves[this.current - 1];
        if (!ply || !move) return;
        const file = move.to.charCodeAt(0) - 97;
        const rank = Number(move.to[1]);
        const white = this.board.orientation === 'white';
        const holder = document.createElement('div');
        holder.className = 'square-badge';
        holder.style.left = `${(white ? file : 7 - file) * 12.5}%`;
        holder.style.top = `${(white ? 8 - rank : rank - 1) * 12.5}%`;
        holder.append(classBadge(ply.class, animate));
        this.badgesTarget.append(holder);
    }

    /** The engine's live lines for the position shown, when it is on. */
    private analyse(): void {
        const fen = this.fenAt(this.current);
        const id = ++this.searchId;
        if (!this.engineToggleTarget.checked) {
            this.engine?.stop();
            this.linesTarget.hidden = true;
            this.engineStatusTarget.textContent = 'Stockfish 19, dans ton téléphone';
            const stored = this.current > 0 ? this.reviewed?.[this.current - 1] : null;
            renderEvalBar(this.evalBarTarget, stored ? { cp: stored.cp, mate: stored.mate } : this.current === 0 && this.reviewed ? { cp: 20, mate: null } : null);
            return;
        }
        this.linesTarget.hidden = false;
        const chess = new Chess(fen);
        if (chess.isGameOver()) {
            this.linesTarget.textContent = chess.isCheckmate() ? 'Échec et mat.' : 'Partie nulle.';
            return;
        }
        this.engine ??= new StockfishEngine();
        void this.engine.search(fen, { depth: 22, multipv: 3 }, (lines) => {
            if (id !== this.searchId) return;
            this.renderLines(fen, lines);
        });
    }

    private renderLines(fen: string, lines: Evaluation[]): void {
        const turn = fen.split(' ')[1] as 'w' | 'b';
        const best = lines[0];
        if (best) renderEvalBar(this.evalBarTarget, toWhitePov(best, turn));
        this.engineStatusTarget.textContent = `Profondeur ${best?.depth ?? 0} · Stockfish 19`;
        this.linesTarget.replaceChildren(...lines.map((line) => {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'engine-line';
            const chess = new Chess(fen);
            const sans: string[] = [];
            for (const uci of line.pv.slice(0, 8)) {
                try {
                    sans.push(frenchSan(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san));
                } catch {
                    break;
                }
            }
            const score = document.createElement('strong');
            score.textContent = formatEvaluation(toWhitePov(line, turn));
            const text = document.createElement('span');
            text.textContent = sans.join(' ');
            row.append(score, text);
            row.addEventListener('click', () => line.pv[0] && this.playUci(line.pv[0]));
            return row;
        }));
        if (best?.pv[0]) this.board.setShapes([this.board.arrow(best.pv[0], 'paleBlue')]);
    }

    private playUci(uci: Uci): void {
        const chess = new Chess(this.fenAt(this.current));
        const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        this.board.play(uci);
        this.onMove(move);
    }

    private async explore(): Promise<void> {
        const fen = this.fenAt(this.current);
        if (this.current > 40) {
            this.explorerTarget.textContent = 'L’explorateur couvre les 20 premiers coups.';
            return;
        }
        this.explorerTarget.textContent = 'Chargement…';
        const result = await this.lichessData.explorer(fen, this.explorerDb);
        if (fen !== this.fenAt(this.current)) return;
        this.renderExplorer(result);
    }

    private renderExplorer(result: ExplorerResult | null): void {
        if (!result || result.moves.length === 0) {
            this.explorerTarget.textContent = result ? 'Plus de parties connues dans cette position.' : 'L’explorateur Lichess ne répond pas (il demande parfois un compte Lichess relié).';
            return;
        }
        const header = document.createElement('p');
        header.className = 'explorer-opening';
        header.textContent = result.opening ? `${result.opening.eco} · ${result.opening.name}` : '';
        const rows = result.moves.slice(0, 8).map((move) => {
            const total = move.white + move.draws + move.black;
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'explorer-row';
            const pct = (n: number) => `${Math.round((n / total) * 100)}%`;
            row.innerHTML = `<strong></strong><span class="explorer-count"></span><span class="explorer-bar"><i class="w" style="width:${pct(move.white)}"></i><i class="d" style="width:${pct(move.draws)}"></i><i class="b" style="width:${pct(move.black)}"></i></span>`;
            row.querySelector('strong')!.textContent = frenchSan(move.san);
            row.querySelector('.explorer-count')!.textContent = total >= 1000 ? `${Math.round(total / 1000)} k` : String(total);
            row.addEventListener('click', () => this.playUci(move.uci));
            return row;
        });
        this.explorerTarget.replaceChildren(header, ...rows);
    }

    private async tablebase(): Promise<void> {
        const fen = this.fenAt(this.current);
        if (pieceCount(fen) > 7) {
            this.tablebaseTarget.hidden = true;
            return;
        }
        const result = await this.lichessData.tablebase(fen);
        if (!result || fen !== this.fenAt(this.current)) return;
        const verdict: Record<string, string> = { win: 'Gagnant', loss: 'Perdant', draw: 'Nulle', 'cursed-win': 'Gain (mais 50 coups)', 'blessed-loss': 'Perte (sauvée par les 50 coups)', unknown: 'Inconnu' };
        const side = fen.split(' ')[1] === 'w' ? 'les Blancs' : 'les Noirs';
        this.tablebaseTarget.hidden = false;
        this.tablebaseTarget.textContent = `Table de finales : ${verdict[result.category] ?? result.category} pour ${side}${result.dtm ? `, mat en ${Math.ceil(Math.abs(result.dtm) / 2)}` : ''}.`;
    }

    // —— The summary ——

    private renderSummary(animate: boolean): void {
        if (!this.hasSheetTarget || !this.reviewed) return;
        const player: Color = this.playerValue === 'black' ? 'black' : 'white';
        const colorOf = (i: number): Color => ((i % 2 === 0) !== this.startsWithBlack() ? 'white' : 'black');
        // Michel's verdict.
        const mine = this.reviewed.filter((_, i) => colorOf(i) === player);
        const result = (['win', 'loss', 'draw'].includes(this.resultValue) ? this.resultValue : null) as 'win' | 'loss' | 'draw' | null;
        new Coach(this.summaryCoachTarget).say(reviewSummary(this.accuracy[player] ?? null, mine.filter((p) => p.class === 'blunder').length, mine.filter((p) => p.class === 'mistake').length, result), { animate });
        // The rings fill up, and the numbers count.
        for (const color of ['white', 'black'] as Color[]) {
            const ring = this.summaryTarget.querySelector<HTMLElement>(`.acc-ring[data-side="${color}"]`)!;
            const value = this.accuracy[color] ?? null;
            ring.style.setProperty('--ring', value === null ? 'var(--color-faint)' : value >= 85 ? 'var(--color-sage)' : value >= 70 ? 'var(--color-teal)' : value >= 55 ? 'var(--color-sun)' : 'var(--color-coral)');
            const circle = ring.querySelector<SVGCircleElement>('.value')!;
            const label = ring.querySelector('strong')!;
            circle.style.transition = 'none';
            circle.style.strokeDashoffset = '289';
            void circle.getBoundingClientRect();
            circle.style.transition = '';
            requestAnimationFrame(() => (circle.style.strokeDashoffset = String(289 * (1 - (value ?? 0) / 100))));
            countUp(label, value, animate ? 1300 : 0);
        }
        if (animate && (this.accuracy[player] ?? 0) >= 85) setTimeout(() => confetti(50), 900);
        // The curve, drawn from left to right, with the mistakes marked.
        this.renderGraph();
        // The key moments: the player's mistakes and blunders, and the opponent's blunders.
        const moments = this.reviewed
            .map((p, i) => ({ p, i }))
            .filter(({ p, i }) => (colorOf(i) === player && ['mistake', 'blunder'].includes(p.class)) || (colorOf(i) !== player && p.class === 'blunder'))
            .slice(0, 10);
        this.momentsTarget.replaceChildren(...(moments.length ? moments.map(({ p, i }) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'moment';
            chip.dataset.ply = String(i + 1);
            chip.dataset.action = 'analysis#startReview';
            const number = Math.floor((i + (this.startsWithBlack() ? 1 : 0)) / 2) + 1;
            const text = document.createElement('span');
            text.textContent = `${number}${colorOf(i) === 'white' ? '.' : '…'} ${frenchSan(p.san)}`;
            const who = document.createElement('span');
            who.className = 'meta';
            who.textContent = colorOf(i) === player ? 'toi' : 'lui';
            chip.append(classBadge(p.class, false), text, who);
            return chip;
        }) : [Object.assign(document.createElement('p'), { className: 'meta', textContent: 'Aucune erreur grave dans cette partie. Chapeau !' })]));
        // The count of each kind of move, for both players.
        const count = (cls: MoveClass, color: Color) => this.reviewed!.filter((p, i) => p.class === cls && colorOf(i) === color).length;
        const header = ['', player === 'white' ? 'Toi' : 'Lui', player === 'white' ? 'Lui' : 'Toi'].map((text) => Object.assign(document.createElement('span'), { className: 'head', textContent: text }));
        const rows = SHOWN.map((cls, index) => {
            const row = document.createElement('div');
            row.className = 'class-row';
            row.style.setProperty('--i', String(index));
            const name = document.createElement('span');
            name.className = 'name';
            name.append(classBadge(cls, false), LABELS[cls]);
            const a = Object.assign(document.createElement('span'), { className: `n ${player === 'white' ? 'mine' : 'theirs'}`, textContent: String(count(cls, 'white')) });
            const b = Object.assign(document.createElement('span'), { className: `n ${player === 'black' ? 'mine' : 'theirs'}`, textContent: String(count(cls, 'black')) });
            row.append(name, a, b);
            return row;
        });
        this.classTableTarget.replaceChildren(...header, ...rows);
    }

    /** The curve of the game: White's winning chances after each move. */
    private renderGraph(): void {
        if (!this.reviewed) return;
        const width = 320;
        const height = 80;
        const points = [50, ...this.reviewed.map((p) => winPercent({ cp: p.cp, mate: p.mate }))];
        const step = width / Math.max(1, points.length - 1);
        const y = (w: number) => (height - (w / 100) * height).toFixed(1);
        const path = points.map((w, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)} ${y(w)}`).join(' ');
        const dots = this.reviewed.map((p, i) => (['inaccuracy', 'mistake', 'blunder'].includes(p.class)
            ? `<circle class="graph-dot" data-class="${p.class}" cx="${((i + 1) * step).toFixed(1)}" cy="${y(points[i + 1]!)}" r="${p.class === 'inaccuracy' ? 2.6 : 3.6}" style="animation-delay:${(400 + ((i + 1) / points.length) * 1200).toFixed(0)}ms"/>`
            : '')).join('');
        this.graphTarget.innerHTML = `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><path class="graph-area" d="${path} L${width} ${height} L0 ${height} Z"/><line class="graph-mid" x1="0" x2="${width}" y1="${height / 2}" y2="${height / 2}"/>${dots}<line class="graph-cursor" x1="0" x2="0" y1="0" y2="${height}"/></svg>`;
        const scrub = (event: PointerEvent) => {
            const box = this.graphTarget.getBoundingClientRect();
            const ply = Math.max(0, Math.min(points.length - 1, Math.round(((event.clientX - box.left) / box.width) * (points.length - 1))));
            if (ply !== this.current) {
                this.show(ply, true, false);
                feedback().play('select');
            }
        };
        this.graphTarget.onpointerdown = (event) => {
            this.graphTarget.setPointerCapture(event.pointerId);
            scrub(event);
            this.graphTarget.onpointermove = scrub;
        };
        this.graphTarget.onpointerup = () => (this.graphTarget.onpointermove = null);
        this.renderGraphCursor();
    }

    private renderGraphCursor(): void {
        if (!this.hasSheetTarget || !this.reviewed) return;
        const cursor = this.graphTarget.querySelector('.graph-cursor');
        const x = (320 / Math.max(1, this.reviewed.length)) * this.current;
        cursor?.setAttribute('x1', x.toFixed(1));
        cursor?.setAttribute('x2', x.toFixed(1));
    }

    private onKey = (event: KeyboardEvent): void => {
        if ((event.target as HTMLElement).matches('input, textarea')) return;
        if (event.key === 'ArrowLeft') this.previous();
        else if (event.key === 'ArrowRight') this.next();
        else if (event.key === 'ArrowUp') this.first();
        else if (event.key === 'ArrowDown') this.last();
        else if (event.key === 'f') this.flip();
        else return;
        event.preventDefault();
    };
}

function classBadge(cls: MoveClass, animate: boolean): HTMLElement {
    const badge = document.createElement('span');
    badge.className = 'class-badge';
    badge.dataset.class = cls;
    badge.textContent = GLYPHS[cls];
    badge.title = LABELS[cls];
    if (!animate) badge.style.animation = 'none';
    return badge;
}

/** A number that counts up to its value ("87,4 %"). */
function countUp(element: Element, value: number | null, duration: number): void {
    if (value === null) {
        element.textContent = '—';
        return;
    }
    const format = (n: number) => n.toFixed(1).replace('.', ',');
    if (!duration) {
        element.textContent = format(value);
        return;
    }
    const start = performance.now();
    const step = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        element.textContent = format(value * (1 - (1 - t) ** 3));
        if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

function toPayload(ply: ReviewedPly): Record<string, unknown> {
    return { fen: ply.fen, san: ply.san, uci: ply.uci, cp: ply.cp, mate: ply.mate, best: ply.best, bestSan: ply.bestSan, class: ply.class, loss: ply.loss };
}
