import type { Find, Slip } from './Lessons.ts';
import type { Level } from './Pedagogy.ts';
import type { Each } from './Voice.ts';

/**
 * What a stop of the review teaches, as each coach puts it (Lessons.ts says which): the title a stop has before the player
 * has looked, which gives nothing away, and the rule to take to the next game, a sentence that says what to do rather than
 * what went wrong, two lines of its card at most.
 *
 * Michel gives the rule; Véra turns it into the question to ask oneself before the move. « Que veut-il ? » is hers: it comes
 * back in the title, in the question and in the rule, always the same.
 */

/** A text for each level; where a level has none, that of the level before it. */
export type Told = readonly [beginner: string, club?: string | undefined, strong?: string];
export const told = ([beginner, club, strong]: Told, level: Level): string => (level === 'debutant' ? beginner : (level === 'confirme' ? strong : undefined) ?? club ?? beginner);

/** « Un échec, une prise, une attaque » : the order in which every coach has one look. */
const LOOK: Each<Told> = {
    michel: ['Regarde tous tes échecs avant de jouer.', 'Échecs, prises, attaques : toujours dans cet ordre.'],
    vera: ['Avant chaque coup : quels échecs peux-tu donner ?', 'Échecs, prises, attaques : as-tu suivi cet ordre ?'],
};
const THREAT: Each<Told> = {
    michel: ['Avant de jouer, demande-toi ce qu’il menace.', 'Il menace ? Pare, prends l’attaquant, ou menace plus fort.', 'Une menace se pare avant tout le reste.'],
    vera: ['Une question avant chaque coup : que veut-il ?', 'Que veut-il ? Pare, prends l’attaquant, ou menace plus fort.', 'Que veut-il ? Réponds d’abord, le reste attendra.'],
};
const CHECKS: Each<Told> = {
    michel: ['Un roi sans abri ? Cherche les échecs d’abord.', 'Roi à découvert : calcule les échecs avant tout le reste.'],
    vera: ['Son roi a-t-il un abri ? Sinon, cherche les échecs d’abord.', 'Où se cache son roi ? Nulle part : calcule tes échecs.'],
};
const TEMPO: Each<Told> = {
    michel: ['Un coup qui attaque te fait gagner du temps.', undefined, 'Avant de développer, cherche le coup qui gagne un temps.'],
    vera: ['Ton coup attaque quelque chose ? Alors c’est à lui de répondre.', undefined, 'Avant de développer : un coup gagne-t-il un temps ?'],
};

