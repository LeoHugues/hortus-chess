import type { Move } from 'chess.js';
import { exposure } from '../board/Exchange.ts';
import { between, fileOf, Position, rankOf } from '../board/Position.ts';
import { isError } from '../Review.ts';
import type { Uci } from '../types.ts';
import { sentenceOf, Telling } from './BeatWords.ts';
import { crowning, ending, leading } from './Ending.ts';
import type { PlyEvidence, ProbeLine } from './Evidence.ts';
import { glance, type Service, serviceOf } from './Glance.ts';
import { drawGuard, drawParry, goingOn, taleFor } from './Merits.ts';
import { playNodes } from './Line.ts';
import { type Blow, blowIn, captureBy, type Mistake, readAnswer, readFeat, strikeIn, takesBack } from './Mistake.ts';
import { remedyClause } from './MistakeWords.ts';
import { menaceIn, parryOf } from './Parry.ts';
import { type Context, type Idea, nearlyBest, type PlyInput, reason, simplerMove } from './Reasoning.ts';
import { play, playAll, sideOfFen } from './Scene.ts';
import type { Sketch } from './Sketch.ts';
import { sceneOf } from './Staging.ts';
import { headline, mistakeOf, type Step, taleOf } from './Unfolding.ts';
import { capital, FEMININE, isMine, list, move as moveText, nameOf, NOUN, speaker, toneFor, toneTag, type Voice } from './Voice.ts';
import { sentence, simpleClause } from './Words.ts';

/**
 * « Que jouer ? »: the move to play instead of the one shown, or in answer to it, by its name, and what it is for. One board
 * and one sentence, unless it gives a piece up first, or mates: what comes of it is « Pourquoi ? ».
 *
 * What the move does about the mistake comes first (Mistake.ts), then what a player recognises in it (Reasoning.ts, as if it
 * had been played), then what it does not give away. When nothing can be told, that is said too.
 */

/** A move read as if it had just been played. */
interface Reading {
    move: Move;
    line: readonly Uci[];
    context: Context;
    ideas: Idea[];
    /** The mate it does not stop: nothing does. */
    doomed?: Idea | undefined;
}

/** @param of the line it starts, in the evidence of the move shown */
function readAs({ ply, previous = null, earlier = null, exchange }: Context, { moves, ...score }: ProbeLine, of: 'best' | 'reply', probes: PlyEvidence): Reading | null {
    const move = moves[0] ? play(ply.fen, moves[0]) : null;
    if (!move) return null;
    const recaptures = probes.recaptures?.flatMap((probe) => (probe.of === of ? [{ ...probe, of: 'played' as const }] : [])) ?? [];
    // One move nearer to the mate, once it is played.
    const mate = score.mate && score.mate > 0 === (move.color === 'w') ? score.mate - Math.sign(score.mate) : score.mate;
    const context: Context = { ply: { fen: ply.fen, uci: move.lan, class: 'good', phase: ply.phase, evidence: { reply: { ...score, mate, moves: moves.slice(1) }, recaptures } }, previous, earlier, exchange };
    const told = reason(context);
    // Taking back is what one sees first, whatever the piece was going to do from there.
    const retakes = told.some((idea) => idea.kind === 'recapture' && idea.by === move.color);
    const read = told.filter((idea) => idea.by === move.color && !(retakes && idea.kind === 'parries'));
    const seen = glance(move).filter(({ kind }) => !read.some((idea) => idea.kind === kind) && !(retakes && kind === 'parries'));
    return { move, line: moves, context, ideas: [...read, ...seen].sort((a, b) => b.salience - a.salience), doomed: told.find((idea) => idea.kind === 'mates' && idea.by !== move.color) };
}

