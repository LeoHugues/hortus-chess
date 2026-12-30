import type { MoveClass } from './Review.ts';
import { escapeHtml, frenchPercent, type Line, momentsText, type Mood, pick, type PuzzleStreak, type Random, type StepTitles } from './Speech.ts';

/**
 * What Véra says. Véra is the second coach of the app: once a tournament player, a pencil in her bun, who has learnt that
 * the right question finds the move. She asks first, then answers; short sentences, a sober word when it is well done, never
 * a mocking one, and hardly ever an exclamation mark. Her own question: « Que veut-il ? ».
 *
 * The same lines as Michel's (Michel.ts), one for one: the same things said at the same moments, with the same face.
 */
export const NAME: string = 'Véra';

// —— Everyday ——

/** The useful thing of the moment (App\Home\Advisor), after a hello when she sees the player for the first time. */
export function advice(text: string, mood: Mood, hello: { hour: number; name: string } | null): Line {
    const said = escapeHtml(text);
    if (!hello) return { text: said, mood };
    const word = hello.hour < 5 ? 'Encore debout' : hello.hour < 18 ? 'Bonjour' : 'Bonsoir';
    return { text: `${word}, ${escapeHtml(hello.name)}${hello.hour < 5 ? ' ?' : '.'} ${said}`, mood };
}

export const TIPS: readonly string[] = [
    'Une question avant chaque coup : que veut-il ?',
    'Un cavalier au bord, combien de cases lui reste-t-il ? La moitié, au mieux.',
    'Ton roi est-il à l’abri ? Sinon, roque d’abord.',
    'Échecs, prises, menaces : as-tu regardé les trois ?',
    'Où est la colonne ouverte ? C’est là que ta tour doit aller.',
    'En finale, qui doit marcher ? Ton roi.',
    'Tu veux sortir ta dame ? Regarde d’abord qui peut la chasser.',
    'Tu as encore tes deux fous ? Ouvre-leur les diagonales.',
    'Un pion passé : qui peut encore l’arrêter ?',
    'Tu as trouvé un bon coup ? Y en a-t-il un meilleur ?',
    'Quelle est ta pièce la moins utile ? Donne-lui une meilleure case.',
    'Qui tient le centre ? C’est de là que partent les attaques.',
];

export function tip(random: Random = Math.random): Line {
    return { text: pick(TIPS, random), mood: 'think' };
}

// —— Puzzles ——

export function puzzleStart(random: Random = Math.random): Line {
    return {
        text: pick([
            'À toi. Quel est le coup le plus fort ?',
            'Un seul coup fait la différence. Lequel ?',
            'Regarde son camp. Qu’est-ce qui ne tient pas ?',
            'Échecs, prises, attaques : que vois-tu ?',
        ], random),
        mood: 'neutral',
    };
}

/** A move found, the puzzle going on: how many are left is never said, it would be a hint. */
export function puzzleCorrect(random: Random = Math.random): Line {
    return {
        text: pick(['C’est ça. Et maintenant ?', 'Exact. Quelle est la suite ?', 'Bien vu. Et après ?', 'Oui. Que joues-tu ensuite ?'], random),
        mood: 'happy',
        tone: 'good',
    };
}

/** At once, before the engine has found the answer to the move (domain/coach/Refutation.ts says it then). */
export function puzzleWrong(random: Random = Math.random): Line {
    return {
        text: pick(['Pas celui-là. Que peut-il répondre ?', 'Pas tout à fait. Que va-t-il jouer ?', 'Ce n’est pas le bon coup. Regarde sa réponse.'], random),
        mood: 'oops',
        tone: 'bad',
    };
}

export function puzzleSolved(clean: boolean, random: Random = Math.random): Line {
    return clean
        ? { text: pick(['Du premier coup. Beau travail.', 'Exact, et sans aide.', 'Propre, du début à la fin.', 'Tu as tout vu. Rien à ajouter.'], random), mood: 'cheer', tone: 'good' }
        : { text: pick(['Résolu, avec un peu d’aide. Qu’est-ce qui te manquait ?', 'Trouvé. La prochaine fois, sans indice ?'], random), mood: 'happy', tone: 'good' };
}

