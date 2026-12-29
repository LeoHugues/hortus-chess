import type { MoveClass } from './Review.ts';
import { escapeHtml, frenchPercent, type Line, momentsText, type Mood, pick, type PuzzleStreak, type Random, type StepTitles } from './Speech.ts';

/**
 * What Michel says. Michel is the first coach of the app: an old moustached enthusiast who has seen every
 * opening at the Café de la Régence and still gets excited by a good fork. He speaks to the player
 * familiarly (« tu »), short sentences, warm, never mean, a little old-fashioned.
 *
 * Every function returns a line and a mood (the face he makes). Véra has her own words for each of them (Vera.ts).
 */
export const NAME: string = 'Michel';

// —— Everyday ——

/** The useful thing of the moment (App\Home\Advisor), after a hello when he sees the player for the first time. */
export function advice(text: string, mood: Mood, hello: { hour: number; name: string } | null): Line {
    const said = escapeHtml(text);
    if (!hello) return { text: said, mood };
    const word = hello.hour < 5 ? 'Encore debout' : hello.hour < 18 ? 'Bonjour' : 'Bonsoir';
    return { text: `${word}, ${escapeHtml(hello.name)}${hello.hour < 5 ? ' ?' : ' !'} ${said}`, mood };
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

/** At once, before the engine has found the answer to the move (domain/coach/Refutation.ts says it then). */
export function puzzleWrong(random: Random = Math.random): Line {
    return {
        text: pick(['Aïe, pas celui-là ! Regarde bien…', 'Hmm, ce n’est pas le bon coup…', 'Oh là ! Voyons ce que ça donne…'], random),
        mood: 'oops',
        tone: 'bad',
    };
}

export function puzzleSolved(clean: boolean, random: Random = Math.random): Line {
    return clean
        ? { text: pick(['Magnifique ! Du premier coup !', 'Formidable ! Tu as l’œil d’un vieux renard.', 'Bravo ! Ça, c’est du travail propre.', 'Chapeau ! Je n’aurais pas fait mieux.'], random), mood: 'cheer', tone: 'good' }
        : { text: pick(['Résolu ! Avec un coup de pouce, mais résolu.', 'Voilà ! La prochaine fois, tu le trouveras sans moi.'], random), mood: 'happy', tone: 'good' };
}

/** After the result, a word on the streak when there is one to say; else null. */
export function puzzleStreakLine(streak: PuzzleStreak): Line | null {
    if (!streak.counted) return null;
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
        : { text: 'Ça y est ! Refais-le encore une fois, sans aide ?', mood: 'neutral' };
}

export function puzzleRetry(): Line {
    return { text: 'Allez, on reprend. Prends ton temps.', mood: 'neutral' };
}

// —— The player's own mistakes ——

/** @param friend the one who sent the position (« bats ma position »), when it is not the player's own */
export function mistakeStart(rawOpponent: string, played: string, random: Random = Math.random, friend = ''): Line {
    if (friend) return { text: `${escapeHtml(friend)} a joué ${played} ici, et l’a regretté. Trouve le bon coup !`, mood: 'think' };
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

/** @param rest the days before the position comes back, when the find counted */
export function mistakeFound(exact: boolean, mastered: boolean, rest: number | null = null): Line {
    const base = exact ? 'Exactement ! C’est le coup qu’il fallait.' : 'Très bien ! Pas le coup du moteur, mais tout aussi bon.';
    const then = mastered
        ? ' Erreur corrigée : elle quitte ta liste !'
        : rest ? ` Je te la remontre dans ${rest === 7 ? 'une semaine' : `${rest} jours`}, pour être sûr.` : '';
    return { text: `${base}${then}`, mood: 'cheer', tone: 'good' };
}

export function mistakeAnswer(best: string): Line {
    return { text: `La réponse : ${best}. Touche « Comprendre », je t’explique pourquoi.`, mood: 'neutral', tone: 'sun' };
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

export function gameOver(result: 'win' | 'loss' | 'draw', random: Random = Math.random): Line {
    if (result === 'win') return { text: pick(['Victoire ! Ah, je suis fier de toi !', 'Gagné ! On regarde ensemble ce qui a marché ?', 'Bravo ! Une belle partie, ça se savoure.'], random), mood: 'cheer', tone: 'good' };
    if (result === 'loss') return { text: pick(['Perdu, mais chaque défaite t’apprend quelque chose. On regarde ?', 'Ce n’est pas grave ! Analysons ta partie, tu verras vite où ça a coincé.', 'Aïe. Allez, on comprend l’erreur et on y retourne !'], random), mood: 'oops', tone: 'bad' };
    return { text: pick(['Nulle ! Une partie bien disputée.', 'Partage des points. Pas mal du tout !'], random), mood: 'neutral' };
}

export function gameAborted(): Line {
    return { text: 'Partie annulée. Pas de souci, on en relance une ?', mood: 'neutral' };
}

// —— Lessons, openings, endgames: the text of each step is the content's own ——

export const STEP: StepTitles = {
    goOn: 'Bien vu, continue !',
    wrong: 'Pas tout à fait. Réessaie !',
    solved: 'Bravo !',
    otherGood: 'Bon coup aussi !',
    nearly: 'Presque !',
    learned: 'Ligne apprise !',
};

export function lessonOver(): Line {
    return { text: 'Bravo ! Tu as tout compris. Maintenant, à toi de le placer dans tes parties !', mood: 'cheer' };
}

export function openingLearned(): Line {
    return { text: 'Sans une erreur, bravo ! Elle rejoint ton répertoire.', mood: 'cheer', tone: 'good' };
}

export function openingHint(): Line {
    return { text: 'Suis la flèche. Mais pour valider la ligne, il faudra la rejouer sans aide !', mood: 'think', tone: 'sun' };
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
    if (accuracy >= 75) return { text: `Une partie solide, ${frenchPercent(accuracy)} de précision${blunders ? `, malgré ${blunders === 1 ? 'une gaffe' : `${blunders} gaffes`}.` : '. Pas une seule gaffe, bravo !'}`, mood: 'happy', tone: 'good' };
    const turns = mistakes + blunders;
    if (accuracy >= 55) return { text: `${frenchPercent(accuracy)} de précision. ${turns > 1 ? `La partie a basculé ${turns} fois.` : turns === 1 ? 'La partie a basculé une fois.' : 'On peut faire mieux !'}`, mood: 'think' };
    return { text: result === 'win' ? `Gagné, mais à ${frenchPercent(accuracy)} de précision… La chance sourit aux audacieux !` : `Une partie difficile : ${frenchPercent(accuracy)} de précision. Pas de panique, on va comprendre ensemble.`, mood: result === 'win' ? 'wow' : 'oops' };
}

/**
 * Michel's comment on one move of the review.
 * @param mine whether the move is the reviewed player's (he speaks to them), or the opponent's
 */
export function commentMove(cls: MoveClass, san: string, mine: boolean, random: Random = Math.random): Line {
    const who = mine ? 'Tu joues' : 'Ton adversaire joue';
    switch (cls) {
        case 'great':
            return { text: mine ? pick([`<strong>${san}</strong> ! Très bien, c’était le seul bon coup.`, `Bravo, <strong>${san}</strong> : il fallait le trouver, celui-là !`], random) : `${who} <strong>${san}</strong>, le seul bon coup. Bien trouvé, de son côté.`, mood: mine ? 'cheer' : 'wow', tone: mine ? 'good' : null };
        case 'book':
            return { text: mine ? pick([`<strong>${san}</strong> : coup théorique, on est dans les livres.`, `<strong>${san}</strong>, la théorie ! Les maîtres jouent ça.`], random) : `${who} <strong>${san}</strong> : toujours la théorie.`, mood: 'neutral', tone: null };
        case 'miss':
            return { text: mine ? pick([`<strong>${san}</strong>… Occasion manquée ! Il venait de se tromper.`, `Dommage, <strong>${san}</strong> laisse passer sa chance… ta chance !`], random) : `${who} <strong>${san}</strong> et rate l’occasion de punir ton erreur. Ouf !`, mood: mine ? 'oops' : 'happy', tone: mine ? 'sun' : 'good' };
        case 'best':
            return { text: mine ? pick([`<strong>${san}</strong> : le meilleur coup ! Rien à redire.`, `<strong>${san}</strong>, exactement ce que j’aurais joué.`, `Parfait, <strong>${san}</strong> !`], random) : `${who} <strong>${san}</strong>, le meilleur coup. Il ne se laisse pas faire !`, mood: mine ? 'happy' : 'neutral', tone: mine ? 'good' : null };
        case 'excellent':
            return { text: mine ? pick([`<strong>${san}</strong> : excellent, presque aussi fort que le meilleur.`, `Très bon, <strong>${san}</strong>.`], random) : `${who} <strong>${san}</strong>. Un excellent coup.`, mood: mine ? 'happy' : 'neutral', tone: mine ? 'good' : null };
        case 'good':
            return { text: `<strong>${san}</strong> : un bon coup, solide.`, mood: 'neutral' };
        case 'forced':
            return { text: `<strong>${san}</strong> : coup forcé, il n’y avait pas le choix.`, mood: 'neutral' };
        case 'inaccuracy':
            return { text: mine ? pick([`<strong>${san}</strong> : une imprécision.`, `Hmm, <strong>${san}</strong>, ce n’est pas le plus précis.`], random) : `${who} <strong>${san}</strong>, une imprécision. Une petite chance pour toi !`, mood: 'think', tone: 'sun' };
        case 'mistake':
            return { text: mine ? pick([`Oh ! <strong>${san}</strong> est une erreur.`, `<strong>${san}</strong>… Là, tu laisses filer l’avantage.`], random) : `${who} <strong>${san}</strong>, une erreur : une chance pour toi !`, mood: mine ? 'oops' : 'wow', tone: mine ? 'bad' : 'sun' };
        case 'blunder':
            return { text: mine ? pick([`Aïe aïe aïe, <strong>${san}</strong> est une gaffe !`, `Ouh là ! <strong>${san}</strong>, c’est la gaffe.`, `<strong>${san}</strong> ?? Ça, ça fait mal.`], random) : `${who} <strong>${san}</strong>, une gaffe ! C’est le moment de frapper.`, mood: mine ? 'oops' : 'wow', tone: mine ? 'bad' : 'sun' };
    }
}

/** @param stops whether there are moments to go through */
export function reviewStart(stops: boolean): Line {
    return { text: stops ? '« Suivant » déroule la partie jusqu’au premier moment à voir.' : 'Avance avec « Suivant » : je commente chaque coup.', mood: 'neutral' };
}

/** The way left before its end: the report again, with the moments still to see. */
export function journeyLeft(count: number): Line {
    return { text: `Il te reste ${momentsText(count)} à voir. Au bout, ce qu’il faut retenir de cette partie.`, mood: 'happy' };
}

/** Every moment has been seen. @param rules how many there are to take away @param before in another visit */
export function journeyOver(rules: number, before: boolean): Line {
    const kept = rules > 1 ? 'les deux choses à retenir' : 'ce qu’il faut retenir';
    return { text: before ? `On l’a déjà revue ensemble. Voici ${kept}.` : `Tu as tout revu, bravo. Voici ${kept} de cette partie.`, mood: before ? 'happy' : 'cheer', tone: 'good' };
}

/** Above it. */
export const journeyOverTitle = (before: boolean): string => (before ? 'À retenir' : 'C’est fini !');

/** A stop there is no question about, before « Pourquoi ? ». @param chance there was better, and nothing was lost */
export function stopIntro(san: string, chance: boolean): Line {
    return { text: `Tu as joué <strong>${san}</strong>. ${chance ? 'Tu avais mieux : regarde.' : 'Regarde la suite.'}`, mood: 'think', tone: 'sun' };
}

/** The first of the two pieces asked for. */
export const ONE_OF_TWO: string = 'Oui !';

/** The move the player has just found: before the reason, and above it. */
export const FOUND: string = 'Bravo !';
export const foundTitle = (san = ''): string => (san ? `Oui, ${san} !` : 'Trouvé !');

/** « À toi »: a better move to find than the one of the game; that one again; another that is not good enough. */
export function retryStart(san: string): Line {
    return { text: `Trouve mieux que <strong>${san}</strong> : joue ton coup sur l’échiquier.`, mood: 'think', tone: 'sun' };
}

export function retrySame(san: string): Line {
    return { text: `C’est le coup de la partie, <strong>${san}</strong> : cherche autre chose !`, mood: 'think', tone: 'sun' };
}

export function retryWrong(san: string): Line {
    return { text: `<strong>${san}</strong> ? Il y a mieux… Essaie encore.`, mood: 'oops', tone: 'sun' };
}

/** On the card of a fine move, in the report; and in place of the moments, when there was no mistake. */
export const FINE_MOVE: string = 'Bien vu !';
export const CLEAN_GAME: string = 'Pas une gaffe, pas une erreur : une partie propre de bout en bout. Chapeau !';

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

/** A move of the player's own, off the game: a variation, which the engine judges. `said`: what the move does, drawn on the board. */
export function reviewVariation(san: string, said = ''): Line {
    return { text: `Et avec <strong>${san}</strong> ? ${said || 'Voyons la suite :'} ${said ? 'Le' : 'le'} moteur juge, et « Partie » te ramène au jeu.`, mood: 'think' };
}
