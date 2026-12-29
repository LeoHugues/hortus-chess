import { type Concept, conceptTerms } from '../board/Concepts.ts';
import type { Side } from '../board/Position.ts';
import { contextAt } from './Commentary.ts';
import { reason, type Idea, type PlyInput } from './Reasoning.ts';
import { type Toll, WORTH } from './Toll.ts';
import { type CoachName, frenchMove, lossText, speaker, type Voice, winText } from './Voice.ts';
import { THEME_NAMES } from './Words.ts';
import type { MoveClass } from '../Review.ts';
import type { Color } from '../types.ts';
import { winPercent } from '../WinningChances.ts';

/**
 * The game in a word: what decided it, told by the coach at the top of the report. A tactic that won
 * (« Élimination du défenseur »), a mate with a name, a blunder, a slow squeeze, a comeback, an
 * endgame. Read from the same reasoning as the moves (Reasoning.ts), at the move where the game turned.
 */
export interface StoryPly extends PlyInput {
    san: string;
    loss: number;
    /** The evaluation after the move, from White's point of view. */
    cp: number | null;
    mate: number | null;
}

export type StoryKind = 'tactic' | 'mate' | 'blunder' | 'comeback' | 'squeeze' | 'endgame' | 'draw' | 'balanced';

export interface Story {
    kind: StoryKind;
    /** The word: the theme's name, « La gaffe », « Le retournement »… */
    title: string;
    /** What the coach says of it (HTML). */
    text: string;
    mood: 'cheer' | 'happy' | 'think' | 'oops' | 'wow' | 'neutral';
    /** The move the story is about (its index from 0), to go and see it. */
    ply: number | null;
}

const ERRORS: readonly MoveClass[] = ['mistake', 'miss', 'blunder'];
/** A gain is named from this many pawns: one pawn does not tell a game. */
const TELLING = 2;
/** An error that costs this much (points of winning chances, out of 100) can decide a game. */
const DECISIVE = 15;
const sideOf = (color: Color): Side => (color === 'white' ? 'w' : 'b');

/** « 12.Fxf6 », « 11…Fb4 ». */
export function moveLabel(index: number, san: string, first: Color = 'white'): string {
    const offset = first === 'white' ? 0 : 1;
    const number = Math.floor((index + offset) / 2) + 1;
    const black = (index + offset) % 2 === 1;
    return `${number}${black ? '…' : '.'}${frenchMove(san)}`;
}

/**
 * The story of a game.
 * @param player the side of the player the report is for
 * @param result the player's result
 * @param coach who tells it
 */
