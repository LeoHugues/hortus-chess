import { Controller } from '@hotwired/stimulus';
import { visit } from '@hotwired/turbo';
import type { Move, Square } from 'chess.js';
import { BoardView } from '../chess/ui/BoardView.ts';
import { BoardArrows } from '../chess/ui/BoardArrows.ts';
import { StockfishEngine } from '../chess/infrastructure/StockfishEngine.ts';
import { turnOf } from '../chess/domain/types.ts';
import { feedback, moveCue, playerSettings } from '../chess/ui/page.ts';
import { frenchSan } from '../chess/ui/MoveList.ts';
import { postJson } from '../chess/ui/http.ts';
import { celebrate, confetti, type Reward } from '../chess/ui/Celebration.ts';
import { Coach, type CoachPart, lines } from '../chess/ui/Coach.ts';
import { ruleCard } from '../chess/ui/Moments.ts';
import { QuizBoard } from '../chess/ui/QuizBoard.ts';
import { SceneBoard, type Shown, type Stop } from '../chess/ui/SceneBoard.ts';
import { headline, judged, manner, notThatOne, pagesOf, placeOn, playedOn, probing, refutation, staged, TAKEN_BACK } from '../chess/ui/Telling.ts';
import { openSheet } from '../chess/ui/sheets.ts';
import { toast } from '../chess/ui/Toast.ts';
import { escapeHtml, type Line } from '../chess/domain/Speech.ts';
import { Again, type Served, type Tried } from '../chess/domain/coach/Again.ts';
import type { Demonstration, Question } from '../chess/domain/coach/Demonstration.ts';
import type { LineSearch } from '../chess/domain/coach/Evidence.ts';
import { type Level, LEVELS, levelOf } from '../chess/domain/coach/Pedagogy.ts';
import { gameIdea } from '../chess/domain/coach/PuzzleCoach.ts';
import type { Quiz } from '../chess/domain/coach/Quiz.ts';

/**
 * « Mes erreurs »: the positions where the player went wrong in their games, served again. The coach explains them as he did
 * in the review they come from (domain/coach/Again.ts): the same question, the same boards, the same rule.
 *
 * The first time, he asks what the move of the game allowed, then for a better one; once it has been found, the board is
 * enough. A move that is no mistake is right, the engine's own or not; another one is answered on the board, or, when the
 * answer would give the move to find away, taken back. It can be tried again; the first verdict is the one that counts.
 * The same screen serves a step of the session, and a position sent by a friend.
 */
interface Mistake extends Served {
    id: number;
    resultUrl: string;
    opponent: string;
    moveLabel: string;
    motif: string | null;
    /** How many times in a row it was found: at the third, it is corrected (App\Entity\Mistake). */
    streak: number;
    /** What its game was told by: the level the player gave, or their rating then. */
    level: string | null;
    rating: number | null;
    /** The friend who sent it, if any. */
    friend?: string;
    gameUrl?: string;
}

interface Answer {
    reward: Reward;
    mastered: boolean;
    rest?: number | null;
}

type State =
    /** A question about what the move of the game allowed, then its answer. */
    | 'asking' | 'seen'
    /** The move to find, judged, refuted. */
    | 'playing' | 'checking' | 'failed'
    | 'done';

/** The position is seen before its moves are played (ms). */
const LOOK = 600;
/** The least the rule needs under the questions (px); else it is said in the bubble. */
const RULE = 72;

