import { Controller } from '@hotwired/stimulus';
import { Chess, type Move } from 'chess.js';
import { BoardView } from '../chess/ui/BoardView.ts';
import { renderMoveList, frenchSan } from '../chess/ui/MoveList.ts';
import { renderEvalBar, toWhitePov } from '../chess/ui/EvalBar.ts';
import { StockfishEngine } from '../chess/infrastructure/StockfishEngine.ts';
import { LichessData, pieceCount, type ExplorerResult } from '../chess/infrastructure/LichessData.ts';
import { gameAccuracy, LABELS, review, tally, type MoveClass, type PositionEval, type ReviewedPly } from '../chess/domain/Review.ts';
import { formatEvaluation, winPercent } from '../chess/domain/WinningChances.ts';
import type { Color, Evaluation, Uci } from '../chess/domain/types.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';
import { toast } from '../chess/ui/Toast.ts';

/**
 * The analysis board: a game (or a position) to go through with the engine, the opening explorer and
 * the tablebase. For one of the player's games, the review: every move evaluated and classified, the
 * accuracies, the curve of the game, and the mistakes kept for "Mes erreurs".
 */
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

interface StoredPly {
    san: string;
    cp: number | null;
    mate: number | null;
    best: Uci | null;
    bestSan: string | null;
    class: MoveClass;
    loss: number;
}

export default class extends Controller<HTMLElement> {
    static targets = ['board', 'evalBar', 'moves', 'lines', 'engineToggle', 'explorer', 'explorerTab', 'tablebase', 'review', 'reviewButton', 'reviewProgress', 'accuracy', 'graph', 'tally', 'moveInfo', 'fenInput', 'pgnInput', 'importSheet'];
    static values = { pgn: String, fen: String, orientation: String, analysis: Array, accuracy: Object, saveUrl: String, player: String, autoReview: Boolean };

    declare readonly boardTarget: HTMLElement;
    declare readonly evalBarTarget: HTMLElement;
    declare readonly movesTarget: HTMLElement;
    declare readonly linesTarget: HTMLElement;
    declare readonly engineToggleTarget: HTMLInputElement;
    declare readonly explorerTarget: HTMLElement;
    declare readonly hasExplorerTarget: boolean;
    declare readonly tablebaseTarget: HTMLElement;
    declare readonly hasReviewTarget: boolean;
    declare readonly reviewTarget: HTMLElement;
    declare readonly reviewButtonTarget: HTMLButtonElement;
    declare readonly reviewProgressTarget: HTMLElement;
    declare readonly accuracyTarget: HTMLElement;
    declare readonly graphTarget: SVGSVGElement;
    declare readonly tallyTarget: HTMLElement;
    declare readonly moveInfoTarget: HTMLElement;
    declare readonly hasFenInputTarget: boolean;
    declare readonly fenInputTarget: HTMLInputElement;
    declare readonly pgnInputTarget: HTMLTextAreaElement;
    declare readonly importSheetTarget: HTMLDialogElement;
    declare readonly pgnValue: string;
    declare readonly fenValue: string;
    declare readonly orientationValue: Color;
    declare readonly analysisValue: StoredPly[];
    declare readonly accuracyValue: { white?: number | null; black?: number | null };
    declare readonly saveUrlValue: string;
    declare readonly autoReviewValue: boolean;
    declare readonly playerValue: string; // the reviewed player's colour ("white"/"black"), or "" for a free analysis

    private board!: BoardView;
    private engine: StockfishEngine | null = null;
    private lichessData!: LichessData;
    /** The line on the board: the starting position, then the moves (played or loaded). */
    private startFen = START;
    private moves: Move[] = [];
    private current = 0; // the ply shown (0: the start)
    private reviewed: StoredPly[] | null = null;
    private explorerDb: 'masters' | 'lichess' = 'lichess';
    private searchId = 0;
    /** Whether the line is still the game's own (a review is saved only then). */
    private pristine = true;