/** The move that was better, on the board as it was before the one played. Nothing when that one was the best. */
export function better(context: Context, ideas: readonly Idea[], voice: Voice): Step[] {
    const { ply } = context;
    const { best } = ply.evidence ?? {};
    const reading = best && best.moves[0] !== ply.uci && !play(ply.fen, ply.uci)?.san.includes('#') ? readAs(context, best, 'best', ply.evidence!) : null;
    if (!reading) return [];
    const mistake = mistakeOf(ideas);
    // The chance itself: what it strikes has a name.
    if (mistake?.cause === 'chance' && mistake.blow?.line.moves[0] === reading.move.lan) return headline(taleOf(mistake.blow, context, ideas), voice);
    const { move } = reading;
    const named = moveText(move.san);
    const own = play(ply.fen, ply.uci);
    // Taken back all right, but with another piece: that is all there is between the two moves.
    const handed = !mistake && own?.captured && own.to === move.to && reading.ideas[0]?.kind === 'recapture';
    const steps = mistake?.cause === 'endgame' && !mistake.blow ? leading(move, voice)
        : handed ? [{ moves: [move], phrases: [`${named} reprend avec ${nameOf({ square: move.from, role: move.piece, side: move.color }, voice, false)}.`] }]
        : purpose(reading, mistake ?? {}, voice);
    if (reading.doomed) return steps;
    if (!isError(ply.class)) {
        // A mate it lets in costs nothing more than the game, already lost.
        const nearly = isMated(ply) ? 'la position était déjà perdue, ou presque' : `${voice.viewer === null ? 'le coup joué' : 'ton coup'} était presque aussi bon`;
        return steps.length ? add(steps, `${capital(nearly)}.`) : [{ moves: [reading.move], phrases: [`${named} était un peu plus précis, mais ${nearly}.`] }];
    }
    const far = !mistake || mistake.cause === 'subtle';
    return steps.length ? steps : [{ moves: [reading.move], phrases: [`${named} était plus précis${far ? ', mais l’avantage ne se voit que bien plus loin' : ''}.`], bare: true }];
}

/** Whether the move leads to a mate against its own side. */
const isMated = ({ fen, evidence }: PlyInput): boolean => {
    const mate = evidence?.reply?.mate ?? null;
    return mate !== null && mate !== 0 && mate > 0 === (sideOfFen(fen) === 'b');
};

/** « Plus simple, et presque aussi bon : O-O, et ton roi est à l’abri. »: a second move, for who finds the first too fine. */
export function easier(context: Context, ideas: readonly Idea[], voice: Voice): Step | null {
    const mistake = voice.level === 'confirme' ? undefined : mistakeOf(ideas);
    const simpler = mistake ? simplerMove(mistake, context) : null;
    const asked = simpler ? `${moveText(simpler.move.san)}, ${simpleClause(simpler.idea, voice)}` : '';
    return simpler ? { moves: [simpler.move], phrases: [speaker(voice)(`Plus simple, et presque aussi bon : ${asked}.`, `Plus simple ? ${asked}. Presque aussi bon.`)], draw: (sketch) => { if (simpler.idea.kind !== 'develops') shown(sketch, simpler.idea, simpler.move, voice); } } : null;
}

/**
 * A move found by the player that is not the one above: a mate, or the engine's second choice. What it is for, and the other one.
 * @param judged its line, when the engine has judged it good since
 */
export function alsoGood(context: Context, ideas: readonly Idea[], uci: Uci, voice: Voice, judged: ProbeLine | null = null): Step[] {
    const { ply } = context;
    const mates = !!play(ply.fen, uci)?.san.includes('#');
    const line = mates ? { moves: [uci], cp: null, mate: 0 } : judged ?? nearlyBest(ply);
    const reading = line?.moves[0] === uci ? readAs(context, line, 'best', {}) : null;
    if (!reading) return [];
    // What the other one did about the mistake is not what this one does.
    const steps = purpose(reading, { ...mistakeOf(ideas), remedy: undefined }, voice);
    const told = steps.length ? steps : [{ moves: [reading.move], phrases: [] }];
    const best = play(ply.fen, ply.evidence?.best?.moves[0] ?? '');
    const named = `${steps.length ? 'C’est' : `${moveText(reading.move.san)} est`} presque aussi bon que ${best ? moveText(best.san) : ''}`;
    return mates || !best ? told : add(told, `${named}.`);
}

/** The answer to the opponent's move, on the board it leaves. */
export function answer(context: Context, ideas: readonly Idea[], voice: Voice): Step[] {
    const { ply, previous = null, next } = context;
    const after = play(ply.fen, ply.uci)?.after;
    const { reply } = ply.evidence ?? {};
    const reading = after && reply ? readAs({ ply: { ...ply, fen: after }, previous: ply, earlier: previous, exchange: exchangeOf(context) }, reply, 'reply', ply.evidence!) : null;
    if (!reading) return [];
    const { move } = reading;
    const mistake = mistakeOf(ideas);
    const steps = mistake?.cause === 'endgame' && !mistake.blow ? ending(context, mistake, voice) : mistake?.blow?.line.moves[0] === move.lan ? headline(taleOf(mistake.blow, context, ideas), voice) : purpose(reading, { remedy: readAnswer(ply) ?? undefined }, voice);
    const told = steps.length ? steps : [{ moves: [move], phrases: [speaker(voice)(`${moveText(move.san)} est la meilleure réponse.`, `Que répondre ? ${moveText(move.san)}.`)] }];
    return next === move.lan && isMine(move.color, voice) ? add(told, foundIt(voice)) : told;
}