/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static targets = ['board', 'arrows', 'frame', 'coach', 'context', 'counter', 'progress', 'deck', 'question', 'rule', 'bar', 'hint', 'go', 'next', 'nextHint', 'game', 'friends'];
    static values = { mistakes: Array, doneUrl: String, sendUrl: String, end: String };

    declare readonly boardTarget: HTMLElement;
    declare readonly arrowsTarget: HTMLElement;
    declare readonly frameTarget: HTMLElement;
    declare readonly coachTarget: HTMLElement;
    declare readonly contextTarget: HTMLElement;
    declare readonly counterTargets: HTMLElement[];
    declare readonly progressTargets: HTMLElement[];
    declare readonly deckTarget: HTMLElement;
    declare readonly questionTargets: HTMLButtonElement[];
    declare readonly ruleTarget: HTMLElement;
    declare readonly barTargets: HTMLElement[];
    declare readonly hintTarget: HTMLButtonElement;
    declare readonly goTarget: HTMLElement;
    declare readonly nextTarget: HTMLElement;
    declare readonly nextHintTarget: HTMLElement;
    declare readonly gameTargets: HTMLAnchorElement[];
    declare readonly friendsTarget: HTMLDialogElement;
    declare readonly mistakesValue: Mistake[];
    declare readonly doneUrlValue: string;
    declare readonly sendUrlValue: string;
    /** What the main key says at the last position. */
    declare readonly endValue: string;

    private board!: BoardView;
    private arrows!: BoardArrows;
    private stage!: SceneBoard;
    private engine: StockfishEngine | null = null;
    private coach!: Coach;
    private room!: ResizeObserver;
    /** Read once: Stimulus makes new objects each time the value is read, and « still the same one? » compares them. */
    private mistakes: Mistake[] = [];
    private index = 0;
    private again!: Again;
    private search!: LineSearch;
    private state: State = 'playing';
    /** What the coach asks. */
    private asked: QuizBoard | null = null;
    /** The answers read, and the one in the bubble. */
    private readonly read = new Set<Question>();
    private reading: Question | null = null;
    /** Whether the rule is on its card, and what stands under it. */
    private ruled = false;
    private rest = '';
    private helped = false;
    private recorded = false;
    private timer = 0;

    connect(): void {
        this.mistakes = this.mistakesValue;
        this.coach = new Coach(this.coachTarget);
        this.arrows = new BoardArrows(this.arrowsTarget, () => this.board?.ground);
        this.room = new ResizeObserver(() => this.fitRoom());
        this.room.observe(this.deckTarget);
        this.fitRoom();
        this.load();
    }

    disconnect(): void {
        window.clearTimeout(this.timer);
        this.room.disconnect();
        this.stage?.close();
        this.board?.destroy();
        this.engine?.terminate();
        this.engine = null;
        this.arrowsTarget.replaceChildren();
    }

    private load(): void {
        const mistake = this.current();
        if (!mistake) return;
        window.clearTimeout(this.timer);
        this.stage?.close();
        this.board?.destroy();
        this.read.clear();
        this.reading = null;
        this.asked = null;
        this.ruled = this.helped = this.recorded = false;
        this.rest = '';
        const side = turnOf(mistake.fen);
        this.board = new BoardView(this.boardTarget, {
            fen: mistake.fen,
            orientation: side,
            movable: 'none',
            settings: playerSettings(),
            onMove: (_uci, move) => void this.onMove(move),
            onTouch: (square) => this.touched(square),
        });
        this.stage = new SceneBoard(this.board, this.arrows, ({ move }, seen) => {
            if (move && seen) feedback().play(moveCue(move));
            this.render();
        });
        const level = LEVELS.includes(mistake.level as Level) ? (mistake.level as Level) : levelOf(mistake.rating);
        const again = Again.of(mistake, { viewer: side, level, coach: playerSettings().coach, varied: true });
        this.again = again;
        this.search = probing(() => (this.engine ??= new StockfishEngine()), () => this.again === again);
        if (this.before.last) this.board.setPosition(mistake.fen, this.before.last);
        if (mistake.opponent) this.contextTarget.textContent = `Contre ${mistake.opponent} · ${side === 'white' ? 'les Blancs' : 'les Noirs'} jouent`;
        this.counterTargets.forEach((target) => (target.textContent = `${this.index + 1} / ${this.mistakes.length}`));
        this.progressTargets.forEach((target) => (target.style.width = `${(this.index / this.mistakes.length) * 100}%`));
        this.gameTargets.forEach((link) => {
            link.hidden = !mistake.gameUrl;
            if (mistake.gameUrl) link.href = `${mistake.gameUrl}?coup=${mistake.ply}`;
        });
        // The engine's lines, when its review has not kept them.
        void this.ready().then(() => {
            if (this.current() === mistake && this.element.isConnected) this.render();
        });
        this.begin(mistake);
    }

    /** The first time, the question of the review, when it is not the move itself; then the move to find. */
    private begin({ streak, friend, opponent, moveLabel }: Mistake): void {
        const { moment } = this.again;
        const first = !streak && !friend;
        if (first && moment?.quiz && (moment.quiz.does === 'touch' || moment.quiz.after.length)) this.look(moment.quiz);
        else if (moment && !friend) this.seek(first);
        else {
            this.seek(first);
            this.speak(lines().mistakeStart(opponent, `<strong>${frenchSan(moveLabel)}</strong>`, Math.random, friend), 'À toi');
        }
    }

    // —— What the move of the game allowed ——

    private look(quiz: Quiz): void {
        this.pose(quiz);
        this.show('asking');
        // What he answers, after what was played: the two moves on the board, and in the bubble.
        this.asked!.ask(quiz.after.length > 1 ? this.own : '');
        this.board.setMovable(quiz.does === 'touch' ? 'none' : quiz.side === 'w' ? 'white' : 'black');
        if (!quiz.after.length) return;
        const way = playedOn(this.before, quiz.after);
        this.timer = window.setTimeout(() => this.stage.open(way, [{ at: way.length - 1, shapes: [] }], 0), LOOK);
    }

    private touched(square: string): void {
        const { asked } = this;
        if (this.state !== 'asking' || asked?.quiz.does !== 'touch' || !this.board.chess.get(square as Square)) return;
        if (asked.touch(square)) this.settle(asked, square);
    }

    /** A move of the opponent's, when that is what the coach asks for. */
    private answered(asked: QuizBoard, { lan, san }: Move): void {
        if (asked.play(lan)) this.settle(asked, lan, frenchSan(san));
        else this.takeBack(playedOn(this.before, asked.quiz.after).at(-1)!);
    }

    /** The question answered. @param found what the player has found, and the move as it is written; null once he gives up */
    private settle(asked: QuizBoard, found: string | null, san: string | null = null): void {
        const { quiz } = asked;
        window.clearTimeout(this.timer);
        this.board.setShapes([]);
        this.board.setMovable('none');
        this.state = 'seen';
        const { shown } = quiz;
        const own = shown && (found === null || found === quiz.answers[0]) ? this.again.demonstrate(shown) : null;
        if (own) {
            this.read.add(shown!);
            this.tell(own, shown!, san);
        } else {
            const { page, ...way } = asked.answer(this.before, quiz.after, found);
            this.open(way);
            this.say([page]);
        }
        this.show('seen');
    }

    // —— The move to find ——

    /** « À toi »: what was just shown, up to its end; then the move to find. */
    go(): void {
        if (this.stage.finish() || this.coach.next()) return;
        feedback().play('select');
        this.seek(false);
    }

    retry(): void {
        feedback().play('select');
        this.seek(false);
    }

    /** @param named the coach says what the problem is, as in the review; else there is only the board */
    private seek(named: boolean): void {
        window.clearTimeout(this.timer);
        const { before } = this;
        // Tried again, with the hints already given.
        if (this.state !== 'failed') this.pose(this.again.ask(named));
        this.stage.close();
        this.board.setShapes([]);
        this.board.setPosition(before.fen, before.last);
        this.board.setMovable(turnOf(before.fen));
        this.show('playing');
        if (this.asked) this.asked.ask();
        else this.speak(lines().retryStart(this.playedSan), 'À toi');
    }

    private async onMove(move: Move): Promise<void> {
        feedback().play(moveCue(move));
        if (this.state === 'asking') {
            if (this.asked) this.answered(this.asked, move);
            return;
        }
        const mistake = this.current();
        this.board.setMovable('none');
        this.board.setShapes([]);
        this.show('checking');
        const tried = await judged(this.again, move.lan, this.search, () => this.speak(lines().mistakeChecking(), frenchSan(move.san)));
        if (this.current() !== mistake || this.state !== 'checking' || !this.element.isConnected) return;
        if (tried.holds) this.succeed(move, tried);
        else this.fail(move, tried);
    }

    private succeed({ san }: Move, { shown, moment }: Tried): void {
        feedback().play('success');
        this.state = 'done';
        this.read.add('play');
        this.reading = 'play';
        const found = frenchSan(san);
        if (shown && moment) this.tell(shown, 'play', found);
        else this.speak(lines().mistakeFound(), lines().foundTitle(found));
        this.show('done');
        void this.record(true);
    }

    private fail(move: Move, { shown, moment }: Tried): void {
        feedback().play('error');
        this.frameTarget.classList.remove('is-shaken');
        void this.frameTarget.offsetWidth;
        this.frameTarget.classList.add('is-shaken');
        this.board.markWrong(move.lan);
        void this.record(false);
        if (shown && moment) {
            const { pages, ...way } = refutation(move, shown, moment);
            this.state = 'failed';
            this.open(way);
            this.say(pages);
            this.show('failed');
            return;
        }
        // What it misses is the move to find: it is taken back, to look again.
        this.show('playing');
        this.speak(notThatOne(move, this.again, this.asked?.quiz ?? null), 'Cherche encore');
        this.takeBack(this.before);
    }

    private takeBack({ fen, last }: Shown): void {
        this.timer = window.setTimeout(() => {
            this.board.setPosition(fen, last);
            this.board.setMovable(turnOf(fen));
        }, TAKEN_BACK);
    }

    // —— Help ——

    /** « Indice », one at a time: what the problem is, where to look, the piece that plays. */
    async hint(): Promise<void> {
        const mistake = this.current();
        if (this.state === 'playing') this.helped = true;
        if (!this.asked) {
            await this.ready();
            if (this.current() !== mistake || this.state !== 'playing') return;
            this.pose(this.again.ask(false));
        }
        this.asked?.hint();
    }

    /** « Réponse », to what is asked. */
    async showAnswer(): Promise<void> {
        const mistake = this.current();
        if (this.state === 'asking') {
            if (this.asked) this.settle(this.asked, null);
            return;
        }
        void this.record(false);
        await this.ready();
        if (this.current() !== mistake) return;
        this.board.setMovable('none');
        this.state = 'done';
        this.answer('play');
        this.show('done');
    }

    // —— The answers ——

    /** « Pourquoi ? », « Que jouer ? » */
    ask(event: Event): void {
        feedback().play('select');
        this.answer((event.currentTarget as HTMLElement).dataset.question as Question);
    }

    private answer(question: Question): void {
        const { moment } = this.again;
        const shown = this.again.demonstrate(question);
        this.read.add(question);
        this.reading = question;
        window.clearTimeout(this.timer);
        this.board.setShapes([]);
        if (shown && moment) this.tell(shown, question);
        else {
            // No engine to read the position with: the move, and nothing more.
            const best = playedOn(this.before, [this.current()!.best]).at(-1)!.move!;
            this.stage.close();
            this.board.setPosition(this.before.fen, this.before.last);
            this.board.setShapes([this.board.arrow(best.lan)]);
            this.speak(lines().mistakeAnswer(frenchSan(best.san)), 'Que jouer ?');
        }
        this.render();
    }

    /** An answer played out on the board, a page of the bubble for each of its steps. @param found the move just found, as it is written */
    private tell(answer: Demonstration, question: Question, found: string | null = null): void {
        const { title, mood, tone, first } = manner(this.again.moment!, question, found);
        this.open(staged(playedOn(this.before, [this.again.played.lan]).at(-1)!, answer));
        this.say(pagesOf(answer, headline(title), { mood, tone }, question === 'why' && this.state === 'done' ? this.own : first));
    }

    /** The boards of an answer, from where the board stands; when that is not on the way, it goes back before the move first. */
    private open({ way, stops }: { way: Shown[]; stops: Stop[] }): void {
        const { before } = this;
        let here = placeOn(way, this.board.chess.fen());
        if (here < 0) {
            this.board.setPosition(before.fen, before.last);
            here = placeOn(way, before.fen);
        }
        this.stage.open(way, stops, here);
    }

    /** « Suivant »: what is left to read, then the next position. */
    next(): void {
        if (this.stage.finish() || this.coach.next()) return;
        const step = this.following;
        if (step) {
            this.answer(step);
            return;
        }
        this.index++;
        if (this.index >= this.mistakes.length) visit(this.doneUrlValue, { action: 'replace' });
        else this.load();
    }

    /** The move to play was only named: what the one of the game allowed is what there is to learn. */
    private get following(): Question | null {
        return this.reading === 'play' && this.again.moment?.remedy === null && !this.read.has('why') && this.again.demonstrate('why') ? 'why' : null;
    }

    // —— The verdict ——

    /** The first one, and only that one. */
    private async record(found: boolean): Promise<void> {
        const mistake = this.current();
        if (!mistake || this.recorded) return;
        this.recorded = true;
        const answer = await postJson<Answer>(mistake.resultUrl, { found, helped: this.helped, motif: this.motif(mistake), lesson: this.again.lesson }).catch(() => null);
        if (!answer) {
            toast('Le résultat n’a pas été enregistré.', 'error');
            return;
        }
        if (this.current() === mistake) {
            this.rest = answer.mastered ? 'Erreur corrigée : elle quitte ta liste.' : answer.rest ? `Elle revient dans ${answer.rest === 7 ? 'une semaine' : `${answer.rest} jours`}.` : '';
            this.render();
            if (answer.mastered) window.setTimeout(() => confetti(), 300);
        }
        celebrate(answer.reward, { later: true });
    }

    /** The idea missed: the one the review found, else read from the line it kept. */
    private motif({ motif }: Mistake): string | null {
        const { before } = this.again;
        return motif ?? (before ? gameIdea(before.before, [before.lan, ...this.again.line]) : null);
    }

    // —— « Défier »: the position sent to a friend, who tries to do better ——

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

    // —— The screen ——

    private show(state: State): void {
        this.state = state;
        this.element.dataset.state = state;
        this.barTargets.forEach((bar) => {
            bar.hidden = !bar.dataset.for!.split(' ').includes(state);
            bar.inert = state === 'checking';
        });
        if (state !== 'done') this.reading = null;
        this.render();
    }

    /** The keys and the card, as things stand. */
    private render(): void {
        const more = this.stage.walking || this.coach.more;
        const { moment } = this.again;
        const done = this.state === 'done';
        this.questionTargets.forEach((key) => {
            const question = key.dataset.question as Question;
            key.disabled = !done || !this.again.demonstrate(question);
            key.setAttribute('aria-pressed', String(done && this.reading === question));
            key.classList.toggle('is-read', done && this.read.has(question) && this.reading !== question);
        });
        this.hintTarget.disabled = !!this.asked && !this.asked.hasHint;
        this.goTarget.textContent = more ? 'Suite' : 'À toi';
        const { following } = this;
        const left = more || !!following;
        this.nextTarget.textContent = left || this.index + 1 < this.mistakes.length ? 'Suivant' : this.endValue;
        this.nextHintTarget.textContent = left ? 'la suite' : '';
        if (done && !left) this.ruled = true;
        // What was played stands there until the rule it leaves does.
        const { friend, moveLabel } = this.current()!;
        const whose = moment?.compared.length ? '' : friend ? 'Son coup' : 'Ton coup';
        if (moment) this.ruleTarget.replaceChildren(ruleCard({ ...moment, teaser: frenchSan(moveLabel) }, whose, this.ruled, this.rest));
        else this.ruleTarget.replaceChildren();
    }

    private pose(quiz: Quiz | null): void {
        this.asked = quiz && new QuizBoard(quiz, this.board, (line, title) => this.speak(line, title));
    }

    private speak(line: Line, title: string): void {
        this.coach.say(line, { titleHtml: headline(title), animate: false });
        this.render();
    }

    /** The pages of an answer; the board follows the one read. Where the card has no room, the rule is the last of them. */
    private say(parts: readonly CoachPart[]): void {
        const { moment } = this.again;
        const last: CoachPart[] = this.state === 'done' && moment && !this.following && this.element.classList.contains('is-ruleless')
            ? [{ line: { text: `${moment.rule} ${this.rest}`.trim(), mood: 'happy', tone: 'sun' }, titleHtml: headline('À retenir'), colour: 'reply' }] : [];
        this.coach.sayParts([...parts, ...last], { animate: true, onPart: (index) => this.stage.turnTo(index), onPage: () => this.render() });
        this.render();
    }

    private fitRoom(): void {
        const slot = this.ruleTarget.parentElement!;
        const room = [...this.deckTarget.children].reduce((left, row) => (row === slot ? left : left - (row as HTMLElement).offsetHeight), this.deckTarget.clientHeight);
        this.element.classList.toggle('is-ruleless', room < RULE);
    }

    // —— What the coach reads ——

    /** Once the coach has the lines to read the position with, or cannot have them. */
    private ready(): Promise<void> {
        return this.again.prepare(this.search).catch(() => undefined);
    }

    /** The position, and the opponent's move that led to it. */
    private get before(): Shown {
        return { fen: this.current()!.fen, last: this.again.before?.lan ?? null };
    }

    private get playedSan(): string {
        return escapeHtml(frenchSan(this.current()!.played.replace(/^\d+[.…]+\s*/, '')));
    }

    /** « Tu as joué Cf6. » */
    private get own(): string {
        const { friend } = this.current()!;
        return `${friend ? `${escapeHtml(friend)} a` : 'Tu as'} joué <strong>${this.playedSan}</strong>.`;
    }

    private current(): Mistake | undefined {
        return this.mistakes[this.index];
    }
}
