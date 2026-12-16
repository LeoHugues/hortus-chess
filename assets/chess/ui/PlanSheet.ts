import { frenchSan } from './MoveList.ts';
import { planRows, type PlannedMove, type PlanNode } from '../domain/Plan.ts';

/**
 * The rows of the « Coups prévus » sheet (templates/online/game.html.twig): each line of the plan in words,
 * « Si 12…Cf6 → 13.Fg5, puis si 13…h6 → 14.Fh4 », set in under the line it branches from; then the move
 * planned whatever the opponent plays. A tap on a line unrolls it on the study board, the bin forgets it.
 */
export interface PlanSheetActions {
    show: (node: PlanNode) => void;
    remove: (node: PlanNode) => void;
    removeAnyway: () => void;
}

/** @param row the row's template: a `.plan-line` button, its `.plan-remove` beside it */
export function renderPlan(list: HTMLElement, row: HTMLTemplateElement, nodes: PlanNode[], always: PlannedMove | null, actions: PlanSheetActions): void {
    list.replaceChildren();
    const add = (depth: number, steps: [string, string][], show: (() => void) | null, remove: () => void): void => {
        const element = (row.content.cloneNode(true) as DocumentFragment).firstElementChild as HTMLElement;
        const line = element.querySelector<HTMLButtonElement>('.plan-line')!;
        const arrow = line.querySelector('svg')!;
        element.style.setProperty('--depth', String(Math.min(depth, 4)));
        element.classList.toggle('is-branch', depth > 0);
        line.replaceChildren(...steps.map(([when, answer]) => {
            const step = document.createElement('span');
            step.className = 'plan-step';
            const condition = document.createElement('span');
            condition.textContent = when;
            const move = document.createElement('b');
            move.textContent = answer;
            step.append(condition, arrow.cloneNode(true), move);
            return step;
        }));
        if (show) line.addEventListener('click', show);
        else line.disabled = true;
        const bin = element.querySelector<HTMLButtonElement>('.plan-remove')!;
        bin.setAttribute('aria-label', `Supprimer : ${steps.map((step) => step.join(', ')).join(', ')}`);
        bin.addEventListener('click', remove);
        list.append(element);
    };
    for (const { depth, steps } of planRows(nodes)) {
        add(
            depth,
            steps.map((node, i) => [`${i ? 'puis si' : 'Si'} ${frenchSan(node.reply.san)}`, frenchSan(node.answer.san)]),
            () => actions.show(steps.at(-1)!),
            () => actions.remove(steps[0]!),
        );
    }
    if (always) add(0, [[nodes.length ? 'Toute autre réponse' : 'Quoi qu’il joue', always.label.replace(/ quoi qu.il joue$/, '')]], null, actions.removeAnyway);
}