    connect(): void {
        const token = document.querySelector<HTMLMetaElement>('meta[name="lichess-token"]')?.content ?? null;
        this.lichessData = new LichessData(token);
        this.load(this.pgnValue, this.fenValue);
        this.board = new BoardView(this.boardTarget, {
            fen: this.fenAt(this.current),
            orientation: this.orientationValue || 'white',
            movable: 'both',
            settings: playerSettings(),
            onMove: (_uci, move) => this.onMove(move),
        });
        if (this.analysisValue.length) {
            this.reviewed = this.analysisValue;
            this.renderReview(this.accuracyValue);
        }
        this.engineToggleTarget.checked = !this.reviewed;
        this.show(this.current);
        this.element.addEventListener('keydown', this.onKey);
        if (this.autoReviewValue && !this.reviewed && this.moves.length) void this.runReview();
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
    flip(): void { this.board.flip(); }

    /** The next mistake (or worse) of the reviewed player, from where the board is. */
    nextMistake(): void {
        if (!this.reviewed) return;
        const mine = (i: number) => !this.playerValue || (i % 2 === 0) === (this.playerValue === 'white');
        const index = this.reviewed.findIndex((ply, i) => i + 1 > this.current && mine(i) && ['mistake', 'blunder', 'inaccuracy'].includes(ply.class));
        if (index >= 0) this.show(index + 1);
        else toast('Plus d’erreur après ce coup.');
    }

    toggleEngine(): void {
        this.analyse();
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
        if (this.hasReviewTarget) this.reviewTarget.hidden = true;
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

    // —— The review ——

    async runReview(): Promise<void> {
        if (!this.moves.length) return;
        this.engine ??= new StockfishEngine();
        this.engineToggleTarget.checked = false;
        this.reviewButtonTarget.disabled = true;
        const evals: PositionEval[] = [];
        const positions = [this.startFen, ...this.moves.map((m) => m.after)];
        for (const [i, fen] of positions.entries()) {
            this.reviewProgressTarget.textContent = `Analyse… ${Math.round((i / positions.length) * 100)} %`;
            this.reviewProgressTarget.style.setProperty('--progress', `${(i / positions.length) * 100}%`);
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
        const plies = this.moves.map((move) => ({ san: move.san, uci: move.lan, fen: move.before, legalMoves: new Chess(move.before).moves().length }));
        const reviewedPlies = review(plies, evals);
        const accuracy = { white: gameAccuracy(reviewedPlies, evals, 'white'), black: gameAccuracy(reviewedPlies, evals, 'black') };
        this.reviewed = reviewedPlies.map((p) => ({ san: p.san, cp: p.cp, mate: p.mate, best: p.best, bestSan: p.bestSan, class: p.class, loss: p.loss }));
        this.renderReview(accuracy);
        this.reviewButtonTarget.disabled = false;
        this.reviewProgressTarget.textContent = '';
        this.show(this.current);
        if (this.saveUrlValue && this.pristine) {
            try {
                const answer = await postJson<{ reward: Reward; mistakes: number }>(this.saveUrlValue, { plies: reviewedPlies.map(toPayload), accuracy });
                if (answer.mistakes > 0) toast(`${answer.mistakes} position${answer.mistakes > 1 ? 's' : ''} ajoutée${answer.mistakes > 1 ? 's' : ''} à « Mes erreurs ».`);
                celebrate(answer.reward);
            } catch (error) {
                toast(error instanceof Error ? error.message : 'L’analyse n’a pas été enregistrée.', 'error');
            }
        }
    }

    // —— Internals ——

    private load(pgn: string, fen: string): void {
        const chess = new Chess();
        if (pgn) {
            chess.loadPgn(pgn);
            const setUp = chess.getHeaders()['FEN'];
            this.startFen = setUp ?? START;
            this.moves = chess.history({ verbose: true });
            this.current = this.moves.length && this.analysisValue.length ? 0 : this.moves.length;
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
            this.show(this.current + 1);
            return;
        }
        // A new move: the line goes on from here (what followed is replaced, and the review no longer applies).
        this.moves = [...this.moves.slice(0, this.current), move];
        this.pristine = false;
        if (this.reviewed && this.reviewed.length > this.current) {
            this.reviewed = null;
            if (this.hasReviewTarget) this.reviewTarget.hidden = true;
        }
        this.show(this.current + 1, false);
    }

    private show(ply: number, setBoard = true): void {
        this.current = ply;
        if (setBoard) this.board.setPosition(this.fenAt(ply), ply > 0 ? this.moves[ply - 1]!.lan : null);
        this.board.setShapes([]);
        renderMoveList(this.movesTarget, this.moves.map((m, i) => ({ san: m.san, badge: this.reviewed?.[i]?.class ?? null })), ply, (p) => this.show(p));
        this.renderMoveInfo();
        this.renderGraphCursor();
        this.analyse();
        void this.explore();
        void this.tablebase();
    }

    private fenAt(ply: number): string {
        return ply === 0 ? this.startFen : this.moves[ply - 1]!.after;
    }

    /** The engine's live lines for the position shown, when it is on. */
    private analyse(): void {
        const fen = this.fenAt(this.current);
        const id = ++this.searchId;
        if (!this.engineToggleTarget.checked) {
            this.engine?.stop();
            this.linesTarget.hidden = true;
            const stored = this.current > 0 ? this.reviewed?.[this.current - 1] : null;
            renderEvalBar(this.evalBarTarget, stored ? { cp: stored.cp, mate: stored.mate } : null);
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
        }), Object.assign(document.createElement('p'), { className: 'engine-depth', textContent: `Profondeur ${best?.depth ?? 0} · Stockfish 19` }));
        if (best?.pv[0]) this.board.setShapes([this.board.arrow(best.pv[0], 'paleBlue')]);
    }

    private playUci(uci: Uci): void {
        const chess = new Chess(this.fenAt(this.current));
        const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        this.board.play(uci);
        this.onMove(move);
    }

    private async explore(): Promise<void> {
        if (!this.hasExplorerTarget) return;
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

    private renderMoveInfo(): void {
        const ply = this.current > 0 ? this.reviewed?.[this.current - 1] : null;
        if (!ply) {
            this.moveInfoTarget.hidden = true;
            return;
        }
        this.moveInfoTarget.hidden = false;
        this.moveInfoTarget.dataset.class = ply.class;
        const better = ply.best && ply.class !== 'best' && ply.class !== 'forced' && ply.bestSan ? ` Le meilleur était ${frenchSan(ply.bestSan)}.` : '';
        this.moveInfoTarget.textContent = `${frenchSan(ply.san)} : ${LABELS[ply.class]}.${['inaccuracy', 'mistake', 'blunder'].includes(ply.class) ? better : ''}`;
        if (ply.best && ['inaccuracy', 'mistake', 'blunder'].includes(ply.class)) {
            this.board.setShapes([this.board.arrow(ply.best, 'green')]);
        }
    }

    private renderReview(accuracy: { white?: number | null; black?: number | null }): void {
        if (!this.hasReviewTarget || !this.reviewed) return;
        this.reviewTarget.hidden = false;
        const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n.toFixed(1).replace('.', ',')} %`);
        this.accuracyTarget.querySelector('[data-side="white"]')!.textContent = fmt(accuracy.white);
        this.accuracyTarget.querySelector('[data-side="black"]')!.textContent = fmt(accuracy.black);
        const asReviewed = this.reviewed.map((p, i) => ({ ...p, color: (i % 2 === 0 ? 'white' : 'black') as Color })) as unknown as ReviewedPly[];
        const color: Color = this.playerValue === 'black' ? 'black' : 'white';
        const counts = tally(asReviewed, color);
        this.tallyTarget.replaceChildren(...(['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'] as MoveClass[]).map((cls) => {
            const row = document.createElement('div');
            row.className = 'tally-row';
            row.dataset.class = cls;
            row.innerHTML = '<span class="tally-dot"></span><span></span><strong></strong>';
            row.children[1]!.textContent = LABELS[cls];
            row.children[2]!.textContent = String(counts[cls]);
            return row;
        }));
        this.renderGraph();
    }

    /** The curve of the game: White's winning chances after each move. */
    private renderGraph(): void {
        if (!this.reviewed) return;
        const width = 320;
        const height = 64;
        const points = [50, ...this.reviewed.map((p) => winPercent({ cp: p.cp, mate: p.mate }))];
        const step = width / Math.max(1, points.length - 1);
        const path = points.map((w, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)} ${(height - (w / 100) * height).toFixed(1)}`).join(' ');
        this.graphTarget.setAttribute('viewBox', `0 0 ${width} ${height}`);
        this.graphTarget.innerHTML = `<path class="graph-area" d="${path} L${width} ${height} L0 ${height} Z"/><path class="graph-line" d="${path}"/><line class="graph-mid" x1="0" x2="${width}" y1="${height / 2}" y2="${height / 2}"/>`
            + this.reviewed.map((p, i) => (['mistake', 'blunder'].includes(p.class) ? `<circle class="graph-dot" data-class="${p.class}" cx="${((i + 1) * step).toFixed(1)}" cy="${(height - (points[i + 1]! / 100) * height).toFixed(1)}" r="3"/>` : '')).join('')
            + '<line class="graph-cursor" x1="0" x2="0" y1="0" y2="64"/>';
        this.graphTarget.onclick = (event: MouseEvent) => {
            const box = this.graphTarget.getBoundingClientRect();
            this.show(Math.round(((event.clientX - box.left) / box.width) * (points.length - 1)));
        };
        this.renderGraphCursor();
    }

    private renderGraphCursor(): void {
        if (!this.hasReviewTarget || !this.reviewed) return;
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

function toPayload(ply: ReviewedPly): Record<string, unknown> {
    return { fen: ply.fen, san: ply.san, uci: ply.uci, cp: ply.cp, mate: ply.mate, best: ply.best, bestSan: ply.bestSan, class: ply.class, loss: ply.loss };
}
