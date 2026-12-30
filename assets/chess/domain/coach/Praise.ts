import type { Move } from 'chess.js';
import { Position } from '../board/Position.ts';
import { sentenceOf, Telling } from './BeatWords.ts';
import { type Find, preyOf } from './Lessons.ts';
import { drawParry } from './Merits.ts';
import type { Blow, Mistake } from './Mistake.ts';
import { strikeSentence } from './MistakeWords.ts';
import { menaceIn, parryOf } from './Parry.ts';
import type { Idea } from './Reasoning.ts';
import { type Context, lastMove, play } from './Scene.ts';
import type { InsightShape } from './Shapes.ts';
import { Sketch } from './Sketch.ts';
import { sceneOf, strike } from './Staging.ts';
import { net } from './Toll.ts';
import { agreed, aside, capital, he, lossText, move, nameOf, NUMBER, one, own, speaker, times, toneFor, type Voice, winText } from './Voice.ts';
import { sentence } from './Words.ts';

/**
 * What the coach says of a fine move as one comes to it: what the player has seen, so that he looks for it again. A beginner
 * hears what stood on the board (who attacked, who guarded); a club player, the count and what it wins; a strong one, the
 * choice the opponent got wrong. It is read in the same blow as the title and the rule (Lessons.ts), so that the three of
 * them tell one story: Véra's title asks, and this is the answer.
 */
export interface Praise {
    text: string;
    shapes: InsightShape[];
}

/** What is said, and the threat it ends on: that is drawn too. */
interface Told {
    text: string;
    threat?: Idea;
}
const only = (text: string | null): Told | null => (text === null ? null : { text });

/** The blows that win something of themselves: what the bubble says a tactic brings is theirs. */
const SHARP: ReadonlySet<Blow['motif']> = new Set<Blow['motif']>(['fork', 'discovery', 'skewer', 'pin', 'trap']);
/** The finds that are a capture, on the spot. */
const TAKEN: ReadonlySet<Find> = new Set<Find>(['loose', 'counted', 'cheaper', 'retake']);

/**
 * @param punished the opponent's mistake that the move answers
 * @param ideas what the bubble reads in it (Reasoning.ts)
 * @returns null when the bubble says it as well (Commentary.ts)
 */
export function praiseOf(key: Find, blow: Blow, punished: Mistake | undefined, context: Context, ideas: readonly Idea[], voice: Voice): Praise | null {
    const after = play(context.ply.fen, context.ply.uci);
    if (!after) return null;
    const said = voice.level === 'debutant' ? only(plainly(key, blow, punished, after.san, voice)) : byName(key, blow, punished, after.san, context, ideas, voice);
    const told = said ?? (TAKEN.has(key) ? null : only(struck(blow, ideas, voice)));
    return told && { text: told.text, shapes: drawn(key, blow, after.after, after.to, voice, told.threat) };
}

/**
 * A threat answered: what it was, and what the move does about it, « Son fou b2 attaquait ton pion g7. Ton cavalier lui barre
 * la route. » Null for one answered by a trade, or by nothing that shows on the board: there is no lesson in it.
 */
export function parried({ ply }: Context, ideas: readonly Idea[], voice: Voice): Praise | null {
    const played = play(ply.fen, ply.uci);
    const threat = ideas.find(({ kind, by, line }) => kind === 'parries' && line && by === played?.color)?.line;
    if (!played || !threat) return null;
    const menace = menaceIn(threat);
    const [passed, , then = null] = menace as [Move, Move?, Move?];
    const parry = parryOf(played, menace);
    if (!parry || ['takes', 'settles', 'plain'].includes(parry.how) || (parry.how === 'leaves' && parry.traded)) return null;
    const sketch = new Sketch(played.after);
    drawParry(sketch, played, passed, parry, voice);
    const seen = new Telling(passed.color, voice, true).threatens(passed, then);
    const done = new Telling(played.color, voice).parries(played, menace, parry);
    return { text: `${sentenceOf(seen)} ${sentenceOf(done)}${voice.level === 'debutant' ? speaker(voice)(' Bien vu !', ' Tu l’as vu à temps.') : ''}`, shapes: sketch.done() };
}