/** Of a mistake. */
export const SLIPS: Each<Readonly<Record<Slip, { teaser: Told; rule: Told }>>> = {
    michel: {
        mate: {
            teaser: ['Un danger pour ton roi'],
            rule: ['Avant de jouer, regarde tous les échecs qu’il peut donner.', 'Ton roi a-t-il une case de fuite ? Vérifie-le à chaque coup.', 'Quand ton roi manque de cases, calcule ses échecs d’abord.'],
        },
        wasted: {
            teaser: ['Une victoire envolée'],
            rule: ['Quand il n’a presque plus rien, laisse une case à son roi.', 'En gagnant, vérifie toujours qu’il lui reste un coup.'],
        },
        enPrise: {
            teaser: ['Une case dangereuse'],
            rule: ['Avant de poser une pièce, regarde qui peut la prendre.', 'Ton coup choisi, cherche sa meilleure prise avant de jouer.', 'Vérifie la case d’arrivée avant de calculer plus loin.'],
        },
        exchange: {
            teaser: ['Un échange à compter'],
            rule: ['Avant de prendre, compte qui peut reprendre.', 'Compte l’échange jusqu’au bout : qui reprend en dernier ?', 'Calcule chaque prise jusqu’à la position calme.'],
        },
        threat: { teaser: ['Une menace oubliée'], rule: THREAT.michel },
        guard: {
            teaser: ['Un défenseur parti'],
            rule: ['Avant de bouger une pièce, regarde ce qu’elle protège.', 'Une pièce qui défend n’est pas libre de partir.', 'Avant de bouger un défenseur, trouve-lui un remplaçant.'],
        },
        loneGuard: {
            teaser: ['Un seul défenseur'],
            rule: ['Une pièce qui n’a qu’un défenseur tombe avec lui.', 'Un seul défenseur ? Ajoutes-en un, ou déplace ta pièce.'],
        },
        pinned: {
            teaser: ['Une pièce clouée'],
            rule: ['Une pièce clouée ne protège plus rien.', 'Une pièce clouée ne défend plus : lève d’abord le clouage.'],
        },
        fork: {
            teaser: ['Un double danger', 'Une fourchette à voir'],
            rule: ['Un seul coup peut attaquer deux de tes pièces : guette-le.', 'Cherche ses fourchettes avant les tiennes.', 'Deux pièces sans défenseur finissent souvent en fourchette.'],
        },
        discovery: {
            teaser: ['Un danger caché', 'Une découverte à voir'],
            rule: ['Regarde aussi ce qui se cache derrière ses pièces.', 'Une pièce alignée sur les tiennes attend que la voie s’ouvre.'],
        },
        skewer: {
            teaser: ['Un danger en ligne', 'Une enfilade à voir'],
            rule: ['Deux de tes pièces sur une même ligne : c’est une cible.'],
        },
        attack: {
            teaser: ['Un danger de plus'],
            rule: ['Avant de jouer, cherche ce qu’il pourra attaquer.'],
        },
        trapped: {
            teaser: ['Une pièce sans issue'],
            rule: ['Garde toujours une case de repli à tes pièces.', 'Avant d’avancer une pièce, prévois son chemin de retour.'],
        },
        king: {
            teaser: ['Ton roi au grand air'],
            rule: ['Un roi sans pions devant lui, c’est la première cible.', 'Ton roi est exposé ? Échange les dames, ou ferme les lignes.'],
        },
        time: {
            teaser: ['Un coup de perdu'],
            rule: ['Une pièce chassée, c’est un coup perdu.', 'Pose tes pièces là où rien ne peut les chasser.', 'Développe-toi sans offrir de cible à ses pièces.'],
        },
        endgame: { teaser: ['Une finale à mener'], rule: ['En finale, le roi passe devant son pion.'] },
        passer: {
            teaser: ['Un pion à surveiller'],
            rule: ['Un de ses pions file au bout ? Mets une pièce devant.', 'Un pion passé se bloque tôt : mets une pièce devant lui.'],
        },
        subtle: { teaser: ['Un coup à revoir'], rule: ['À chaque coup, regarde les échecs, les prises, puis les attaques.'] },
    },
    vera: {
        mate: {
            teaser: ['Que risque ton roi ?'],
            rule: ['Avant chaque coup : quels échecs peut-il donner ?', 'Où fuirait ton roi ? Demande-le-toi à chaque coup.', 'Ton roi manque de cases ? Calcule ses échecs avant tout.'],
        },
        wasted: {
            teaser: ['Et la victoire ?'],
            rule: ['Il n’a presque plus rien ? Vérifie qu’il peut encore jouer.', 'Tu gagnes ? Alors vérifie qu’il lui reste un coup.'],
        },
        enPrise: {
            teaser: ['Une case sûre ?'],
            rule: ['Avant de poser une pièce : qui peut la prendre ?', 'Ton coup est choisi ? Cherche d’abord sa meilleure prise.', 'La case d’arrivée est-elle sûre ? Ensuite seulement, calcule.'],
        },
        exchange: {
            teaser: ['As-tu tout compté ?'],
            rule: ['Avant de prendre : qui peut reprendre ?', 'Qui reprend en dernier ? Compte jusqu’au bout.', 'Où s’arrêtent les prises ? Calcule jusqu’à la position calme.'],
        },
        threat: { teaser: ['Une question oubliée'], rule: THREAT.vera },
        guard: {
            teaser: ['Qui gardait quoi ?'],
            rule: ['Avant de bouger une pièce : que protège-t-elle ?', 'Ta pièce défend quelque chose ? Alors elle reste.', 'Tu bouges un défenseur ? Qui prend sa place ?'],
        },
        loneGuard: {
            teaser: ['Qui défend quoi ?'],
            rule: ['Un seul défenseur ? S’il tombe, ta pièce tombe aussi.', 'Un seul défenseur ? Trouve-lui un renfort, ou pars.'],
        },
        pinned: {
            teaser: ['Peut-elle bouger ?'],
            rule: ['Ta pièce est clouée ? Alors elle ne protège plus rien.', 'Une pièce clouée défend-elle ? Non : lève d’abord le clouage.'],
        },
        fork: {
            teaser: ['Combien de cibles ?', 'Où est la fourchette ?'],
            rule: ['Un seul coup peut-il attaquer deux de tes pièces ?', 'Ses fourchettes, les as-tu cherchées avant les tiennes ?', 'Deux pièces sans défenseur ? Attends-toi à la fourchette.'],
        },
        discovery: {
            teaser: ['Qui se cache derrière ?', 'Que découvre-t-il ?'],
            rule: ['Sa pièce s’en va : qui attaque derrière elle ?', 'Et si la voie s’ouvrait ? Regarde qui attend derrière.'],
        },
        skewer: {
            teaser: ['Et derrière ?', 'Où est l’enfilade ?'],
            rule: ['Deux de tes pièces sur la même ligne ? Sépare-les.'],
        },
        attack: {
            teaser: ['Que peut-il viser ?'],
            rule: ['Avant chaque coup : que pourra-t-il attaquer ?'],
        },
        trapped: {
            teaser: ['Par où sortir ?'],
            rule: ['Ta pièce a-t-elle une case de repli ? Gardes-en toujours une.', 'Avant d’avancer une pièce : par où reviendra-t-elle ?'],
        },
        king: {
            teaser: ['Qui garde ton roi ?'],
            rule: ['Qui protège ton roi ? Sans pions devant lui, c’est la cible.', 'Par où entre-t-il ? Ferme la ligne, ou échange les dames.'],
        },
        time: {
            teaser: ['Et le coup suivant ?'],
            rule: ['Avant de poser une pièce : qui pourra la chasser ?', 'Ta pièce sera-t-elle bien là ? Cherche qui peut la chasser.', 'Où te développer sans lui offrir de cible ?'],
        },
        endgame: { teaser: ['Qui passe devant ?'], rule: ['En finale, qui passe devant ? Le roi, puis son pion.'] },
        passer: {
            teaser: ['Jusqu’où va ce pion ?'],
            rule: ['Un de ses pions peut-il aller au bout ? Mets-toi devant.', 'Qui arrête son pion passé ? Bloque-le avant qu’il ne file.'],
        },
        subtle: { teaser: ['Y avait-il mieux ?'], rule: ['Échecs, prises, attaques : as-tu regardé les trois ?'] },
    },
};