/** The answer the player has given in the game. */
const foundIt = (voice: Pick<Voice, 'coach'>): string => speaker(voice)(`${toneTag('best', 'Bien vu')}, tu l’as joué !`, `Tu l’as ${toneTag('best', 'vu')}, et joué.`);

/** The captures on one square that this move has gone on with (Scene.ts): the answer counts them all. */
function exchangeOf({ ply, previous = null, earlier = null, exchange }: Context): string | undefined {
    const goesOn = (then: PlyInput | null, before: PlyInput | null) => !!then && takesBack(playNodes(then.fen, [then.uci])[0]!, before);
    return goesOn(ply, previous) && goesOn(previous, earlier) ? exchange ?? earlier!.fen : undefined;
}

/** A word more on the last board. */
const add = (steps: readonly Step[], phrase: string): Step[] => steps.map((step, i) => (i < steps.length - 1 ? step : { ...step, phrases: [...step.phrases, phrase] }));

// —— What it is for ——

/** @param mistake what it does something about; what it does not give away is told along with a mere principle */
function purpose(reading: Reading, mistake: Partial<Mistake>, voice: Voice): Step[] {
    const { move, line, context, ideas } = reading;
    const { fen } = context.ply;
    const { remedy, cause, blow, fault } = mistake;
    const tell = new Telling(move.color, voice, false, true);
    const named = moveText(move.san);
    const one = (clause: string, draw: (sketch: Sketch) => void, ...phrases: string[]): Step[] => [{ moves: [move], phrases: [sentenceOf(clause), ...phrases], draw }];
    const struck = (blow: Blow | null, idea?: Idea): Step[] => {
        const steps = blow ? headline(taleFor(blow, idea, context, ideas), voice) : [];
        // A quiet move, and what comes two moves later: that says nothing of the move.
        return (steps[0]?.moves.length ?? 0) > 1 ? [] : steps;
    };
    const pin = ideas.find(({ kind }) => kind === 'pins');
    const nails = (sketch: Sketch) => pin && shown(sketch, pin, move, voice);
    /** What it does besides: the pin it makes, or what it keeps. */
    const more = (clause: string): string => {
        if (pin && !isAside(clause)) return `, et ${nailing(pin, voice)}${speaker(voice)('', '. Un coup, deux buts')}`;
        const kept = spares(mistake, reading, clause, voice);
        return kept && `, et ${kept}`;
    };
    const parrying = (menace: readonly Move[], besides: (clause: string) => string): Step[] => {
        const parry = parryOf(move, menace);
        if (!parry) return [];
        const clause = tell.answersTo(move, menace, parry);
        return one(`${clause}${besides(clause)}`, (sketch) => {
            drawParry(sketch, move, menace[0]!, parry, voice);
            if (besides === more && !isAside(clause)) nails(sketch);
        });
    };
    // A mate, on one side or the other, comes before anything else.
    if (reading.doomed) {
        const mate = reading.doomed.detail === 'next' && reading.doomed.line!.moves.length === 1 ? play(move.after, reading.doomed.line!.moves[0]!) : null;
        return one(new Telling(reading.doomed.by, voice).seals(move, mate?.san ?? null), (sketch) => { if (mate) sketch.arrow(mate.lan, toneFor(reading.doomed!.by, voice)); });
    }
    if (ideas.some(({ kind }) => kind === 'mate' || kind === 'mates')) return struck(readFeat(context));
    // The one there was to see.
    const coming = blow?.at === 0 && blow.by !== move.color ? play(blow.line.fen, blow.line.moves[0]!) : null;
    if (coming && blow!.motif === 'mate' && !play(move.after, coming.lan)?.san.includes('#')) return parrying([coming], (clause) => (clause.includes('mat') ? '' : `${isAside(clause) ? ' :' : ', et'} le ${tell.parried()}`));
    // A pawn that becomes a queen, on one side or the other.
    if (move.promotion && !move.captured) return crowning(playAll(fen, line.slice(0, 3)), tell, voice);
    const stopping = coming && blow!.motif === 'promotion' ? parrying([coming], () => '') : [];
    if (stopping.length) return stopping;

    const taking = captureBy(context, line);
    if (remedy?.does === 'takes' && taking?.toll) return struck(taking);
    if (remedy?.does === 'retakes' && taking) return struck({ ...taking, motif: 'retake' });
    const strikes = remedy?.does === 'strikes' ? struck(remedy.blow!) : [];
    if (strikes.length) return strikes;
    // A check, a blow that nothing unfolds: what the move does says it better.
    const about = remedy && !['check', 'strikes'].includes(remedy.does) ? clauseOf(remedyClause(remedy, voice, cause)) : '';
    if (about) return one(`${named} ${about}${more(about)}`, (sketch) => {
        if (remedy!.does === 'covers') sketch.line(remedy!.against!.square, move.to, 'reply');
        if (remedy!.does === 'guards' || remedy!.does === 'covers') drawGuard(sketch, move.to, remedy!.piece!, 'idea');
        nails(sketch);
    });

    const read = (idea: Idea): Step[] => {
        switch (idea.kind) {
            case 'tactic': return struck(blowIn(idea), idea);
            case 'wins': return taking?.toll ? struck(taking) : [];
            case 'recapture': return taking ? struck(idea.detail ? taking : { ...taking, motif: 'retake' }) : one(`${named} reprend avec ${nameOf(idea.actors[0]!, voice, false)}`, () => undefined);
            case 'threat': return goingOn(move, idea, voice).slice(0, 1);
            case 'parries': return idea.line ? parrying(menaceIn(idea.line), more) : [];
            case 'check': return one(tell.checks(move), (sketch) => shown(sketch, idea, move, voice));
            case 'pins': return one(`${named} ${nailing(idea, voice)}`, nails);
            case 'unpins': return one(`${named} lève le clouage de ${nameOf(idea.actors[1]!, voice)}`, (sketch) => shown(sketch, idea, move, voice));
            case 'trade': {
                const damage = ideas.find(({ kind }) => kind === 'structure');
                const clause = clauseOf(simpleClause(idea, voice));
                return one(`${named} ${clause}${damage ? '' : more(clause)}`, (sketch) => {
                    shown(sketch, damage ?? idea, move, voice);
                    if (!damage) nails(sketch);
                }, ...(damage ? [sentence(damage, voice)] : []));
            }
            case 'develops': case 'center': {
                // A piece that comes out, and that attacks something there.
                const threat = ideas.find(({ kind, line }) => kind === 'threat' && line?.moves[0]!.startsWith(move.to));
                const target = threat?.actors[0];
                const clause = clauseOf(simpleClause(idea, voice));
                const besides = target ? `, et attaque ${nameOf(target, voice)}` : more(clause);
                // With nothing else to say, the squares it bears on.
                const centre = besides || idea.kind === 'center' ? [] : (idea.detail ?? '').split(',').filter(Boolean);
                return one(`${named} ${clause}${centre.length ? `, et contrôle ${list(centre)}` : besides}`, (sketch) => (target ? shown(sketch, threat, move, voice) : besides ? nails(sketch) : shown(sketch, idea, move, voice)));
            }
            default: {
                const clause = clauseOf(simpleClause(idea, voice));
                return clause ? one(`${named} ${clause}${more(clause)}`, (sketch) => { shown(sketch, idea, move, voice); nails(sketch); }) : [];
            }
        }
    };
    for (const idea of ideas) {
        const steps = read(idea);
        if (steps.length) return steps;
    }
    if (taking?.toll) return struck(taking);
    // The first move of what the mistake let in: a piece takes it, or stands in its way.
    const entry = blow && blow.by !== move.color && sideOfFen(blow.line.fen) === blow.by && fault !== 'put' && fault !== 'took' ? play(blow.line.fen, blow.line.moves[0]!) : null;
    if (entry && ['retakes', 'covers'].includes(parryOf(move, [entry])?.how ?? '')) return parrying([entry], () => '');
    const service = serviceOf(move, line, context.ply.phase === 'endgame');
    if (service) return one(tell.serves(move, service), (sketch) => drawService(sketch, move, service));
    const spared = spares(mistake, reading, '', voice);
    return spared ? [{ moves: [move], phrases: [`Avec ${named}, ${spared}.`] }] : [];
}

