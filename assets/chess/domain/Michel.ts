import type { MoveClass } from './Review.ts';
import type { Color } from './types.ts';

/**
 * What Michel says. Michel is the coach of the app: an old moustached enthusiast who has seen every
 * opening at the Café de la Régence and still gets excited by a good fork. He speaks to the player
 * familiarly (« tu »), short sentences, warm, never mean, a little old-fashioned.
 *
 * Every function returns a line and a mood (the face he makes). No browser here: Coach.ts shows them.
 */
export type Mood = 'neutral' | 'happy' | 'think' | 'wow' | 'oops' | 'cheer';
export type Tone = 'good' | 'bad' | 'sun' | null;

export interface Line {
    text: string;
    mood: Mood;
    tone?: Tone;
}

type Random = () => number;

function pick<T>(list: readonly T[], random: Random = Math.random): T {
    return list[Math.floor(random() * list.length) % list.length]!;
}

/** Names come from the players (usernames): they are escaped, the lines being shown as HTML. */
export function escapeHtml(text: string): string {
    return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const side = (color: Color) => (color === 'white' ? 'les Blancs' : 'les Noirs');

// —— Everyday ——

export function greeting(hour: number, rawName: string, random: Random = Math.random): Line {
    const name = escapeHtml(rawName);
    const moment = hour < 5 ? 'nuit' : hour < 12 ? 'matin' : hour < 18 ? 'après-midi' : 'soir';
    const lines: Record<string, string[]> = {
        nuit: [`Encore debout, ${name} ? Un petit problème et au lit !`, `La nuit, les fous se promènent en diagonale… On joue ?`],
        matin: [`Bonjour ${name} ! Un café, un problème, et la journée est lancée.`, `Ah, ${name} ! Les cases sont fraîches ce matin. On s’y met ?`, `Bien dormi, ${name} ? Moi j’ai rêvé d’un gambit dame.`],
        'après-midi': [`Te voilà, ${name} ! J’ai mis l’échiquier en place.`, `Bon après-midi, ${name}. Une petite partie pour digérer ?`, `${name} ! Justement, je cherchais un adversaire.`],
        soir: [`Bonsoir ${name} ! L’heure des grandes parties.`, `Ah, ${name}, le soir c’est l’heure des finales. On en fait une ?`, `Bonsoir ! Rien de tel qu’une fourchette avant le dîner.`],
    };
    return { text: pick(lines[moment]!, random), mood: 'happy' };
}

export const TIPS: readonly string[] = [
    'Avant chaque coup, demande-toi : qu’est-ce qu’il menace, lui ?',
    'Un cavalier au bord de l’échiquier, c’est un cavalier qui s’ennuie.',
    'Roque tôt : ton roi sera bien mieux au chaud.',
    'Échecs, prises, menaces : regarde-les toujours dans cet ordre.',
    'Une tour sur une colonne ouverte, c’est une tour heureuse.',
    'En finale, le roi est une pièce forte : fais-le marcher !',
    'Ne sors pas ta dame trop tôt, elle se fera chasser.',
    'Deux fous ensemble, c’est une paire de ciseaux.',
    'Un pion passé doit avancer, disait mon vieux maître.',
    'Quand tu as trouvé un bon coup, cherches-en un meilleur.',
    'Les pièces mal placées perdent les parties. Améliore la pire.',
    'Contrôle le centre : c’est le cœur de l’échiquier.',
];

export function tip(random: Random = Math.random): Line {
    return { text: pick(TIPS, random), mood: 'think' };
}

// —— Puzzles ——

/** Who has the move, said first at the top of his bubble: the line under it need not say it again. */
export function puzzleTrait(color: Color): string {
    return color === 'white' ? 'Trait aux Blancs' : 'Trait aux Noirs';
}

export function puzzleStart(random: Random = Math.random): Line {
    return {
        text: pick([
            'À toi ! Trouve le coup le plus fort.',
            'Il y a un coup qui fait mal. Je t’écoute !',
            'Regarde bien : quelque chose de fort se cache ici.',
            'Une position pour toi. Prends ton temps, cherche le coup qui tue.',
        ], random),
        mood: 'neutral',
    };
}

/** A move found, the puzzle going on: how many are left is never said, it would be a hint. */
export function puzzleCorrect(random: Random = Math.random): Line {
    return {
        text: pick(['Oui ! Continue comme ça.', 'Exactement ! Et maintenant ?', 'Très bien vu. La suite !', 'Bravo, c’est ça. Ne t’arrête pas !'], random),
        mood: 'happy',
        tone: 'good',
    };
}

export function puzzleWrong(random: Random = Math.random): Line {
    return {
        text: pick(['Aïe, pas celui-là ! Regarde encore.', 'Hmm, ce n’est pas le bon coup. Réessaie !', 'Presque ! Mais l’adversaire a une réponse.', 'Oh là ! Ça ne marche pas. Cherche encore.'], random),
        mood: 'oops',
        tone: 'bad',
    };
}

export function puzzleSolved(clean: boolean, random: Random = Math.random): Line {
    return clean
        ? { text: pick(['Magnifique ! Du premier coup !', 'Formidable ! Tu as l’œil d’un vieux renard.', 'Bravo ! Ça, c’est du travail propre.', 'Champion ! Je n’aurais pas fait mieux.'], random), mood: 'cheer', tone: 'good' }
        : { text: pick(['Résolu ! Avec un coup de pouce, mais résolu.', 'Voilà ! La prochaine fois, tu le trouveras seul.'], random), mood: 'happy', tone: 'good' };
}

/** The puzzles solved in a row, as the server counts them after a result. */
export interface PuzzleStreak {
    current: number;
    best: number;
    record: boolean;
    milestone: boolean;
    /** The streak a miss has just ended (0 when it goes on). */
    broken: number;
}

/** After the result, a word on the streak when there is one to say; else null. */
export function puzzleStreakLine(streak: PuzzleStreak): Line | null {
    const n = streak.current;
    if (streak.milestone && streak.record) return { text: `<strong>${n}</strong> d’affilée, et c’est ton record ! Bonus de série.`, mood: 'wow', tone: 'good' };
    if (streak.milestone) return { text: `<strong>${n}</strong> problèmes d’affilée ! Bonus de série.`, mood: 'cheer', tone: 'good' };
    if (streak.record) return { text: `Nouveau record : <strong>${n}</strong> problèmes d’affilée !`, mood: 'wow', tone: 'good' };
    if (streak.broken >= 3) return { text: `Ta série de ${streak.broken} s’arrête là. On en relance une ?`, mood: 'think' };
    return null;
}

export function puzzleHint(level: 1 | 2): Line {
    return level === 1
        ? { text: 'Regarde la case dorée : c’est cette pièce qui doit bouger. Mais où ?', mood: 'think', tone: 'sun' }
        : { text: 'Bon, je te montre la flèche. Mais retiens bien l’idée !', mood: 'think', tone: 'sun' };
}

export function puzzleSolution(): Line {
    return { text: 'Regarde bien la solution. Ensuite, touche « Comprendre » : je t’explique l’idée.', mood: 'think' };
}

/** The puzzle done again from the start, once it was over: for learning, nothing counts any more. */
export function puzzleAgain(clean: boolean, random: Random = Math.random): Line {
    return clean
        ? { text: pick(['Cette fois, c’est propre ! L’idée est à toi maintenant.', 'Voilà, du premier coup. Tu ne l’oublieras plus.'], random), mood: 'happy', tone: 'good' }
        : { text: 'Tu y es arrivé. Refais-le encore une fois, sans aide ?', mood: 'neutral' };
}

export function puzzleRetry(): Line {
    return { text: 'Allez, on reprend. Prends ton temps.', mood: 'neutral' };
}

// —— The player's own mistakes ——

export function mistakeStart(rawOpponent: string, played: string, random: Random = Math.random): Line {
    const opponent = escapeHtml(rawOpponent);
    return {
        text: pick([
            `Contre ${opponent}, tu as joué ${played}. Ça t’a coûté cher… Trouve mieux !`,
            `Tu te souviens ? Ici tu as joué ${played}. Il y avait bien plus fort.`,
            `Cette position contre ${opponent}… ${played} n’était pas le bon. À toi de corriger !`,
        ], random),
        mood: 'think',
    };
}

export function mistakeChecking(): Line {
    return { text: 'Hmm, laisse-moi vérifier ton coup…', mood: 'think' };
}

export function mistakeFound(exact: boolean, mastered: boolean): Line {
    const base = exact ? 'Exactement ! C’est le coup qu’il fallait.' : 'Très bien ! Pas le coup du moteur, mais tout aussi bon.';
    return { text: mastered ? `${base} Erreur corrigée : elle quitte ta liste !` : base, mood: 'cheer', tone: 'good' };
}

export function mistakeMissed(best: string): Line {
    return { text: `Pas encore… Il fallait jouer ${best}. Regarde la flèche, et retiens l’idée.`, mood: 'oops', tone: 'bad' };
}

export function mistakeAnswer(best: string): Line {
    return { text: `La réponse : ${best}. Elle reviendra, et cette fois tu la trouveras !`, mood: 'neutral', tone: 'sun' };
}

// —— The rush ——

export function rushStart(minutes: number, random: Random = Math.random): Line {
    return { text: pick([`${minutes} minutes, trois vies. Vite et bien, c’est parti !`, `Top chrono ! Ne réfléchis pas trop, fais confiance à ton œil.`, `Allez ! Je compte les points.`], random), mood: 'cheer' };
}

export function rushSolved(score: number, streak: number, random: Random = Math.random): Line {
    if (streak > 0 && streak % 5 === 0) return { text: pick([`${streak} d’affilée ! Tu es en feu !`, `${streak} sans faute, quelle série !`], random), mood: 'cheer', tone: 'good' };
    if (score === 1) return { text: 'Et un ! Le suivant arrive.', mood: 'happy', tone: 'good' };
    return { text: pick(['Oui !', 'Bien !', 'Joli !', 'Suivant !', 'Ça roule !', 'Bravo !', 'Hop !'], random), mood: 'happy', tone: 'good' };
}

export function rushWrong(strikes: number, max: number): Line {
    const left = max - strikes;
    return left > 0
        ? { text: left === 1 ? 'Raté… Plus qu’une vie, concentre-toi !' : 'Raté ! Pas grave, on enchaîne.', mood: 'oops', tone: 'bad' }
        : { text: 'Trois erreurs, c’est fini !', mood: 'oops', tone: 'bad' };
}

export function rushEnd(score: number, record: boolean): Line {
    if (record) return { text: `Nouveau record ! ${score} problèmes, je n’en reviens pas !`, mood: 'cheer', tone: 'good' };
    if (score >= 20) return { text: `${score} problèmes ! Une sacrée course.`, mood: 'wow', tone: 'good' };
    if (score >= 8) return { text: `${score} problèmes, pas mal du tout. On remet ça ?`, mood: 'happy' };
    return { text: 'Une course, ça s’entraîne. Tu iras plus vite la prochaine fois !', mood: 'neutral' };
}

// —— Games ——

export function gameStart(rawOpponent: string, random: Random = Math.random): Line {
    const opponent = escapeHtml(rawOpponent);
    return { text: pick([`Contre ${opponent} ? Bonne partie, et regarde ses menaces !`, `${opponent} t’attend. Développe tes pièces et roque !`, `Allez, montre à ${opponent} ce que tu sais faire.`], random), mood: 'happy' };
}

export function gameHint(): Line {
    return { text: 'Regarde la flèche : c’est ce que je jouerais à ta place.', mood: 'think', tone: 'sun' };
}

export function gameOver(result: 'win' | 'loss' | 'draw', random: Random = Math.random): Line {
    if (result === 'win') return { text: pick(['Victoire ! Ah, je suis fier de toi !', 'Gagné ! On regarde ensemble ce qui a marché ?', 'Bravo ! Une belle partie, ça se savoure.'], random), mood: 'cheer', tone: 'good' };
    if (result === 'loss') return { text: pick(['Perdu, mais chaque défaite t’apprend quelque chose. On regarde ?', 'Ce n’est pas grave ! Analysons ta partie, tu verras vite où ça a coincé.', 'Aïe. Allez, on comprend l’erreur et on y retourne !'], random), mood: 'oops', tone: 'bad' };
    return { text: pick(['Nulle ! Une partie bien disputée.', 'Partage des points. Pas mal du tout !'], random), mood: 'neutral' };
}

// —— The review of a game ——

export function analysing(progress: number, random: Random = Math.random): Line {
    if (progress < 30) return { text: pick(['Je sors mes lunettes et je regarde ta partie…', 'Voyons voir cette partie, coup par coup…'], random), mood: 'think' };
    if (progress < 70) return { text: pick(['Hmm, intéressant… Très intéressant.', 'Je note, je note…', 'Il y a des choses à dire, tu vas voir !'], random), mood: 'think' };
    return { text: pick(['J’ai presque fini !', 'Encore quelques coups…'], random), mood: 'think' };
}

export function reviewSummary(accuracy: number | null, blunders: number, mistakes: number, result: 'win' | 'loss' | 'draw' | null, random: Random = Math.random): Line {
    if (accuracy === null) return { text: 'Voici le bilan de la partie. Parcours-la avec moi !', mood: 'neutral' };
    if (accuracy >= 90) return { text: pick([`${frenchPercent(accuracy)} de précision ! On dirait du Capablanca.`, `Quelle partie ! ${frenchPercent(accuracy)} de précision, c’est du grand art.`], random), mood: 'cheer', tone: 'good' };
    if (accuracy >= 75) return { text: `Une partie solide, ${frenchPercent(accuracy)} de précision.${blunders ? ` Mais ${blunders === 1 ? 'une gaffe' : `${blunders} gaffes`} : on les regarde ?` : ' Pas une seule gaffe, bravo !'}`, mood: 'happy', tone: 'good' };
    if (accuracy >= 55) return { text: `${frenchPercent(accuracy)} de précision. ${mistakes + blunders > 0 ? `Il y a ${mistakes + blunders} moment${mistakes + blunders > 1 ? 's' : ''} où tout a basculé : regardons-les.` : 'On peut faire mieux, je te montre.'}`, mood: 'think' };
    return { text: result === 'win' ? `Gagné, mais à ${frenchPercent(accuracy)} de précision… La chance sourit aux audacieux ! Regardons tes erreurs.` : `Une partie difficile : ${frenchPercent(accuracy)} de précision. Pas de panique, on va comprendre ensemble.`, mood: result === 'win' ? 'wow' : 'oops' };
}

/**
 * Michel's comment on one move of the review.
 * @param mine whether the move is the reviewed player's (he speaks to them), or the opponent's
 */
export function commentMove(cls: MoveClass, san: string, bestSan: string | null, mine: boolean, random: Random = Math.random): Line {
    const who = mine ? 'Tu joues' : 'Ton adversaire joue';
    const better = bestSan && bestSan !== san ? ` Il fallait <strong>${bestSan}</strong>.` : '';
    switch (cls) {
        case 'great':
            return { text: mine ? pick([`<strong>${san}</strong> ! Très bien, c’était le seul bon coup.`, `Bravo, <strong>${san}</strong> : il fallait le trouver, celui-là !`], random) : `${who} <strong>${san}</strong>, le seul bon coup. Bien trouvé, de son côté.`, mood: mine ? 'cheer' : 'wow', tone: mine ? 'good' : null };
        case 'book':
            return { text: mine ? pick([`<strong>${san}</strong> : coup théorique, on est dans les livres.`, `<strong>${san}</strong>, la théorie ! Les maîtres jouent ça.`], random) : `${who} <strong>${san}</strong> : toujours la théorie.`, mood: 'neutral', tone: null };
        case 'miss':
            return { text: mine ? pick([`<strong>${san}</strong>… Occasion manquée ! Il venait de se tromper.${better}`, `Dommage, <strong>${san}</strong> laisse passer sa chance… ta chance !${better}`], random) : `${who} <strong>${san}</strong> et rate l’occasion de punir ton erreur. Ouf !`, mood: mine ? 'oops' : 'happy', tone: mine ? 'sun' : 'good' };
        case 'best':
            return { text: mine ? pick([`<strong>${san}</strong> : le meilleur coup ! Rien à redire.`, `<strong>${san}</strong>, exactement ce que j’aurais joué.`, `Parfait, <strong>${san}</strong> !`], random) : `${who} <strong>${san}</strong>, le meilleur coup. Il ne se laisse pas faire !`, mood: mine ? 'happy' : 'neutral', tone: mine ? 'good' : null };
        case 'excellent':
            return { text: mine ? pick([`<strong>${san}</strong> : excellent, presque aussi fort que le meilleur.`, `Très bon, <strong>${san}</strong>.`], random) : `${who} <strong>${san}</strong>. Un excellent coup.`, mood: mine ? 'happy' : 'neutral', tone: mine ? 'good' : null };
        case 'good':
            return { text: `<strong>${san}</strong> : un bon coup, solide.${mine && better ? ` Encore mieux :${better.replace(' Il fallait', '')}` : ''}`, mood: 'neutral' };
        case 'forced':
            return { text: `<strong>${san}</strong> : coup forcé, il n’y avait pas le choix.`, mood: 'neutral' };
        case 'inaccuracy':
            return { text: mine ? pick([`<strong>${san}</strong> : une imprécision.${better}`, `Hmm, <strong>${san}</strong>, ce n’est pas le plus précis.${better}`], random) : `${who} <strong>${san}</strong>, une imprécision. Une petite chance pour toi !`, mood: 'think', tone: 'sun' };
        case 'mistake':
            return { text: mine ? pick([`Oh ! <strong>${san}</strong> est une erreur.${better}`, `<strong>${san}</strong>… Là, tu laisses filer l’avantage.${better}`], random) : `${who} <strong>${san}</strong>, une erreur ! Tu pouvais en profiter.`, mood: mine ? 'oops' : 'wow', tone: mine ? 'bad' : 'sun' };
        case 'blunder':
            return { text: mine ? pick([`Aïe aïe aïe, <strong>${san}</strong> est une gaffe !${better}`, `Ouh là ! <strong>${san}</strong>, c’est la gaffe.${better} Regarde la flèche.`, `<strong>${san}</strong> ?? Ça, ça fait mal.${better}`], random) : `${who} <strong>${san}</strong>, une gaffe ! C’était le moment de frapper.`, mood: mine ? 'oops' : 'wow', tone: mine ? 'bad' : 'sun' };
    }
}

function splitBetter(text: string): [string, string] {
    const index = text.search(/ (Il fallait|Encore mieux)/);
    return index < 0 ? [text, ''] : [text.slice(0, index), text.slice(index + 1)];
}

/** The headline of a move in the review's bubble: « e6 est le meilleur », « Df6 est une erreur ». */
const VERDICTS: Record<MoveClass, string> = {
    great: 'est très bien', best: 'est le meilleur', excellent: 'est excellent', good: 'est un bon coup', book: 'est théorique',
    inaccuracy: 'est une imprécision', mistake: 'est une erreur', miss: 'est une occasion manquée', blunder: 'est une gaffe', forced: 'est forcé',
};

export function moveHeadline(cls: MoveClass, san: string): string {
    return `${san} ${VERDICTS[cls]}`;
}

/**
 * Under the headline, what the move does (domain/Insight.ts), then what was better; without ideas,
 * Michel's own comment on the move.
 */
const EXPECTED: readonly MoveClass[] = ['inaccuracy', 'mistake', 'blunder', 'miss'];

export function moveExplanation(cls: MoveClass, san: string, bestSan: string | null, mine: boolean, ideas: string[], random: Random = Math.random): Line {
    const line = commentMove(cls, san, bestSan, mine, random);
    if (ideas.length === 0) return line;
    const [, better] = splitBetter(line.text);
    // The ideas may already name the better move (« Tu pouvais jouer d5 ! »).
    const said = bestSan !== null && ideas.some((idea) => idea.includes(`<strong>${bestSan}</strong>`));
    // After a mistake of either side, the expected move is always named (its arrow is on the board).
    const expected = better || (bestSan && EXPECTED.includes(cls) ? `Le coup attendu : <strong>${bestSan}</strong>.` : '');
    return { ...line, text: `${ideas.join(' ')}${expected && !said ? ` ${expected}` : ''}` };
}

/** A move of a line shown by Michel (the best line, the punishment): what it does. */
export function commentLine(kind: 'best' | 'explain', san: string, ideas: string[], first: boolean): Line {
    const head = first
        ? kind === 'best' ? `Le meilleur coup : <strong>${san}</strong>.` : `Voilà pourquoi : <strong>${san}</strong> !`
        : `Puis <strong>${san}</strong>.`;
    return { text: `${head}${ideas.length ? ` ${ideas.join(' ')}` : ''}`, mood: kind === 'best' ? 'happy' : 'think', tone: first && kind === 'best' ? 'good' : null };
}

export function reviewStart(): Line {
    return { text: 'La position de départ. « Suivant » déroule la partie jusqu’au premier moment à voir, et je commente !', mood: 'neutral' };
}

/** Before the review: Michel offers to look at the game (seconds: about how long it takes). */
export function reviewOffer(seconds: string): Line {
    return { text: `On regarde ta partie ensemble ? J’ai mes lunettes, il me faut à peine ${seconds}.`, mood: 'happy' };
}

/** The review could not be finished (the engine stopped). */
export function reviewFailed(): Line {
    return { text: 'Mon moteur a calé en route… Ça arrive aux meilleurs. On réessaie ?', mood: 'oops', tone: 'bad' };
}

/** The game replayed before any review: the engine is there, Michel waits for the review to comment. */
export function reviewUnanalysed(): Line {
    return { text: 'Tu peux rejouer la partie et allumer le moteur. Pour mes commentaires, lance l’analyse depuis le bilan.', mood: 'neutral' };
}

/** A move of the player's own, off the game: a variation, which the engine judges. */
export function reviewVariation(san: string): Line {
    return { text: `Et avec <strong>${san}</strong> ? Voyons la suite : le moteur juge, et « Partie » te ramène au jeu.`, mood: 'think' };
}

function frenchPercent(value: number): string {
    return value >= 99.95 ? '100 %' : `${value.toFixed(1).replace('.', ',')} %`;
}