/**
 * Of a fine move, or of a chance. `done`: the title of a fine move; `missed`: what there was to find. « * » is the piece it is
 * about: « un fou », or its pronoun, for Michel; « ce fou » for Véra. « ° » is « il », or « elle ».
 */
export const FINDS: Each<Readonly<Record<Find, { done: Told; missed: Told; rule: Told }>>> = {
    michel: {
        loose: {
            done: ['Rien ne * défendait'],
            missed: ['* à prendre'],
            rule: ['À chaque coup, cherche ce qui n’est pas défendu.', 'Une pièce sans défenseur est une cible : repère-les toutes.'],
        },
        counted: {
            done: ['Un échange gagnant'],
            missed: ['* à prendre'],
            rule: ['Avant de prendre, compte les attaquants et les défenseurs.', 'Plus d’attaquants que de défenseurs : la prise gagne.'],
        },
        cheaper: {
            done: ['Le petit prend le gros'],
            missed: ['* à prendre'],
            rule: ['Un petit prend un gros : même défendu, c’est gagné.'],
        },
        retake: {
            done: ['Il avait mal compté'],
            missed: ['* à reprendre'],
            rule: ['Après une prise, regarde d’abord qui peut reprendre.'],
        },
        defender: {
            done: ['Le défenseur d’abord'],
            missed: ['Un défenseur à prendre'],
            rule: ['Une pièce qui n’a qu’un défenseur tombe avec lui.', 'Repère l’unique défenseur, puis élimine-le.'],
        },
        fork: {
            done: ['Deux cibles d’un coup', 'La fourchette'],
            missed: ['Deux cibles d’un coup', 'Une fourchette à jouer'],
            rule: ['Cherche le coup qui attaque deux pièces à la fois.', undefined, 'Deux cibles sans défenseur : cherche la case qui les relie.'],
        },
        discovery: {
            done: ['L’attaque cachée', 'Attaque à la découverte'],
            missed: ['Une attaque cachée', 'Une découverte à jouer'],
            rule: ['Ta pièce de devant s’en va, celle de derrière attaque.'],
        },
        skewer: {
            done: ['Deux pièces en ligne', 'L’enfilade'],
            missed: ['Deux pièces en ligne', 'Une enfilade à jouer'],
            rule: ['Deux pièces sur la même ligne ? Attaque celle de devant.'],
        },
        pin: {
            done: ['Il ne peut plus bouger', 'Le clouage'],
            missed: ['* à clouer', 'Un clouage à jouer'],
            rule: ['Une pièce clouée ne peut plus fuir : attaque-la encore.'],
        },
        trap: {
            done: ['Plus aucune case', 'Pièce piégée'],
            missed: ['* à enfermer'],
            rule: ['Une pièce sans case de repli est déjà à toi.', 'Compte ses cases de fuite avant d’attaquer une pièce.'],
        },
        attack: {
            done: ['Un coup de gagné', 'Un temps de gagné'],
            missed: ['* à attaquer'],
            rule: TEMPO.michel,
        },
        chase: {
            done: ['Un coup de gagné', 'Un temps de gagné'],
            missed: ['Un coup à gagner', 'Un temps à gagner'],
            rule: TEMPO.michel,
        },
        checks: { done: ['Son roi sans abri'], missed: ['Son roi sans abri'], rule: CHECKS.michel },
        shelter: {
            done: ['Son abri est ouvert'],
            missed: ['Un abri à ouvrir'],
            rule: [CHECKS.michel[0], 'Casse les pions devant son roi, puis fais entrer tes pièces.'],
        },
        promotion: { done: ['Droit vers la dame'], missed: ['Un pion à pousser'], rule: ['Un pion que plus rien n’arrête vaut une dame.'] },
        mate: { done: ['Échec et mat'], missed: ['Un mat à jouer'], rule: LOOK.michel },
        checkFirst: { done: ['Un échec d’abord'], missed: ['Un échec d’abord'], rule: LOOK.michel },
        nextMove: {
            done: ['Un coup d’avance'],
            missed: ['Un coup en deux temps'],
            rule: ['Avant de jouer, cherche ce que tu pourras prendre ensuite.', 'Prépare la prise : un coup d’abord, le gain ensuite.'],
        },
        parry: { done: ['Bien défendu'], missed: ['Une menace à parer'], rule: THREAT.michel },
        castles: { done: ['Le roi à l’abri'], missed: ['Le roi à l’abri'], rule: ['Roque tôt : ton roi à l’abri, ta tour en jeu.'] },
    },
    vera: {
        loose: {
            done: ['Qui défend * ?'],
            missed: ['Qui défend * ?'],
            rule: ['Qu’est-ce qui n’est pas défendu ? Cherche à chaque coup.', 'Où sont ses pièces sans défenseur ? Repère-les toutes.'],
        },
        counted: {
            done: ['Tu avais compté ?'],
            missed: ['As-tu bien compté ?'],
            rule: ['Combien attaquent, combien défendent ? Compte, puis prends.', 'Plus d’attaquants que de défenseurs ? Alors prends.'],
        },
        cheaper: {
            done: ['Qui vaut le plus ?'],
            missed: ['Qui vaut le plus ?'],
            rule: ['Même défendu, vaut-il plus que ta pièce ? Alors prends.'],
        },
        retake: {
            done: ['Avait-il bien compté ?'],
            missed: ['Qui peut reprendre ?'],
            rule: ['Il vient de prendre ? D’abord : qui peut reprendre ?'],
        },
        defender: {
            done: ['Qui défend * ?'],
            missed: ['Qui défend * ?'],
            rule: ['Un seul défenseur ? Prends-le, et la pièce tombe.', 'Un seul défenseur ? Commence par lui.'],
        },
        fork: {
            done: ['Combien de cibles ?', 'Fourchette : bien vu'],
            missed: ['Une case, deux cibles ?', 'Où est la fourchette ?'],
            rule: ['Quel coup attaquerait deux pièces à la fois ? Cherche-le.', undefined, 'Deux cibles sans défenseur ? Cherche la case qui les relie.'],
        },
        discovery: {
            done: ['Qui attaque vraiment ?', 'Découverte : bien vu'],
            missed: ['Qui attend derrière ?', 'Que peux-tu découvrir ?'],
            rule: ['Ta pièce de devant s’en va : qui attaque derrière elle ?'],
        },
        skewer: {
            done: ['Et derrière ?', 'Enfilade : bien vu'],
            missed: ['Et derrière ?', 'Où est l’enfilade ?'],
            rule: ['Que cache la pièce de devant ? Attaque-la, et tu le sauras.'],
        },
        pin: {
            done: ['Peut-° bouger ?', 'Clouage : bien vu'],
            missed: ['Que peux-tu clouer ?', 'Où est le clouage ?'],
            rule: ['Une pièce clouée peut-elle fuir ? Non : attaque-la encore.'],
        },
        trap: {
            done: ['Où peut-° aller ?', 'Pièce piégée : bien vu'],
            missed: ['Où peut aller * ?'],
            rule: ['A-t-elle une case de repli ? Aucune : la pièce est à toi.', 'Combien de cases de fuite ? Compte avant d’attaquer.'],
        },
        attack: {
            done: ['Qui doit répondre ?'],
            missed: ['Que peux-tu attaquer ?'],
            rule: TEMPO.vera,
        },
        chase: {
            done: ['Qui doit répondre ?'],
            missed: ['Que peux-tu chasser ?'],
            rule: TEMPO.vera,
        },
        checks: { done: ['Où se cache son roi ?'], missed: ['Où se cache son roi ?'], rule: CHECKS.vera },
        shelter: {
            done: ['Qui garde son roi ?'],
            missed: ['Qui garde son roi ?'],
            rule: [CHECKS.vera[0], 'Par où entrer ? Casse ses pions, puis amène tes pièces.'],
        },
        promotion: { done: ['Qui peut l’arrêter ?'], missed: ['Quel pion peut passer ?'], rule: ['Qui peut arrêter ton pion ? Personne ? Alors pousse-le.'] },
        mate: { done: ['Échec et mat'], missed: ['Où est le mat ?'], rule: LOOK.vera },
        checkFirst: { done: ['Que force un échec ?'], missed: ['Quel échec d’abord ?'], rule: LOOK.vera },
        nextMove: {
            done: ['Et le coup d’après ?'],
            missed: ['Et le coup d’après ?'],
            rule: ['Que pourras-tu prendre ensuite ? Cherche avant de jouer.', 'Rien à prendre ? Prépare-le : un coup d’abord, le gain ensuite.'],
        },
        parry: { done: ['Que voulait-il ?'], missed: ['Que veut-il ?'], rule: THREAT.vera },
        castles: { done: ['Où est ton roi ?'], missed: ['Où est ton roi ?'], rule: ['Ton roi est-il à l’abri ? Roque tôt, et ta tour entre en jeu.'] },
    },
};