/** After the result, a word on the streak when there is one to say; else null. */
export function puzzleStreakLine(streak: PuzzleStreak): Line | null {
    if (!streak.counted) return null;
    const n = streak.current;
    if (streak.milestone && streak.record) return { text: `<strong>${n}</strong> d’affilée : c’est ton record. Bonus de série.`, mood: 'wow', tone: 'good' };
    if (streak.milestone) return { text: `<strong>${n}</strong> problèmes d’affilée. Bonus de série.`, mood: 'cheer', tone: 'good' };
    if (streak.record) return { text: `<strong>${n}</strong> problèmes d’affilée. Ton record ? Oui, un nouveau.`, mood: 'wow', tone: 'good' };
    if (streak.broken >= 3) return { text: `Ta série s’arrête à ${streak.broken}. On en commence une autre ?`, mood: 'think' };
    return null;
}

export function puzzleHint(level: 1 | 2): Line {
    return level === 1
        ? { text: 'Quelle pièce doit bouger ? Celle de la case dorée. Et où ?', mood: 'think', tone: 'sun' }
        : { text: 'Voici la flèche. Sais-tu pourquoi ce coup ?', mood: 'think', tone: 'sun' };
}

export function puzzleSolution(): Line {
    return { text: 'Voici la solution. Pourquoi marche-t-elle ? Touche « Comprendre ».', mood: 'think' };
}

/** The puzzle done again from the start, once it was over: for learning, nothing counts any more. */
export function puzzleAgain(clean: boolean, random: Random = Math.random): Line {
    return clean
        ? { text: pick(['Sans aide, cette fois. L’idée est à toi.', 'Du premier coup. La prochaine fois, tu la reconnaîtras.'], random), mood: 'happy', tone: 'good' }
        : { text: 'C’est fait. Encore une fois, sans aide ?', mood: 'neutral' };
}

export function puzzleRetry(): Line {
    return { text: 'On reprend. Que vois-tu, cette fois ?', mood: 'neutral' };
}

// —— The player's own mistakes ——

/** @param friend the one who sent the position (« bats ma position »), when it is not the player's own */
export function mistakeStart(rawOpponent: string, played: string, random: Random = Math.random, friend = ''): Line {
    if (friend) return { text: `${escapeHtml(friend)} a joué ${played} ici, et l’a regretté. Que jouerais-tu ?`, mood: 'think' };
    const opponent = escapeHtml(rawOpponent);
    return {
        text: pick([
            `Contre ${opponent}, tu as joué ${played}. Qu’y avait-il de mieux ?`,
            `Te souviens-tu de cette position ? Tu avais joué ${played}. Et maintenant ?`,
            `Contre ${opponent}, ${played} n’était pas le bon coup. Lequel était-ce ?`,
        ], random),
        mood: 'think',
    };
}

export function mistakeChecking(): Line {
    return { text: 'Ce coup-là ? Laisse-moi vérifier…', mood: 'think' };
}

/** @param rest the days before the position comes back, when the find counted */
export function mistakeFound(exact: boolean, mastered: boolean, rest: number | null = null): Line {
    const base = exact ? 'Exact. C’est le coup qu’il fallait.' : 'Bien. Pas le coup du moteur, mais tout aussi bon.';
    const then = mastered
        ? ' Erreur corrigée : elle quitte ta liste.'
        : rest ? ` T’en souviendras-tu ? Je te la remontre dans ${rest === 7 ? 'une semaine' : `${rest} jours`}.` : '';
    return { text: `${base}${then}`, mood: 'cheer', tone: 'good' };
}

export function mistakeAnswer(best: string): Line {
    return { text: `La réponse : ${best}. Pourquoi ? Touche « Comprendre ».`, mood: 'neutral', tone: 'sun' };
}

// —— The rush ——

export function rushStart(minutes: number, random: Random = Math.random): Line {
    return { text: pick([`${minutes} minutes, trois vies. Que vois-tu d’abord ?`, 'Les échecs d’abord, puis les prises. C’est parti.', 'Vite, oui. Mais regarde avant de jouer.'], random), mood: 'cheer' };
}