/** The blow itself, and what it wins; or that it has to be answered. */
function struck(blow: Blow, ideas: readonly Idea[], voice: Voice): string {
    const { toll, motif, by } = blow;
    const said = strikeSentence(blow, voice);
    // What comes of taking back is only won if he does.
    if (motif === 'mate' || blow.branch) return said;
    const read = SHARP.has(motif) ? ideas.find((idea) => idea.kind === 'tactic' && idea.by === by) : undefined;
    const won = toll && blow.takes !== undefined ? { won: toll.lost, lost: toll.won } : read?.toll ?? null;
    const gain = won ? net({ won: won.lost, lost: won.won }) : 0;
    if (won && gain > 0.5) return `${said} Tu gagnes ${winText(won, gain)}.`;
    return motif === 'chase' || motif === 'attack' ? `${said} ${speaker(voice)('Il doit s’en occuper tout de suite.', 'À lui de répondre.')}` : said;
}

/** @param to where the move played has put its piece */
function drawn(key: Find, blow: Blow, fen: string, to: string, voice: Voice, threat?: Idea): InsightShape[] {
    const sketch = new Sketch(fen);
    const board = Position.fromFen(fen);
    const tone = toneFor(blow.by, voice);
    const next = threat ? sceneOf(threat, fen, voice).shapes : [];
    if (TAKEN.has(key) || key === 'defender') {
        // The piece left alone, and what attacks it; or the one that has just taken, and what stands behind it.
        const at = key === 'defender' ? preyOf(blow).square : to;
        for (const from of board.attackers(blow.by, at)) sketch.line(from, at, tone);
        // Not a piece that its own threat moves away.
        if (!next.some((shape) => shape.kind === 'arrow' && shape.from === at)) sketch.ring(at, tone);
    } else if (blow.at === 0 && key !== 'mate') strike(sketch, { ...blow, marks: undefined }, tone);
    // Still to come: what it will fall on, where it stands.
    else for (const [i, square] of (blow.marks ?? []).entries()) if (board.at(square)?.role === blow.targets[i]?.role) sketch.ring(square, tone);
    sketch.again(next);
    return sketch.done();
}

/** Whether what is taken stays taken: a piece for as much is a trade, and nothing to boast of. */
const wins = ({ toll }: Blow): boolean => !toll || net(toll) > 0.5;

/** For a beginner: the pieces, and what they do. */
function plainly(key: Find, blow: Blow, punished: Mistake | undefined, san: string, voice: Voice): string | null {
    const { odds, striker, targets, through, at } = blow;
    const [target, second] = targets;
    const prey = preyOf(blow);
    const was = capital(nameOf(prey, voice));
    const took = `Tu l’as ${agreed(prey, 'pris')} : bien vu !`;
    const mine = capital(nameOf(striker, voice));
    const say = speaker(voice);
    if (key === 'checkFirst') return wins(blow) && blow.takes !== undefined ? say(`Un échec d’abord : il doit y répondre, et ${own(prey, voice)} tombe ensuite.`, `Il doit d’abord répondre. Pendant ce temps, ${own(prey, voice)} tombe.`) : null;
    if (at > 0 || !target) return null;
    switch (key) {
        case 'loose': return wins(blow) ? say(`${was} n’avait aucun défenseur. ${took}`, `Personne. ${was} était ${agreed(prey, 'seul')}, tu l’as ${agreed(prey, 'pris')}.`) : null;
        case 'counted': return odds && odds.attackers > odds.guards ? say(`${was} était ${agreed(prey, 'attaqué')} ${times(odds.attackers)} et ${agreed(prey, 'défendu')} ${times(odds.guards)}. ${took}`, `${capital(NUMBER[odds.attackers] ?? String(odds.attackers))} attaquants sur ${prey.square}, ${guardsText(odds.guards)}. Tu as pris au bon moment.`) : null;
        case 'cheaper': return say(`${mine} attaquait ${nameOf(prey, voice)}. Même ${agreed(prey, 'défendu')}, ${one(prey)} vaut plus qu’${one(striker)} : bien vu !`, `${capital(one(prey))} vaut plus qu’${one(striker)}. ${capital(he(prey))} était ${agreed(prey, 'défendu')} ? Peu importe, tu y gagnes.`);
        case 'retake': {
            if (!punished?.took || !blow.toll) return null;
            const [swapped, cost] = [`l a pris ${own(punished.took.piece, voice)} avec ${own(punished.moved, voice)}. Tu reprends`, lossText(blow.toll, net(blow.toll), punished.by, voice)];
            return say(`I${swapped} : il perd ${cost}.`, `Non : i${swapped}, et il perd ${cost}.`);
        }
        case 'defender': return through ? say(`${capital(nameOf(through, voice))} protégeait ${nameOf(prey, voice)}. Tu l’as ${agreed(through, 'pris')} : ${own(prey, voice)} n’a plus de défenseur.`, `${capital(nameOf(through, voice))}, et ${agreed(through, 'seul') === 'seule' ? 'elle seule' : 'lui seul'}. Tu l’as ${agreed(through, 'pris')} : plus personne ne défend ${nameOf(prey, voice)}.`) : null;
        case 'fork':
            if (blow.next || !second) return null;
            return say(target.role === 'k' ? `${mine} donne échec et attaque ${nameOf(second, voice)} en même temps : il ne peut pas tout sauver.` : `${mine} attaque ${nameOf(target, voice)} et ${nameOf(second, voice)} en même temps : il ne peut pas sauver les deux.`, `Deux : ${nameOf(target, voice)} et ${nameOf(second, voice)}. Il n’a qu’un coup pour répondre.`);
        case 'skewer': return second ? say(`${mine} attaque ${nameOf(target, voice)}, et ${nameOf(second, voice)} est juste derrière.`, `${mine} vise ${nameOf(target, voice)}. Derrière, il y a ${nameOf(second, voice)}.`) : null;
        case 'trap': return say(`${was} n’a plus une seule case sûre : ${he(prey)} est à toi.`, `Nulle part : ${nameOf(prey, voice)} n’a plus une seule case sûre.`);
        case 'chase': return say(`${mine} attaque ${nameOf(prey, voice)}, qui doit fuir : un coup de gagné.`, `Lui. ${mine} attaque ${nameOf(prey, voice)}, qui doit fuir. Le coup suivant est pour toi.`);
        case 'attack': {
            const seen = `${mine} attaque ${nameOf(prey, voice)}, ${odds?.guards ? 'qui vaut plus cher' : 'que rien ne défend'}`;
            return say(`${seen} : bien vu !`, `Lui. ${seen}.`);
        }
        case 'mate': return san.endsWith('#') ? say('Échec et mat : son roi n’a plus une seule case.', 'Où peut aller son roi ? Nulle part. La partie est finie.') : null;
        default: return null;
    }
}

