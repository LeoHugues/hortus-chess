import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import { PuzzleBoard } from '../chess/ui/PuzzleBoard.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, type Reward } from '../chess/ui/Celebration.ts';
import { toast } from '../chess/ui/Toast.ts';

/**
 * One puzzle (of the path, the rated training, a theme, the day, or one to replay). The result is sent
 * once, at the first verdict: solved, or the first mistake (as on Lichess); going on afterwards is
 * for learning only.
 */
interface ResultAnswer {
    rating: number;
    ratingDiff: number | null;
    provisional: boolean;
    path: { level: number; progress: number; levelUp: boolean; milestone: { piece: string; name: string } | null } | null;
    reward: Reward;
}

export default class extends Controller<HTMLElement> {
    static targets = ['board', 'prompt', 'promptTitle', 'promptText', 'playing', 'failed', 'done', 'rating', 'ratingDiff', 'details', 'progress', 'progressBar'];
    static values = { fen: String, moves: Array, resultUrl: String, nextUrl: String, puzzleRating: Number, rated: Boolean, perLevel: Number };

    declare readonly boardTarget: HTMLElement;
    declare readonly promptTitleTarget: HTMLElement;
    declare readonly promptTextTarget: HTMLElement;
    declare readonly playingTarget: HTMLElement;
    declare readonly failedTarget: HTMLElement;
    declare readonly doneTarget: HTMLElement;
    declare readonly ratingTarget: HTMLElement;
    declare readonly ratingDiffTarget: HTMLElement;
    declare readonly detailsTarget: HTMLElement;
    declare readonly hasProgressTarget: boolean;
    declare readonly progressTarget: HTMLElement;
    declare readonly progressBarTarget: HTMLElement;
    declare readonly fenValue: string;
    declare readonly movesValue: string[];
    declare readonly resultUrlValue: string;
    declare readonly nextUrlValue: string;
    declare readonly ratedValue: boolean;
    declare readonly perLevelValue: number;

    private puzzle!: PuzzleBoard;
    private recorded = false;
    private hints = 0;

    connect(): void {
        this.puzzle = new PuzzleBoard(this.boardTarget, this.fenValue, this.movesValue, {
            onCorrect: (progress) => this.say('Bien joué !', `Continue : ${progress.found} coup${progress.found > 1 ? 's' : ''} trouvé${progress.found > 1 ? 's' : ''} sur ${progress.total}.`, 'good'),
            onWrong: () => {
                this.say('Ce n’est pas le bon coup', 'Réessaie, ou regarde la solution.', 'bad');
                this.show('failed');
                void this.record(false);
            },
            onSolved: () => {
                this.say('Résolu !', this.puzzle.session.wasHelped() ? 'Avec un peu d’aide : la prochaine fois sera la bonne.' : 'Du premier coup. Bravo !', 'good');
                this.show('done');
                void this.record(true);
            },
        });
        const color = this.puzzle.session.playerColor === 'white' ? 'les Blancs' : 'les Noirs';
        this.say('À toi de jouer', `Trouve le meilleur coup pour ${color}.`, 'neutral');
    }

    disconnect(): void {
        this.puzzle?.destroy();
    }

    hint(): void {
        this.hints = Math.min(2, this.hints + 1);
        this.puzzle.hint(this.hints as 1 | 2);
    }

    retry(): void {
        this.puzzle.retry();
        this.show('playing');
        this.say('À toi de jouer', 'Le coup précédent est repris.', 'neutral');
    }

    async solution(): Promise<void> {
        this.show('done');
        this.say('La solution', 'Rejoue-la dans ta tête : elle reviendra.', 'neutral');
        if (!this.recorded) void this.record(false);
        await this.puzzle.showSolution();
    }

    next(): void {
        visit(this.nextUrlValue);
    }

    flip(): void {
        this.puzzle.board.flip();
    }

    private async record(solved: boolean): Promise<void> {
        if (this.recorded) return;
        this.recorded = true;
        try {
            const answer = await postJson<ResultAnswer>(this.resultUrlValue, {
                solved,
                helped: this.puzzle.session.wasHelped(),
                seconds: this.puzzle.seconds,
            });
            this.ratingTarget.textContent = `${answer.rating}${answer.provisional ? ' ?' : ''}`;
            if (answer.ratingDiff !== null) {
                this.ratingDiffTarget.textContent = `${answer.ratingDiff >= 0 ? '+' : '−'}${Math.abs(answer.ratingDiff)}`;
                this.ratingDiffTarget.dataset.tone = answer.ratingDiff >= 0 ? 'up' : 'down';
                this.ratingDiffTarget.hidden = false;
            }
            if (answer.path && this.hasProgressTarget) {
                const per = this.perLevelValue || 10;
                this.progressTarget.textContent = answer.path.levelUp ? `Niveau ${answer.path.level} débloqué !` : `${answer.path.progress} / ${per}`;
                this.progressBarTarget.style.width = `${answer.path.levelUp ? 100 : (answer.path.progress / per) * 100}%`;
            }
            this.detailsTarget.hidden = false;
            celebrate(answer.reward);
        } catch (error) {
            toast(error instanceof Error ? error.message : 'Le résultat n’a pas été enregistré.', 'error');
        }
    }

    private say(title: string, text: string, tone: 'good' | 'bad' | 'neutral'): void {
        this.promptTitleTarget.textContent = title;
        this.promptTextTarget.textContent = text;
        this.element.dataset.tone = tone;
    }

    private show(which: 'playing' | 'failed' | 'done'): void {
        this.playingTarget.hidden = which !== 'playing';
        this.failedTarget.hidden = which !== 'failed';
        this.doneTarget.hidden = which !== 'done';
    }
}