export function rushSolved(score: number, streak: number, random: Random = Math.random): Line {
    if (streak > 0 && streak % 5 === 0) return { text: pick([`${streak} d’affilée. Continue.`, `${streak} sans faute. Belle série.`], random), mood: 'cheer', tone: 'good' };
    if (score === 1) return { text: 'Un. Le suivant ?', mood: 'happy', tone: 'good' };
    return { text: pick(['Oui.', 'Exact.', 'Bien vu.', 'Suivant.', 'C’est ça.', 'Propre.', 'Et celui-ci ?'], random), mood: 'happy', tone: 'good' };
}

export function rushWrong(strikes: number, max: number): Line {
    const left = max - strikes;
    return left > 0
        ? { text: left === 1 ? 'Raté. Plus qu’une vie : regarde deux fois.' : 'Raté. On continue.', mood: 'oops', tone: 'bad' }
        : { text: 'Trois erreurs : c’est fini.', mood: 'oops', tone: 'bad' };
}

export function rushEnd(score: number, record: boolean): Line {
    if (record) return { text: `Nouveau record : ${score} problèmes. Beau travail.`, mood: 'cheer', tone: 'good' };
    if (score >= 20) return { text: `${score} problèmes. Une très belle course.`, mood: 'wow', tone: 'good' };
    if (score >= 8) return { text: `${score} problèmes. Peux-tu faire mieux ? Je crois que oui.`, mood: 'happy' };
    return { text: 'Qu’est-ce qui t’a fait perdre du temps ? Une course, ça s’entraîne.', mood: 'neutral' };
}

// —— Games ——

export function gameOver(result: 'win' | 'loss' | 'draw', random: Random = Math.random): Line {
    if (result === 'win') return { text: pick(['Victoire. Beau travail.', 'Gagné. Quel coup a tout décidé ? On regarde ?', 'Gagné. Quel était ton meilleur coup ?'], random), mood: 'cheer', tone: 'good' };
    if (result === 'loss') return { text: pick(['Perdu. À quel moment ? On le cherche ensemble.', 'Une défaite. Que peux-tu en garder ? Regardons.', 'Perdu, cette fois. Quelle question a manqué ?'], random), mood: 'oops', tone: 'bad' };
    return { text: pick(['Nulle. Une partie bien disputée.', 'Partage des points. Y avait-il mieux ?'], random), mood: 'neutral' };
}

export function gameAborted(): Line {
    return { text: 'Partie annulée. On en relance une ?', mood: 'neutral' };
}

// —— Lessons, openings, endgames: the text of each step is the content's own ——

export const STEP: StepTitles = {
    goOn: 'Bien vu. Et ensuite ?',
    wrong: 'Pas tout à fait. Et sinon ?',
    solved: 'Exact',
    otherGood: 'Bon coup aussi',
    nearly: 'Presque',
    learned: 'Ligne apprise',
};

export function lessonOver(): Line {
    return { text: 'Tu as tout compris. Où le placeras-tu ? Dans ta prochaine partie, j’espère.', mood: 'cheer' };
}

export function openingLearned(): Line {
    return { text: 'Sans une erreur. Beau travail : elle rejoint ton répertoire.', mood: 'cheer', tone: 'good' };
}

export function openingHint(): Line {
    return { text: 'Suis la flèche. Pour valider la ligne, sauras-tu la rejouer sans aide ?', mood: 'think', tone: 'sun' };
}

// —— The review of a game ——

export function analysing(progress: number, random: Random = Math.random): Line {
    if (progress < 30) return { text: pick(['Voyons ta partie, coup par coup…', 'Où ta partie s’est-elle décidée ? Je regarde…'], random), mood: 'think' };
    if (progress < 70) return { text: pick(['Qu’est-ce qui a tout changé ? Je cherche…', 'Je note deux ou trois questions pour toi…', 'Que voulait-il, ici ? Voyons…'], random), mood: 'think' };
    return { text: pick(['Presque fini…', 'Encore quelques coups…'], random), mood: 'think' };
}