export function storyOf(plies: readonly StoryPly[], player: Color, result: 'win' | 'loss' | 'draw' | null, first: Color = 'white', ideasAt: (index: number) => Idea[] = (i) => reason(contextAt(plies, i)), coach?: CoachName): Story | null {
    if (plies.length < 4) return null;
    const me = sideOf(player);
    const moverOf = (i: number): Side => (plies[i]!.fen.split(' ')[1] === 'b' ? 'b' : 'w');
    const mine = (i: number) => moverOf(i) === me;
    const last = plies.length - 1;
    const mate = ideasAt(last).find((i) => i.kind === 'mate');
    const winForMe = (i: number) => {
        if (mate && i === last) return mine(last) ? 100 : 0;
        const w = winPercent({ cp: plies[i]!.cp, mate: plies[i]!.mate });
        return me === 'w' ? w : 100 - w;
    };
    const label = (i: number) => `<strong>${moveLabel(i, plies[i]!.san, first)}</strong>`;
    const winner: Side | null = result === 'win' ? me : result === 'loss' ? (me === 'w' ? 'b' : 'w') : mate ? moverOf(last) : null;
    const voice: Voice = { viewer: player, level: 'debutant', coach };
    const say = speaker(voice);

    // A mate with a name. One without says nothing the score does not: what turned the game comes first.
    if (mate?.theme) {
        const name = THEME_NAMES[mate.theme];
        // « Mat d’Anastasia » keeps the name of the lady.
        const one = `un ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
        return mine(last)
            ? { kind: 'mate', title: name, text: say(`${name} pour finir : ${label(last)} ! Une partie conclue en beauté.`, `Comment as-tu conclu ? Par ${one} : ${label(last)}. Du travail propre.`), mood: 'cheer', ply: last }
            : { kind: 'mate', title: name, text: say(`Il conclut par ${one} (${label(last)}). On retiendra le motif !`, `Comment a-t-il conclu ? Par ${one} : ${label(last)}. Le reconnaîtras-tu, la prochaine fois ?`), mood: 'oops', ply: last };
    }

    // The move that turned the game. When it was won: an error of the loser, counted less what the winner gave straight
    // back (a mistake nobody punished turned nothing), the heaviest of those the coach can tell. In a draw: the one that
    // could have changed everything.
    const isError = (i: number) => ERRORS.includes(plies[i]?.class ?? 'good');
    const weight = (i: number) => (!winner ? plies[i]!.loss : moverOf(i) === winner ? 0 : plies[i]!.loss - (isError(i + 1) ? plies[i + 1]!.loss : 0));
    const tacticAt = (i: number) => (plies[i] ? ideasAt(i).find((idea) => idea.kind === 'tactic' && idea.by === winner && idea.theme) : undefined);
    /** A piece there to take, and taken: no tactic to name, but what it wins can be told. */
    const captureAt = (i: number) => ideasAt(i).find((idea) => idea.kind === 'wins' && idea.detail !== 'back' && idea.by === winner && (idea.gain ?? 0) >= TELLING);
    const costAt = (i: number) => {
        const cost = costOf(ideasAt(i));
        return cost && worthOf(cost) >= TELLING ? cost : null;
    };
    const mates = (i: number) => ideasAt(i).some(({ mistake }) => mistake?.blow?.motif === 'mate' && mistake.blow.by === winner);
    const errors = plies.map((_, i) => i).filter((i) => isError(i) && weight(i) > 0).sort((a, b) => weight(b) - weight(a) || a - b);
    const heavy = errors.filter((i) => weight(i) >= DECISIVE);
    const told = winner ? heavy.find((i) => tacticAt(i + 1) || costAt(i) || mates(i)) : undefined;
    const turning = told ?? errors[0] ?? -1;

    if (!winner) {
        if (heavy.length) {
            return { kind: 'draw', title: 'Le partage', text: say(`Une nulle, mais pas sans frissons : ${label(turning)} aurait pu tout changer.`, `Une nulle. Un coup pouvait-il tout changer ? Oui : ${label(turning)}.`), mood: 'think', ply: turning };
        }
        return { kind: 'balanced', title: 'Bataille égale', text: say('Une partie équilibrée de bout en bout : personne n’a vraiment pris le dessus.', 'Qui a pris le dessus ? Personne : une partie équilibrée de bout en bout.'), mood: 'neutral', ply: null };
    }

    /** The tactic that won, played by the winner: its title names it, the sentence says what it wins. */
    const won = (i: number): Story => {
        const tactic = tacticAt(i) ?? captureAt(i)!;
        // Counted from the mistake that allowed it, as it is told on that move: it may have taken something first.
        const allowed = i > 0 && moverOf(i - 1) !== winner ? costOf(ideasAt(i - 1)) : null;
        const toll = allowed ? { lost: allowed.won, won: allowed.lost } : tactic.toll;
        const gain = allowed ? worthOf(allowed) : tactic.gain ?? 0;
        const counts = gain >= (allowed ? 1 : TELLING);
        const title = THEME_NAMES[tactic.theme ?? 'hangingPiece'];
        if (winner === me) {
            const after = conversion(plies, i, winner, ideasAt, voice);
            const wins = counts ? winText(toll, gain) : '';
            return {
                kind: 'tactic',
                title,
                text: say(
                    `Le coup de la partie : ${label(i)} !${wins && ` Tu gagnes ${wins}.`}${after} Une victoire ${after ? 'tactique, puis de la technique' : 'tactique'}.`,
                    `Un coup a tout décidé : ${label(i)}.${wins && ` Tu y gagnes ${wins}.`}${after} Du travail propre. L’avais-tu prévu ?`,
                ),
                mood: 'cheer',
                ply: i,
            };
        }
        const loses = counts ? lossText(toll && { lost: toll.won, won: toll.lost }, gain, me, voice) : '';
        return {
            kind: 'tactic',
            title,
            text: say(
                `Le ${told === undefined ? 'moment clé' : 'tournant'} : ${label(i)}.${loses && ` Tu perds ${loses}.`} Regardons comment l’éviter.`,
                `${told === undefined ? 'Quel a été le moment clé ?' : 'Où la partie a-t-elle tourné ? Sur'} ${label(i)}${loses && ` : tu y perds ${loses}`}. Pouvais-tu l’éviter ? On regarde.`,
            ),
            mood: 'think',
            ply: i,
        };
    };
    if (told !== undefined && tacticAt(told + 1)) return won(told + 1);

    // A comeback: the winner was lost at some point.
    const winnerWin = (i: number) => (winner === me ? winForMe(i) : 100 - winForMe(i));
    const lowest = plies.reduce((low, _, i) => Math.min(low, winnerWin(i)), 100);
    if (lowest < 25) {
        const [title, ply, on] = ['Le retournement', turning >= 0 ? turning : null, turning >= 0 ? label(turning) : ''];
        return winner === me
            ? { kind: 'comeback', title, text: say(`C’était mal parti, mais tu n’as rien lâché${on && ` : tout a basculé sur ${on}`}. Quel retournement !`, `Perdu ? Pas encore : tu n’as rien lâché${on && `, et ${on} a tout changé`}. Un beau retournement.`), mood: 'wow', ply }
            : { kind: 'comeback', title, text: say(`Tu avais la partie en main, puis ${on ? `${on} a tout fait basculer` : 'elle t’a échappé'}. Ça arrive aux meilleurs.`, `Tu avais la partie en main. ${on ? `Qu’est-ce qui a tout changé ? ${on}. On le revoit ensemble.` : 'Où t’a-t-elle échappé ? On le cherche ensemble.'}`), mood: 'oops', ply };
    }

    // When nothing tells what the turn cost, the first tactic of the winner after it, or the first piece taken.
    if (told === undefined) {
        const after = (found: (i: number) => Idea | undefined) => plies.findIndex((_, i) => i >= turning && found(i));
        const later = [after(tacticAt), after(captureAt)].find((i) => i >= 0);
        if (later !== undefined) return won(later);
    }

    // A blunder without a named tactic.
    if (heavy.length) {
        const cost = costAt(turning);
        const loss = cost ? lossText(cost, worthOf(cost), moverOf(turning), voice) : null;
        const mated = mates(turning) ? 'ce coup permettait le mat' : null;
        const on = `${say('Tout s’est joué sur', 'Où s’est jouée la partie ? Sur')} ${label(turning)}`;
        return winner === me
            ? { kind: 'blunder', title: 'Le cadeau', text: `${on} : ${loss ? `il y perd ${loss}` : mated ?? 'il a laissé passer quelque chose'}, et tu en as profité.${conversion(plies, turning, winner, ideasAt, voice)}`, mood: 'happy', ply: turning }
            : { kind: 'blunder', title: 'La gaffe', text: `${on}${loss ? ` : tu y perds ${loss}` : mated ? ` : ${mated}` : ''}. ${say('Une gaffe, ça arrive : on la regarde ensemble pour ne plus la refaire.', 'Quelle question a manqué ? On la cherche ensemble.')}`, mood: 'oops', ply: turning };
    }

    // Decided in the endgame.
    const lateTurn = turning >= 0 && plies[turning]!.phase === 'endgame';
    if (lateTurn) {
        const asked = `Où s’est jouée la partie ? En finale, sur ${label(turning)}.`;
        return winner === me
            ? { kind: 'endgame', title: 'La finale', text: `${say(`Tout s’est décidé en finale, sur ${label(turning)}.`, asked)} La technique a fait la différence.`, mood: 'happy', ply: turning }
            : { kind: 'endgame', title: 'La finale', text: say(`La partie s’est jouée en finale (${label(turning)}). Les finales, ça s’apprend : on en travaille une ?`, `${asked} Les finales s’apprennent : on en travaille une ?`), mood: 'think', ply: turning };
    }

    // A slow squeeze: no single blow, small advantages piled up; what they were made of, when it shows.
    const built = builtOn(plies, winner, winnerWin);
    const how = built ? `, surtout ${winner === me ? built.mine : built.theirs}` : '';
    return winner === me
        ? { kind: 'squeeze', title: 'La progression', text: say(`Tu as accumulé les petits avantages, coup après coup${how}. Une victoire stratégique.`, `Un grand coup ? Non : de petits avantages, coup après coup${how}. Une victoire patiente.`), mood: 'happy', ply: null }
        : { kind: 'squeeze', title: 'La progression', text: `${say('Il n’y a pas eu de grosse gaffe', 'Une grosse gaffe ? Non')} : ton adversaire a pris l’avantage petit à petit${how}. ${say('Regardons où.', 'Sais-tu où ? On regarde.')}`, mood: 'think', ply: turning >= 0 ? turning : null };
}

const worthOf = ({ lost, won }: Toll) => lost.reduce((sum, role) => sum + WORTH[role], 0) - won.reduce((sum, role) => sum + WORTH[role], 0);

/** What a mistake costs the one who makes it, as it is told on that move. */
function costOf(ideas: readonly Idea[]): Toll | null {
    const mistake = ideas.find((idea) => idea.mistake)?.mistake;
    return (mistake && mistake.cause !== 'chance' && mistake.blow?.toll) || null;
}

/** What a slow advantage is made of, told for the winner and for the loser. */
const BUILT: Partial<Record<Concept, { mine: string; theirs: string }>> = {
    mobility: { mine: 'grâce à des pièces plus actives', theirs: 'avec des pièces plus actives' },
    space: { mine: 'en prenant de l’espace', theirs: 'en prenant de l’espace' },
    king: { mine: 'en mettant la pression sur son roi', theirs: 'en mettant la pression sur ton roi' },
    threats: { mine: 'en multipliant les menaces', theirs: 'en multipliant les menaces' },
    passed: { mine: 'grâce à tes pions passés', theirs: 'grâce à ses pions passés' },
    pieces: { mine: 'grâce à des pièces mieux placées', theirs: 'avec des pièces mieux placées' },
    pawns: { mine: 'grâce à une meilleure structure de pions', theirs: 'grâce à une meilleure structure de pions' },
};
/** How far back the advantage is looked for, in plies, and how much a concept must have grown (Stockfish's pawns). */
const BUILT_SPAN = 16;
const BUILT_MIN = 0.4;

/**
 * The concept of Stockfish's classical evaluation that grew the most for the winner on the way to a
 * clear advantage (75 % of winning chances): what a slow win was built on.
 */
function builtOn(plies: readonly StoryPly[], winner: Side, chances: (i: number) => number): { mine: string; theirs: string } | null {
    const clear = plies.findIndex((_, i) => chances(i) >= 75);
    if (clear < 0) return null;
    const from = Math.max(0, clear - BUILT_SPAN);
    const to = plies[clear + 1]?.fen ?? plies[clear]!.fen;
    const a = conceptTerms(plies[from]!.fen);
    const b = conceptTerms(to);
    const sign = winner === 'w' ? 1 : -1;
    const best = (Object.keys(BUILT) as Concept[])
        .map((concept) => ({ concept, delta: (b[concept] - a[concept]) * sign }))
        .sort((x, y) => y.delta - x.delta)[0];
    return best && best.delta >= BUILT_MIN ? BUILT[best.concept]! : null;
}

/** How the player finished the job after the decisive moment. */
function conversion(plies: readonly StoryPly[], from: number, winner: Side, ideasAt: (i: number) => Idea[], voice: Voice): string {
    const say = speaker(voice);
    let trades = 0;
    let king = 0;
    for (let i = from + 1; i < plies.length; i++) {
        if ((plies[i]!.fen.split(' ')[1] === 'b' ? 'b' : 'w') !== winner) continue;
        const kinds = ideasAt(i).map((idea) => idea.kind);
        if (kinds.includes('trade')) trades++;
        if (kinds.includes('kingActivity') && plies[i]!.phase === 'endgame') king++;
    }
    if (king >= 2 && trades >= 1) return say(' Ensuite, les échanges, puis une finale menée avec le roi.', ' Ensuite, des échanges, puis ton roi a mené la finale.');
    if (king >= 2) return say(' Ensuite, une finale menée avec le roi.', ' Ensuite, ton roi a mené la finale.');
    if (trades >= 1) return ' Ensuite, les échanges pour simplifier.';
    return '';
}
