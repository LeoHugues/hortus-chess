import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import type { Moment } from '../domain/coach/Journey.ts';
import type { Level } from '../domain/coach/Pedagogy.ts';
import type { InsightShape } from '../domain/coach/Shapes.ts';
import { spaced } from '../domain/coach/Terms.ts';
import type { MoveClass } from '../domain/Review.ts';
import type { Color, Uci } from '../domain/types.ts';
import { BoardArrows } from './BoardArrows.ts';
import { classBadge, frenchEval } from './ClassBadge.ts';
import { lines } from './Coach.ts';

/**
 * The way through a reviewed game, as it is shown (domain/coach/Journey.ts): its stops in the report, each with its board
 * and its question; the card under the board of the review, where the rule of a stop appears; the two rules at the end.
 */
export interface Stop {
    moment: Moment;
    /** « 8. dxe5 » */
    move: string;
    class: MoveClass;
    /** The evaluation before the move, and after it. */
    before: { cp: number | null; mate: number | null };
    after: { cp: number | null; mate: number | null };
    /** The board shown on its card, and what is drawn there. */
    board: { fen: string; last: Uci | null; shapes: readonly InsightShape[] };
    /** The player has been through it. */
    seen: boolean;
}

const CHEVRON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
const CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.75 4.5 4.5L19 7.25"/></svg>';

const el = (tag: string, className: string, text = ''): HTMLElement => {
    const element = document.createElement(tag);
    element.className = className;
    if (text) element.textContent = spaced(text);
    return element;
};

export class MomentCards {
    private boards: Api[] = [];

    constructor(private readonly player: Color, private readonly level: Level) {}

    /** The stops, in the report. */
    list(stops: readonly Stop[]): HTMLElement[] {
        return stops.map((stop, index) => this.card(stop, index));
    }

    private card(stop: Stop, index: number): HTMLElement {
        const { moment } = stop;
        const strong = this.level === 'confirme';
        const card = el('button', 'stop-card') as HTMLButtonElement;
        card.type = 'button';
        card.dataset.class = stop.class;
        card.dataset.kind = moment.kind;
        card.dataset.stop = String(index);
        card.dataset.action = 'analysis#openStop';
        card.classList.toggle('is-seen', stop.seen);
        card.style.setProperty('--i', String(index));

        const frame = this.board(stop);
        const number = el('span', 'stop-number');
        if (stop.seen) number.innerHTML = CHECK;
        else number.textContent = String(index + 1);
        frame.append(number);

        const body = el('span', 'stop-body');
        const head = el('span', 'stop-head');
        head.append(el('strong', '', stop.move), classBadge(stop.class, false));
        if (strong) head.append(el('span', 'stop-swing', `${frenchEval(stop.before)} → ${frenchEval(stop.after)}`));
        else if (moment.turning) head.append(el('span', 'stop-turn', 'Le tournant'));
        const title = el('span', 'stop-title', stop.seen ? moment.lesson : moment.teaser);
        const line = stop.seen ? moment.rule : moment.quiz ? moment.quiz.title : moment.kind === 'fine' ? lines().FINE_MOVE : 'À comprendre ensemble';
        // The title of a strong player's stop is the question already.
        body.append(head, title);
        if (stop.seen || line !== moment.teaser) body.append(el('span', 'stop-line', line));
        const chevron = el('span', 'stop-chevron');
        chevron.innerHTML = CHEVRON;
        card.append(frame, body, chevron);
        return card;
    }

    /** A rule to take away, with the board it comes from. */
    keeper(stop: Stop, index: number, habit: string): HTMLElement {
        const card = el('button', 'keeper') as HTMLButtonElement;
        card.type = 'button';
        card.dataset.stop = String(index);
        card.dataset.action = 'analysis#openStop';
        card.dataset.kind = stop.moment.kind;
        const body = el('span', 'keeper-body');
        const label = el('span', 'keeper-label', stop.moment.kind === 'fine' ? 'À refaire' : 'À travailler');
        body.append(label, el('strong', 'keeper-rule', stop.moment.rule));
        body.append(el('span', 'keeper-from', habit || stop.move));
        card.append(body, this.board(stop));
        return card;
    }