export function reviewSummary(accuracy: number | null, blunders: number, mistakes: number, result: 'win' | 'loss' | 'draw' | null, random: Random = Math.random): Line {
    if (accuracy === null) return { text: 'Voici le bilan de ta partie. On la parcourt ensemble ?', mood: 'neutral' };
    if (accuracy >= 90) return { text: pick([`${frenchPercent(accuracy)} de précision. Du très beau travail.`, `${frenchPercent(accuracy)} de précision. Que redire ? Presque rien.`], random), mood: 'cheer', tone: 'good' };
    if (accuracy >= 75) return { text: `Une partie solide : ${frenchPercent(accuracy)} de précision${blunders ? `, malgré ${blunders === 1 ? 'une gaffe' : `${blunders} gaffes`}.` : ', et aucune gaffe.'}`, mood: 'happy', tone: 'good' };
    const turns = mistakes + blunders;
    if (accuracy >= 55) return { text: `${frenchPercent(accuracy)} de précision. ${turns > 1 ? `La partie a basculé ${turns} fois. Où ?` : turns === 1 ? 'La partie a basculé une fois. Où ?' : 'Qu’est-ce qui peut être plus précis ?'}`, mood: 'think' };
    return { text: result === 'win' ? `Gagné, à ${frenchPercent(accuracy)} de précision. Qu’est-ce qui a fait la différence ?` : `Une partie difficile : ${frenchPercent(accuracy)} de précision. Par où commencer ? Par une seule question.`, mood: result === 'win' ? 'wow' : 'oops' };
}

/**
 * Véra's comment on one move of the review.
 * @param mine whether the move is the reviewed player's (she speaks to them), or the opponent's
 */
export function commentMove(cls: MoveClass, san: string, mine: boolean, random: Random = Math.random): Line {
    const move = `<strong>${san}</strong>`;
    const his = `Ton adversaire joue ${move}`;
    switch (cls) {
        case 'great':
            return { text: mine ? pick([`${move}. Y avait-il autre chose ? Non : le seul bon coup.`, `${move} : il fallait le voir, celui-là.`], random) : `${his}, le seul bon coup.`, mood: mine ? 'cheer' : 'wow', tone: mine ? 'good' : null };
        case 'book':
            return { text: mine ? pick([`${move} : un coup connu, celui des livres.`, `${move}, la théorie.`], random) : `${his} : toujours la théorie.`, mood: 'neutral', tone: null };
        case 'miss':
            return { text: mine ? pick([`${move}. Il venait de se tromper : l’avais-tu vu ?`, `${move} laisse passer l’occasion. Laquelle ?`], random) : `${his} et ne punit pas ton erreur.`, mood: mine ? 'oops' : 'happy', tone: mine ? 'sun' : 'good' };
        case 'best':
            return { text: mine ? pick([`${move} : le meilleur coup.`, `${move}. Que redire ? Rien.`, `${move}, le plus précis.`], random) : `${his}, le meilleur coup.`, mood: mine ? 'happy' : 'neutral', tone: mine ? 'good' : null };
        case 'excellent':
            return { text: mine ? pick([`${move} : presque aussi fort que le meilleur.`, `${move}. Très bon coup.`], random) : `${his}. Un excellent coup.`, mood: mine ? 'happy' : 'neutral', tone: mine ? 'good' : null };
        case 'good':
            return { text: `${move}. Un bon coup, solide.`, mood: 'neutral' };
        case 'forced':
            return { text: `${move}. ${mine ? 'Avais-tu' : 'Avait-il'} le choix ? Non : coup forcé.`, mood: 'neutral' };
        case 'inaccuracy':
            return { text: mine ? pick([`${move} : une imprécision.`, `${move}. Y avait-il plus précis ? Oui.`], random) : `${his}, une imprécision. Que peux-tu en tirer ?`, mood: 'think', tone: 'sun' };
        case 'mistake':
            return { text: mine ? pick([`${move} est une erreur.`, `${move}. Que permet ce coup ?`], random) : `${his}, une erreur. Que te laisse-t-il ?`, mood: mine ? 'oops' : 'wow', tone: mine ? 'bad' : 'sun' };
        case 'blunder':
            return { text: mine ? pick([`${move} est une gaffe.`, `${move}. Que vient de permettre ce coup ?`, `${move} : ce coup coûte cher.`], random) : `${his}, une gaffe. Que te laisse-t-il ?`, mood: mine ? 'oops' : 'wow', tone: mine ? 'bad' : 'sun' };
    }
}

