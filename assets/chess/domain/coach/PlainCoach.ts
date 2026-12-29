import type { Move } from 'chess.js';
import { explainMove, hurts, lowerFirst, type Motif } from '../Insight.ts';
import type { ReportPly } from '../GameReport.ts';
import { isError } from '../Review.ts';
import type { Color, Uci } from '../types.ts';
import { foundIt } from './Advice.ts';
import { type Demonstration, type Question, Tape } from './Demonstration.ts';
import type { PlayedMove } from './GameCoach.ts';
import { play } from './Scene.ts';
import type { Step } from './Unfolding.ts';
import { capital, type CoachName, move as moveText, speaker } from './Voice.ts';

/**
 * The coach's answers about a review made before the engine's lines were kept with it: the one move the review gives, played on
 * the board, and what the position alone tells of it (domain/Insight.ts). The others: GameCoach.ts.
 */
export class PlainCoach {
    private readonly say: ReturnType<typeof speaker>;

    /** @param viewer the reader (the side the report is for), or null in a free analysis; `coach`: who speaks */
    constructor(private readonly plies: readonly ReportPly[], private readonly moves: readonly PlayedMove[], private readonly viewer: Color | null, private readonly coach?: CoachName) {
        this.say = speaker({ coach });
    }

    /** The answer to « Pourquoi ? » or « Que jouer ? » about a move of the game (its index from 0), or null if there is none. */
    demonstrate(index: number, question: Question): Demonstration | null {
        const ply = this.plies[index];
        const own = this.playedAt(index);
        if (!ply || !own) return null;
        const best = this.plies[index + 1]?.best;
        const reply = best ? play(own.after, best) : null;
        if (question === 'why') {
            const motif = reply && isError(ply.class) ? explainMove(own.after, reply.lan, { viewer: this.viewer, last: own, coach: this.coach }).motifs.find(hurts) : null;
            return motif ? { question, about: 'move', beats: new Tape(own.after).take({ moves: [reply!], phrases: [said(reply!.san, motif)], draw: (sketch) => sketch.again(motif.shapes) }).beats } : null;
        }
        if (this.viewer && own.color !== this.viewer[0]) {
            const found = this.moves[index + 1]?.lan === reply?.lan ? foundIt({ coach: this.coach }) : '';
            return reply ? { question, about: 'answer', beats: new Tape(own.after).take(this.step(own.after, reply.lan, own, (san) => this.say(`${san} est la meilleure réponse.`, `Que répondre ? ${san}.`))).add([found]).beats } : null;
        }
        return ply.best && ply.best !== own.lan ? this.instead(index, ply.best) : null;
    }

    /** « À toi »: a move tried in place of the one played: the one of the review, or a mate. */
    tried(index: number, uci: Uci): Demonstration | null {
        const fen = this.moves[index]?.before;
        return fen && (uci === this.plies[index]?.best || play(fen, uci)?.san.includes('#')) ? this.instead(index, uci) : null;
    }

    private instead(index: number, uci: Uci): Demonstration {
        const { before } = this.moves[index]!;
        const nearly = `${this.viewer ? 'ton coup' : 'le coup joué'} était presque aussi bon`;
        const last = this.playedAt(index - 1);
        const step = isError(this.plies[index]!.class)
            ? this.step(before, uci, last, (san) => this.say(`${san} était plus précis.`, `Plus précis ? ${san}.`))
            : this.step(before, uci, last, (san) => this.say(`${san} était un peu plus précis, mais ${nearly}.`, `Un peu plus précis ? ${san}. ${capital(nearly)}.`), `${capital(nearly)}.`);
        return { question: 'play', about: 'instead', beats: new Tape(before).back(before, this.moves[index - 1]?.lan ?? null).take(step).beats };
    }

    /** @param last the move before it; `otherwise`: what is said of the move when nothing is recognised in it; `more`: after what is */
    private step(fen: string, uci: Uci, last: Move | null, otherwise: (san: string) => string, more = ''): Step {
        const move = play(fen, uci)!;
        const [motif] = explainMove(fen, uci, { viewer: this.viewer, last, coach: this.coach }).motifs;
        return motif ? { moves: [move], phrases: [said(move.san, motif), more], draw: (sketch) => sketch.again(motif.shapes) } : { moves: [move], phrases: [otherwise(moveText(move.san))] };
    }

    private playedAt(index: number): Move | null {
        const played = this.moves[index];
        return played ? play(played.before, played.lan) : null;
    }
}

/** « Dxd7 : ta dame prend son cavalier d7. », « cxb2, fourchette : ton pion b2 attaque… » */
const said = (san: string, { phrase }: Motif): string => `${moveText(san)}${phrase.includes(' : ') ? ', ' : ' : '}${lowerFirst(phrase)}`;