    destroy(): void {
        this.boards.forEach((ground) => ground.destroy());
        this.boards = [];
    }

    private board({ board: { fen, last, shapes } }: Stop): HTMLElement {
        const frame = el('span', 'moment-board');
        const host = el('span', 'moment-board-host');
        const signs = el('span', 'insight-host');
        frame.append(host, signs);
        requestAnimationFrame(() => {
            if (!host.isConnected) return;
            const ground = Chessground(host, {
                fen,
                ...(last ? { lastMove: [last.slice(0, 2), last.slice(2, 4)] as Key[] } : {}),
                orientation: this.player,
                viewOnly: true,
                coordinates: false,
                animation: { enabled: false },
                drawable: { enabled: false, visible: false },
            });
            this.boards.push(ground);
            new BoardArrows(signs, () => ground, true).draw([...shapes], this.player);
        });
        return frame;
    }
}

/** Why there is nothing to go through: an old review, mistakes too fine for a rule, or a clean game. */
export function noMoment(why: 'old' | 'subtle' | 'clean'): HTMLElement {
    const [title, text] = {
        old: ['Ce bilan est ancien.', `Relance l’analyse : ${lines().NAME} choisira les moments à revoir avec toi.`],
        subtle: ['Pas d’arrêt cette fois.', 'Tes erreurs étaient trop fines pour en tirer une règle. Elles restent dans la revue, coup par coup.'],
        clean: ['Aucune erreur grave.', lines().CLEAN_GAME],
    }[why] as [string, string];
    const card = el('div', 'sheet moment-none');
    const icon = el('span', `next-icon ${why === 'clean' ? 'tone-sage' : 'tone-sun'}`, why === 'clean' ? '★' : '?');
    icon.setAttribute('aria-hidden', 'true');
    const body = el('p', '');
    body.append(el('strong', '', title), el('span', 'muted', text));
    card.append(icon, body);
    if (why === 'old') {
        const again = el('button', 'btn btn-sheet btn-sm', 'Relancer l’analyse') as HTMLButtonElement;
        again.type = 'button';
        again.dataset.action = 'analysis#runReview';
        card.append(again);
    }
    return card;
}

/**
 * Under the board, at a stop: where one is on the way; then, once the stop is understood, its rule. For a strong player, the two
 * moves compared: what the best one is worth is said from the start, which one it is only at the end.
 * @param place where one is, or whose move it is; empty when the moves compared say it
 * @param note under the rule: when the position comes back (« Mes erreurs »)
 */
export function ruleCard(moment: Pick<Moment, 'compared' | 'rule' | 'teaser'>, place: string, open: boolean, note = ''): HTMLElement {
    const card = el('div', 'rule-card');
    card.classList.toggle('is-open', open);
    if (moment.compared.length) {
        const table = el('div', 'rule-lines');
        for (const { san, cp, mate, line, best } of moment.compared) {
            const hidden = best && !open;
            const row = el('p', `rule-line ${best ? 'is-best' : ''}`);
            row.append(el('strong', '', hidden ? '?' : san), el('span', 'rule-eval', frenchEval({ cp, mate })), el('span', 'rule-moves', hidden ? 'à trouver' : line.join(' ')));
            table.append(row);
        }
        // The rule on the lines left under the table, its label before it.
        const rule = el('p', 'rule-text', moment.rule);
        if (open) rule.prepend(el('span', 'rule-tag', 'À retenir'), ' ');
        card.append(table);
        if (open || place) card.append(open ? rule : el('span', 'rule-label', place));
        return card;
    }
    card.append(el('span', 'rule-label', open ? 'À retenir' : place), el('p', 'rule-text', open ? moment.rule : moment.teaser));
    if (open && note) card.append(el('p', 'rule-note', note));
    return card;
}

/** The stops as segments under the header. */
export function progress(count: number, at: number | null, done: ReadonlySet<number>): HTMLElement[] {
    return Array.from({ length: count }, (_, index) => {
        const segment = el('i', '');
        segment.classList.toggle('is-done', done.has(index));
        segment.classList.toggle('is-now', index === at);
        return segment;
    });
}