/** @param stops whether there are moments to go through */
export function reviewStart(stops: boolean): Line {
    return { text: stops ? 'Où s’arrêter d’abord ? « Suivant » t’y mène.' : 'Avance avec « Suivant ». À chaque coup : que veut-il ?', mood: 'neutral' };
}

/** The way left before its end: the report again, with the moments still to see. */
export function journeyLeft(count: number): Line {
    return { text: `Il te reste ${momentsText(count)} à voir. Au bout : que retenir de cette partie ?`, mood: 'happy' };
}

/** Every moment has been seen. @param rules how many there are to take away @param before in another visit */
export function journeyOver(rules: number, before: boolean): Line {
    const [kept, them] = rules > 1 ? ['Deux règles', 'les'] : ['Une règle', 'la'];
    return { text: before ? `Tu l’as déjà revue. ${kept} à garder : te ${them} rappelais-tu ?` : `${kept} à garder. Demain, sans regarder, tu sauras me ${them} redire ?`, mood: before ? 'happy' : 'cheer', tone: 'good' };
}

/** Above it. */
export const journeyOverTitle = (before: boolean): string => (before ? 'À retenir' : 'Qu’as-tu retenu ?');

/** A stop there is no question about, before « Pourquoi ? ». @param chance there was better, and nothing was lost */
export function stopIntro(san: string, chance: boolean): Line {
    return { text: `Tu as joué <strong>${san}</strong>. ${chance ? 'Y avait-il mieux ? Regarde.' : 'Que permet ce coup ? Regarde.'}`, mood: 'think', tone: 'sun' };
}

/** The first of the two pieces asked for. */
export const ONE_OF_TWO: string = 'Une sur deux';

/** The move the player has just found: before the reason, and above it. */
export const FOUND: string = 'Exact.';
export const foundTitle = (san = ''): string => (san ? `Oui, ${san}` : 'Trouvé');

/** « À toi »: a better move to find than the one of the game; that one again; another that is not good enough. */
export function retryStart(san: string): Line {
    return { text: `Mieux que <strong>${san}</strong> ? Joue ton coup sur l’échiquier.`, mood: 'think', tone: 'sun' };
}

export function retrySame(san: string): Line {
    return { text: `<strong>${san}</strong>, c’est le coup de la partie. Que vois-tu d’autre ?`, mood: 'think', tone: 'sun' };
}

export function retryWrong(san: string): Line {
    return { text: `<strong>${san}</strong> ? Il y a mieux. Cherche encore.`, mood: 'oops', tone: 'sun' };
}

/** On the card of a fine move, in the report; and in place of the moments, when there was no mistake. */
export const FINE_MOVE: string = 'Bien vu';
export const CLEAN_GAME: string = 'Pas une gaffe, pas une erreur : une partie propre de bout en bout. Beau travail.';

/** Before the review: Véra offers to look at the game (seconds: about how long it takes). */
export function reviewOffer(seconds: string): Line {
    return { text: `Où ta partie s’est-elle décidée ? Laisse-moi ${seconds}, et on regarde ensemble.`, mood: 'happy' };
}

/** The review could not be finished (the engine stopped). */
export function reviewFailed(): Line {
    return { text: 'Le moteur s’est arrêté en route. On réessaie ?', mood: 'oops', tone: 'bad' };
}

/** The game replayed before any review: the engine is there, Véra waits for the review to comment. */
export function reviewUnanalysed(): Line {
    return { text: 'Tu peux rejouer la partie et allumer le moteur. Et mes questions ? Lance l’analyse depuis le bilan.', mood: 'neutral' };
}

/** A move of the player's own, off the game: a variation, which the engine judges. `said`: what the move does, drawn on the board. */
export function reviewVariation(san: string, said = ''): Line {
    return { text: `Et si tu jouais <strong>${san}</strong> ? ${said || 'Voyons :'} ${said ? 'Le' : 'le'} moteur juge, et « Partie » te ramène au jeu.`, mood: 'think' };
}