const guardsText = (guards: number): string => (guards === 1 ? 'un seul défenseur' : `${NUMBER[guards] ?? guards} défenseurs`);

/** Beyond: the count, and what it comes to; then what it threatens, when the bubble has it. */
function byName(key: Find, blow: Blow, punished: Mistake | undefined, san: string, context: Context, ideas: readonly Idea[], voice: Voice): Told | null {
    const { odds, striker, toll } = blow;
    const prey = preyOf(blow);
    const say = speaker(voice);
    const wrong = voice.level === 'confirme' && punished?.remedy?.does === 'retakesWith' && odds ? lastMove(context) : null;
    const better = wrong && punished!.remedy!.line.sans[0];
    if (better) {
        const [bad, good] = [`<strong>${aside(wrong.san, wrong.color)}</strong> ne laisse qu’un défenseur à ${prey.square}.`, `<strong>${aside(better, wrong.color)}</strong>`];
        return only(say(`Il reprend mal : ${bad} ${good} tenait tout.`, `${bad} Et ${good} ? Tout tenait.`));
    }
    // As the beginner hears it: the strong player has the rest to find (Quiz.ts).
    if (key === 'defender' && blow.at === 0 && voice.level === 'confirme') return only(plainly(key, blow, punished, san, voice));
    if (blow.at > 0 || !wins(blow) || !toll) return null;
    const gains = `${move(san)} gagne ${winText({ won: toll.lost, lost: toll.won }, net(toll))}.`;
    const threat = ideas.find(({ kind, by }) => kind === 'threat' && by === blow.by);
    const why = whyItFalls();
    return why === null ? null : { text: `${why} : ${gains}${threat ? ` ${sentence(threat, voice)}` : ''}`, ...(threat ? { threat } : {}) };

    function whyItFalls(): string | null {
        switch (key) {
            case 'loose': return say(`${capital(nameOf(prey, voice))} n’avait aucun défenseur`, `Personne ne défendait ${nameOf(prey, voice)}`);
            case 'counted': return odds && odds.attackers > odds.guards ? `${capital(NUMBER[odds.attackers] ?? String(odds.attackers))} attaquants${say('', ` sur ${prey.square}`)}, ${guardsText(odds.guards)}` : null;
            case 'cheaper': return say(`Même ${agreed(prey, 'défendu')}, ${one(prey)} vaut plus qu’${one(striker)}`, `${agreed(prey, 'Défendu')}, oui, mais ${one(prey)} vaut plus qu’${one(striker)}`);
            case 'retake': return punished?.took ? say('Sa prise ne tenait pas', 'Sa prise tenait-elle ? Non') : null;
            default: return null;
        }
    }
}
