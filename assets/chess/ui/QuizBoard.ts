import type { Quiz } from '../domain/coach/Quiz.ts';
import type { Line } from '../domain/Speech.ts';
import type { Uci } from '../domain/types.ts';
import type { BoardView } from './BoardView.ts';
import { type CoachPart, lines } from './Coach.ts';
import { feedback } from './page.ts';
import type { Shown, Stop } from './SceneBoard.ts';
import { headline, musing, playedOn } from './Telling.ts';

/** What holds on one page of the bubble, on the smallest phones (characters): a question is read whole. */
const PAGE = 86;

/**
 * A question of the coach's (domain/coach/Quiz.ts), asked on the board: the pieces touched, the moves tried, the hints given. The
 * review of a game and « Mes erreurs » ask it the same way; what comes once it is answered is their own.
 */
export class QuizBoard {
    /** Answered, or given up. */
    over = false;
    private hints = 0;
    private readonly found: string[] = [];

    /** @param say the coach's words, and the title over them */
    constructor(readonly quiz: Quiz, private readonly board: Pick<BoardView, 'mark' | 'markWrong'>, private readonly say: (line: Line, title: string) => void) {}

    /** @param first what is said before it, when there is room: the board shows it too */
    ask(first = ''): void {
        const { text, title } = this.quiz;
        const whole = `${first} ${text}`.trim();
        this.say(musing(whole.replace(/<[^>]+>/g, '').length <= PAGE ? whole : text), title);
    }

    /** A piece touched. @returns whether the question is answered */
    touch(square: string): boolean {
        const { answers, all } = this.quiz;
        if (!answers.includes(square)) {
            this.board.markWrong(`${square}${square}` as Uci);
            return this.miss(square, 'Pas celle-là');
        }
        if (!this.found.includes(square)) this.found.push(square);
        if (all && this.found.length < answers.length) {
            feedback().play('select');
            this.board.mark(this.found);
            this.say(lines().oneOfTwo(), lines().ONE_OF_TWO);
            return false;
        }
        feedback().play('success');
        return true;
    }

    /** A move of the opponent's, or the rest of a combination, when that is what is asked for. @returns whether it is the one */
    play(uci: Uci): boolean {
        if (!this.quiz.answers.includes(uci)) return this.miss(uci, 'Cherche encore');
        feedback().play('success');
        return true;
    }

    private miss(tried: string, title: string): false {
        feedback().play('error');
        this.say(musing(this.quiz.wrong(tried)), title);
        return false;
    }

    /** « Indice »: where to look, then which piece plays. */
    hint(): void {
        const hint = this.quiz.hints[this.hints];
        if (!hint) return;
        this.hints++;
        feedback().play('select');
        this.board.mark(hint.marks);
        this.say(musing(hint.text), 'Un indice');
    }

    get hasHint(): boolean {
        return this.hints < this.quiz.hints.length;
    }

    /**
     * The answer drawn on its board, when it is not one the coach demonstrates (Quiz.shown).
     * @param from a board on the way to the one the question is asked on, and the moves in between
     * @param found what the player has found; null once he gives up
     */
    answer(from: Shown, moves: readonly Uci[], found: string | null): { way: Shown[]; stops: Stop[]; page: CoachPart } {
        const { does, answers } = this.quiz;
        const { title, text, shapes } = this.quiz.tell(found);
        const way = playedOn(from, [...moves, ...(does === 'play' ? [(found ?? answers[0]!) as Uci] : [])]);
        const line: Line = { text, mood: found ? 'cheer' : 'happy', tone: found ? 'good' : null };
        return { way, stops: [{ at: way.length - 1, shapes }], page: { line, titleHtml: headline(title), colour: shapes[0]?.tone ?? 'reply' } };
    }
}