/** The drawing of an idea, on the board where its move has been played. */
const shown = (sketch: Sketch, idea: Idea, move: Move, voice: Voice): void => sketch.again(sceneOf(idea, move.after, voice).shapes, move.lan);

function drawService(sketch: Sketch, move: Move, service: Service): void {
    if (service.does === 'prepares') sketch.line(move.to, service.next.to, 'idea');
    if (service.does === 'frees') sketch.ring(service.bishop.square, 'idea');
    if (service.does === 'presses') { sketch.line(move.to, service.target.square, 'idea'); sketch.ring(service.target.square, 'idea'); }
    if (service.does === 'centre') sketch.spot(service.square, 'idea');
    if (service.does === 'file') sketch.line(move.to, service.end, 'idea');
}

/** « avec Fg2, axb4 ne gagne plus rien », « après Fg2, axb4 ? … »: what becomes of his move, and not what this one does. */
const isAside = (clause: string): boolean => /^(avec|après) /.test(clause);

/** « qui sort ton cavalier », « et ton roi est à l’abri »: what follows the name of the move. */
const clauseOf = (clause: string): string => clause.replace(/^qui /, '').replace(/^et (.*) est à l’abri$/, 'met $1 à l’abri');

const nailing = ({ actors: [, pinned, behind] }: Idea, voice: Voice): string => `cloue ${nameOf(pinned!, voice)} sur ${nameOf(behind!, voice)}`;

// —— What it does not give away ——

/**
 * What the mistake lost, and that this move keeps: « ta dame reste à l’abri », « la fourchette ne marche plus ». Nothing
 * unless the board shows it. @param said what the move does, told just before; nothing when this is all there is to say
 */
function spares({ cause, fault, moved, from, blow }: Partial<Mistake>, { move, line }: Reading, said: string, voice: Voice): string {
    if (!blow || !moved || !from || blow.by === move.color) return '';
    const after = Position.fromFen(move.after);
    const [target] = blow.targets;
    const at = move.from === from ? move.to : from;
    const own = !!said && !isAside(said) && at === move.to;
    const stays = after.at(at)?.role === moved.role && after.at(at)?.side === moved.side;
    // The same blow, tried all the same.
    const again = strikeIn(move.after, blow.line.moves.slice(0, blow.at + 1), blow.at);
    const works = again?.motif === blow.motif && again.targets.length >= blow.targets.length;
    switch (blow.motif) {
        case 'fork': return works ? '' : 'la fourchette ne marche plus';
        case 'discovery': return works ? '' : 'l’attaque à la découverte ne marche plus';
        case 'skewer': return works ? '' : 'l’enfilade ne marche plus';
        default:
    }
    const name = nameOf({ ...moved, square: at }, voice, false);
    if (fault === 'opened' && target && between(blow.striker.square, target.square).includes(from) && move.from !== from) return `${lineOf(blow.striker.square, target.square)} reste fermée`;
    if ((fault === 'left' || blow.motif === 'guard') && target && stays && after.at(target.square)?.role === target.role && after.attackers(moved.side, target.square).includes(at)) return said.includes(nameOf(target, voice)) ? `${own ? '' : `${name} `}${FEMININE.has(target.role) ? 'la' : 'le'} garde toujours` : `${own ? '' : `${name} `}garde toujours ${nameOf(target, voice)}`;
    if (!stays || !(fault === 'put' || fault === 'took') || exposure(after, at, true) > 0) return '';
    if (cause !== 'time') {
        if (own || (said && moved.role === 'p')) return '';
        // Its like has just been named, or put out of danger.
        if (said.includes(name)) return `l’autre ${NOUN[moved.role]} ne risque rien`;
        return said.includes('à l’abri') ? `${name} ne risque rien` : `${name} reste à l’abri`;
    }
    const chased = play(move.after, blow.line.moves[0]!);
    return line[1] !== blow.line.moves[0] && !(chased && Position.fromFen(chased.after).attacks(chased.to).includes(at)) ? 'tu ne perds pas de temps' : '';
}

const lineOf = (from: string, to: string): string => (fileOf(from) === fileOf(to) ? 'la colonne' : rankOf(from) === rankOf(to) ? 'la rangée' : 'la diagonale');
