import { PAIR, PIECE, SAN } from './facts.ts';

/**
 * Véra asks, then answers: « Qui défend ton fou c2 ? Personne. » Here a question and its answer go back into the statement
 * they make, « Ton fou c2 n’est pas défendu. », in the words that facts.ts, beats.ts and stops.ts read already: the two
 * coaches answer to the same judges, and what is checked on the board is written once.
 *
 * Only the wordings are turned round, never what they say: the piece, the move and the number are those she gives. What
 * Michel says goes through untouched, and what she says another way tomorrow comes out unread: it then has to be added here.
 */
type Turn = readonly [asked: string, stated: string | ((...found: string[]) => string)];

const P = `(${PIECE})`;
const S = `(${SAN})`;
const SQUARE = '([a-h][1-8])';
const TIMES: Readonly<Record<string, string>> = { 'un seul': 'une seule fois', deux: 'deux fois', trois: 'trois fois', quatre: 'quatre fois' };
const times = (count: string) => TIMES[count.toLowerCase()]!;
const small = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const big = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** « Tu reprends … ? »: « Si tu reprends …, ». */
const IF: Readonly<Record<string, string>> = { Tu: 'Si tu', tu: 'si tu', Il: 'S’il', il: 's’il' };
const supposed = (who: string, rest: string) => `${IF[who]} ${rest}, `;

/** What she says of a move, of an answer to it, of a threat. */
const TOLD: readonly Turn[] = [
    // What he wants, what you threaten; now, and before the move.
    [`Que veut-il \\? Prendre ${P}(, que rien ne défend)?(?= \\()`, (name, loose) => `Il menace de prendre ${name}${loose ? ', qui n’est pas défendu' : ''}`],
    [`Quelle est ta menace \\? Prendre ${P}(, que rien ne défend)?(?= \\()`, (name, loose) => `Tu menaces de prendre ${name}${loose ? ', qui n’est pas défendu' : ''}`],
    ['Que veut-il \\? Mater(?= \\()', 'Il menace mat'],
    ['Quelle est ta menace \\? Mater(?= \\()', 'Tu menaces mat'],
    ['Que veut-il \\? Faire une dame', 'Il menace de faire une dame'],
    ['Quelle est ta menace \\? Faire une dame', 'Tu menaces de faire une dame'],
    [`Que veut-il \\? (?=${SAN})`, 'Il menace '],
    [`Quelle est ta menace \\? (?=${SAN})`, 'Tu menaces '],
    ['Que voulait-il \\? Mater', 'Il menaçait mat'],
    ['Que menaçais-tu \\? Mater', 'Tu menaçais mat'],
    [`Que voulait-il \\? (?=${SAN})`, 'Il menaçait '],
    [`Que menaçais-tu \\? (?=${SAN})`, 'Tu menaçais '],

    // Who guards, who attacks.
    [`Qui défend(?:ait)? ${P} \\? Personne, et (?:il|elle) était déjà attaquée?`, (name) => `${big(name)} était déjà attaqué, et sans défense`],
    [`Qui défendait ${P} \\? Personne`, (name) => `${big(name)} n’était pas défendu`],
    [`Qui défend ${P} \\? Personne`, (name) => `${big(name)} n’est pas défendu`],
    [`Qui défend ${P} \\? ${P}, que ${S} (prend|attire|chasse)`, (name, guard, san, does) => `${san} ${does} ${small(guard)}, qui défend ${name}`],
    [`Qui défendait ${P} \\? ([^.?]+)\\.`, (name, guards) => `${big(name)} était défendu par ${small(guards)}.`],
    [`Combien de défenseurs pour ${P} \\? (Un seul|Deux|Trois), et déjà (deux|trois|quatre) attaquants`, (name, guards, attackers) => `${big(name)} était déjà attaqué ${times(attackers)} et défendu ${times(guards)}`],
    [`Regarde ${P}\\. Qui l’attaqu(e|ait) \\? ${P}\\.`, (name, tense, by) => `${by} attaqu${tense} ${name}.`],
    [`Que visait ${P} \\? ${P}, déjà`, (by, name) => `${name} était déjà attaqué par ${by}`],
    [`Que vise ${P} \\? ${P}, encore`, (by, name) => `${big(by)} attaque toujours ${small(name)}`],
    [`Que vise ${S} \\? (${PIECE} et ${PIECE}|${PAIR}), en même temps`, (san, names) => `${san} attaque ${small(names)} en même temps`],
    [`Que vise ${S} \\? ${P}`, (san, name) => `${san} attaque ${small(name)}`],
    [`Que cloue ${S} \\? ${P}, sur ${P}`, (san, name, behind) => `${san} cloue ${small(name)} sur ${behind}`],

    // A pawn on its way.
    [`Qui arrête ${P} \\? Personne :`, 'Plus rien n’arrête $1 :'],
    [`Où va ${P} \\? À dame : ${S} d’abord, puis ${S}\\.`, (name, first, san) => `${first} d’abord, puis ${san} : ${small(name)} devient une dame.`],

    // Where a piece goes, and what meets it there.
    [`((?:[Pp]oses?|[Pp]ousses?) ${PIECE} en [a-h][1-8])\\. Qui peut l[ea] prendre \\? ${P} \\(${S}\\)`, (put, by, san) => `${put}, où ${small(by)} le prend (${san})`],
    [`((?:[Pp]oses?|[Pp]ousses?) ${PIECE} en [a-h][1-8])\\. (?:Et ensuite|Qui peut l[ea] chasser) \\? ${S}, aussitôt`, (put, san) => `${put}, où ${san} l’attaque`],
    [`(de prendre en [a-h][1-8])\\. Que fallait-il faire \\? Reprendre\\.`, '$1 : il fallait reprendre.'],
    [`${P} (?:a|avait)-t-(?:il|elle) un abri \\? Plus aucun`, (king) => `${king} n’a plus d’abri`],
    [`${P} avait-(?:il|elle) un abri \\? Plus aucun`, (king) => `${king} n’avait plus d’abri`],
    [`Où (est|était) ${P} \\? Resté au centre`, (is, king) => `${big(king)} ${is} resté au centre`],
    [`Que fermait ${P} \\? La (diagonale|colonne|rangée)`, (name, line) => `${big(name)} fermait la ${line}`],
    [`Que fermait ${P} \\? Le passage`, (name) => `${big(name)} fermait le passage`],
    [`Que défendait ${P} \\? ${P}`, (guard, name) => `${big(guard)} défendait ${small(name)}`],
    [`Que gardait ${P} \\? La case ${SQUARE}`, (guard, square) => `${big(guard)} gardait la case ${square}`],
    [`${P} pouvait-(?:il|elle) partir \\? (?:Il|Elle) était clouée?`, (name) => `${name} était cloué`],
    [`${P} a bougé\\. Pourra-t-il roquer \\? Plus maintenant\\.`, (king) => `${king} a bougé : il ne pourra plus roquer.`],
    [`(?:Tu prends, il reprend|Il prend, tu reprends) \\(${S}\\)\\. ${P} est-(?:il|elle) sauvée? \\? Non : toujours attaquée?`, (san, name) => `Il reprend (${san}), et ${small(name)} est toujours attaqué`],

    // What was missed.
    [`Que (?:pouvais-tu|pouvait-il) prendre \\? ${P}\\.`, (name) => `${name} était à prendre.`],
    ['Qu’y avait-il à voir \\? Mat', 'Il y avait mat'],
    ['Qu’y avait-il à voir \\? (Une [^.]+)\\.', '$1 était possible.'],
    [`Que (pouvais-tu|pouvait-il) gagner \\? Un (temps|coup), en`, (who, what) => `${who === 'pouvais-tu' ? 'Tu pouvais' : 'Il pouvait'} gagner un ${what} en`],
    [`Que (pouvais-tu|pouvait-il) clouer \\? ${P}, sur ${P}`, (who, name, behind) => `${who === 'pouvais-tu' ? 'Tu pouvais' : 'Il pouvait'} clouer ${small(name)} sur ${behind}`],
    [`${P} peut-il encore jouer \\? Non, et il n’est pas en échec : c’est pat`, 'C’est pat'],

    // Supposed, then answered.
    [`Et (s’il reprend|s’il reprenait|si tu reprends|si tu reprenais) \\(${S}\\) \\? `, (if_, san) => `Et ${if_} (${san}), `],
    [`\\b([Tt]u|[Ii]l) (repren(?:ds?|ais|ait) \\(${SAN}\\)) \\? `, supposed],
    [`\\b([Tt]u|[Ii]l) (pren(?:ds?|ais|ait) (?:ce(?:tte)? [a-z]+|${PIECE}) \\(${SAN}\\)) \\? `, supposed],
    [`\\b([Tt]u|[Ii]l) (jou(?:es?|ais|ait) ${SAN}) \\? `, supposed],
    ['\\b([Tt]u|[Ii]l) (ne f(?:ais|ait|aisais|aisait) rien) \\? ', supposed],
    [`${P} (s’en (?:va|allait)|s’écart(?:e|ait)) \\? Il`, (name, goes) => `Quand ${small(name)} ${goes}, il`],
    [`${P} (s’en (?:va|allait)|s’écart(?:e|ait)) \\? `, (name, goes) => `Si ${small(name)} ${goes}, `],
    [`Sur ${S} \\? `, 'Sur $1, '],
    [`((?:Il menaçait|Tu menaçais) ${SAN}|${SAN} d’abord)\\. S(i tu|’il) repren`, '$1 : s$2 repren'],
    [`^${S}\\. S(i tu|’il) repren`, '$1, et s$2 repren'],
];

/** What she plays out on the board (beats.ts). */
const SHOWN: readonly Turn[] = [
    // What stands there first.
    [`((?:Il|Tu) (?:vien[st]|venai[st]) de prendre ${PIECE} en [a-h][1-8])\\. Qui peut reprendre \\?`, '$1.'],
    [`Regarde ${P}\\. Qui l[ea] protège \\? ${P}, personne d’autre\\.`, (name, guard) => `${big(guard)} protège ${name}.`],
    [`(pren(?:d|ait) ${PIECE})\\. ${P} n’a(?:vait)? plus aucun défenseur`, (takes, name) => `${takes}, le défenseur de ${small(name)}`],
    [`(Il|Tu) (reprends?)\\. Que vise ${P} \\? ${P}, encore`, (who, back, by, name) => `${who} ${back}, et ${by} attaque toujours ${small(name)}`],
    [`(${PIECE} doit fuir) quand même\\. L’échange a-t-il réglé le problème \\? Non`, (flees) => `${flees} quand même : ${/^t/i.test(flees) ? 'ton' : 'son'} échange n’a rien réglé`],
    ['(, et [^.]+)\\. Un coup, deux buts\\.', '$1.'],
    ['((?:une?|deux|trois) (?:pion|cavalier|fou|tour|dame|pièce)s?) de (plus|moins)', (lots, more) => `${lots} de ${more === 'plus' ? 'gagné' : 'perdu'}`],
    [`#\\. (Peux-tu|Peut-il|Pouvais-tu|Pouvait-il) prendre ${P} \\? Non : ${P} l[ea] protèg(e|eait)`, (can, name, guard, tense) => `# : ${/tu$/.test(can) ? 'ton' : 'son'} roi ${tense === 'e' ? 'est' : 'était'} en échec, et il ne ${tense === 'e' ? 'peut' : 'pouvait'} pas prendre ${name}, que ${guard} protèg${tense}`],
    [`#\\. Où (peut|pouvait) fuir ${P} \\? Nulle part : `, (can, king) => `# : ${king} ${can === 'peut' ? 'est' : 'était'} en échec, et `],
    [`Où (peut|pouvait) fuir ${P} \\? Nulle part : `, (can, king) => `${big(king)} ${can === 'peut' ? 'est' : 'était'} en échec, et `],
    ['Combien de coups pour répondre \\? Un seul\\.', 'Deux menaces à la fois, et un seul coup pour y répondre.'],
    ['(?:Peut-il|Peux-tu|Pouvait-il|Pouvais-tu) l’ignorer \\? Non', 'Il doit s’en occuper tout de suite'],
    [`Que (fait|faisait) ${P} \\? (?:Il|Elle) (?:fuit|fuyait)`, (does, name) => `${big(name)} ${does === 'fait' ? 'doit' : 'devait'} fuir`],
    ['Un sacrifice \\? Oui : ', 'C’est un sacrifice : '],
    ['(?:Peut|Pouvait)-(?:il|elle) s’en aller \\? Non', 'Et il ne peut pas s’en aller'],
    ['(?:Peut|Pouvait)-(il|elle) bouger \\? Non', '$1 ne peut plus bouger'],
    [`${S}\\. ${P} peut-(?:il|elle) passer \\? Non : ${P} lui barre`, (san, pawn, king) => `${san} : ${king} se met devant ${small(pawn)}, et lui barre`],
    [`${S}\\. Qui passe devant \\? ${P} : il ouvre la route à ${P}`, (san, king, pawn) => `${san} : ${small(king)} passe devant ${pawn}, et lui ouvre la route`],
    [`${P} peut-(?:il|elle) jouer \\? Non, (?:il|elle) est (clouée?)`, (name, nailed) => `${big(name)} est ${nailed}`],
    [`Où peut aller ${P} \\? Nulle part : toutes les cases autour de lui`, (king) => `Toutes les cases autour de ${small(king)}`],
    [`Où peut aller ${P} \\? Nulle part : `, (king) => `${big(king)} ne peut aller nulle part : `],
    ['Est-il en échec \\? Non : c’est pat', 'Il n’est pas en échec : c’est pat'],
    ['Reste-t-il de quoi faire mat \\? Non : partie nulle', 'Il ne reste plus assez de pièces pour faire mat : partie nulle'],
    ['Peu(?:t-il|x-tu) éviter le mat \\? Non : ', 'Le mat est inévitable : '],
    ['Tu l’as vu, et joué\\.', 'Bien vu, tu l’as joué !'],
    ['Mat du couloir\\.', 'Mat du couloir !'],
    [`Que répondre \\? ${S}\\.`, '$1 est la meilleure réponse.'],
    [`Plus simple \\? ([^?]+)\\. Presque aussi bon\\.`, (what) => `Plus simple, et presque aussi bon : ${what}.`],
    // What no longer works.
    [`([Ee]t maintenant|[Aa]près ${SAN}), ${S} \\? (?:Tu|Il)(?: n’y)? gagnes? plus rien`, '$2 ne gagne plus rien'],
    [`([Ee]t maintenant|[Aa]près ${SAN}), ${S} \\? (?:Tu|Il) n’y gagnes? plus rien`, '$2 ne gagne plus rien'],
    [`([Ee]t maintenant|[Aa]près ${SAN}), ${S} \\? Plus possible`, '$2 n’est plus possible'],
    [`([Ee]t maintenant|[Aa]près ${SAN}), ${S} \\? Ce n’est plus un échec`, '$2 ne donne plus échec'],
    [`([Ee]t maintenant|[Aa]près ${SAN}), ${S} \\? Ce n’est plus mat`, '$2 ne fait plus mat'],
    [`([Ee]t maintenant|[Aa]près ${SAN}), ${S} \\? ${P} peut fuir`, (_, san, king) => `Maintenant, après ${san}, ${small(king)} peut fuir`],
    [`[Ee]t maintenant, ${S} \\? `, 'Maintenant, sur $1, '],
    [`([Aa]près ${SAN}), ${S} \\? `, '$1 : sur $2, '],
    [`(${SAN} sauve ${PIECE}|prend ${PIECE})\\. Et ${S} \\? (?:L|l)?`, (does, san) => `${does} : sur ${san}, `],
    [`Et ${S} \\? Les comptes sont bons`, 'Maintenant, sur $1, les comptes sont bons'],
];

/** The titles of a stop (stops.ts). */
const TITLES: readonly Turn[] = [
    [`^Mieux que ${S} \\?$`, 'Trouve mieux que $1'],
    [`^Que pare ${S} \\? Rien$`, '$1 ne pare rien'],
    ['^Et ton roi \\? Mat en un$', 'Il mate en un coup'],
    [`^Et ${P}, alors \\?$`, (name) => `${big(name)} reste attaqué`],
    [`^Qui vise ${P} \\?$`, (name) => `${big(name)} est en prise`],
    [`^Où va ${P} \\?$`, (name) => `${big(name)} est enfermé`],
    ['^(?:Combien de cibles|Laquelle sauver) \\?$|^Il y en avait deux$', 'Deux cibles à la fois'],
    ['^(?:Et (?:la|sa) fourchette|Une case, deux cibles|Où est la fourchette) \\?$|^Fourchette : bien vu$', 'La fourchette'],
    ['^(?:Et la découverte|Qui était derrière|Que peux-tu découvrir|Qui attend derrière|Qui attaque vraiment) \\?$|^Découverte : bien vu$', 'Attaque à la découverte'],
    ['^Clouage : bien vu$', 'Le clouage'],
    ['^Avait-il bien compté \\?$', 'Il avait mal compté'],
    [`^Que (gagne|menace|découvre|cloue) ${S} \\?`, '$2 $1'],
    [`^Que vise ${S} \\?$`, '$1 attaque'],
    [`^Que force ${S} \\?$`, '$1 ouvre l’attaque'],
    [`^Qu’ouvre ${S} \\?$`, '$1 casse l’abri'],
    [`^Où fuir après ${S} \\?$`, '$1 enferme'],
    [`^${S} \\? L(a fourchette|’enfilade)$`, '$1, l$2'],
    [`^Et ${S} \\? Mat$`, '$1, et mat'],
    [`^Que permet (…?${SAN}) \\?$`, '$1 permet le mat'],
    [`^Que risque ${P} \\?$`, 'Un danger pour $1'],
    [`^Qui garde ${P} \\?$`, (king) => `${big(king)} est à découvert`],
    [`^Où se cache ${P} \\?$`, (king) => `${big(king)} sans abri`],
    [`^Qui arrête (son pion) \\?$`, '$1 va à dame'],
    // What is asked on the board.
    ['^Que joues-tu \\?$', 'À toi de trouver'],
    ['^Avec quoi reprendre \\?$', 'À toi de reprendre'],
    ['^Qu’as-tu laissé \\?$', 'Qui est en danger ?'],
    ['^Sûre, cette case \\?$|^Qui peut l[ea] chasser \\?$', 'Une case sûre ?'],
    ['^Et après ta prise \\?$', 'Qui peut reprendre ?'],
    ['^Qui est derrière \\?$', 'Et derrière ?'],
    ['^Que gardait-(il|elle) \\?$', 'Que défendait-$1 ?'],
    // What to play instead.
    [`^Et ${S} \\?$`, '$1 d’abord'],
    [`^${P} reste en ${SQUARE}$`, (name, square) => `Laisse ${small(name)} en ${square}`],
    [`^Où mettre ${P} \\?$`, 'Mets $1 à l’abri'],
    ['^Vise deux pièces$', 'Attaque deux pièces'],
    ['^La fourchette, la voici$', 'Joue la fourchette'],
    ['^D’abord, reprends$', 'Reprends'],
    ['^L’attaquant \\? Prends-le$', 'Prends l’attaquant'],
    ['^Quel échec d’abord \\?$', 'Un échec d’abord'],
    ['^Et sans les dames \\?$', 'Échange les dames'],
    [`^Et ${P} d’abord \\?$`, 'Protège $1'],
    [`^Où peut fuir ${P} \\?$`, 'Poursuis $1'],
];

/** The questions of a stop, what she says of each answer, the praise of a fine move (stops.ts). */
const ASKED: readonly Turn[] = [
    // The question.
    ['Qui n’est plus à l’abri \\? Touche la pièce en danger\\.', 'Quelle pièce a-t-il laissée en danger ? Touche-la.'],
    ['(?:Avant de répondre : qu|Qu)’attaque-t-il \\? Touche la pièce en danger\\.', 'Laquelle de tes pièces est en danger ? Touche-la.'],
    ['Il attaque deux pièces\\. Lesquelles \\?', 'Quelles pièces attaque-t-il ?'],
    ['Que réponds-tu \\? Joue', 'Joue'],
    ['Que réponds-tu \\?', 'Trouve la parade.'],
    ['À sa place, que jouerais-tu \\? Joue', 'Mets-toi à sa place : joue'],
    ['L’as-tu vue \\? (Il prend [^:]+) : à toi\\.', '$1 : que joues-tu ?'],
    ['Quel est le premier( coup)? \\?', (move = '') => `Trouve le premier${move}.`],
    ['Quel échec d’abord \\?', 'Trouve le premier échec.'],
    ['Quel échec fait mal \\?', 'Trouve l’échec qui fait mal.'],
    ['Où \\?$|Laquelle \\?$(?<=Il y a [^.]+\\. Laquelle \\?)', 'Trouve-la.'],
    ['(?<=\\. )Comment \\?$', 'Trouve comment.'],
    ['(?:Il|Elle) s’écarte : quelle pièce', 'Quelle pièce'],
    ['Quelle pièce n’a plus de défenseur \\?', 'Quelle pièce défendait-il ?'],
    ['Quel coup (attaque|gagne|menace|ouvre|empêche)([^?]*) \\?', 'Un de tes coups $1$2.'],
    // Where to look.
    [`Ta cible \\? ${P}`, (name) => `La cible est ${small(name)}`],
    [`Qui joue \\? ${P}\\.`, (name) => `C’est ${small(name)} qui joue.`],
    [`Que vise-t-il \\? ${P}`, (name) => `Ce qu’il vise : ${small(name)}`],
    [`((?:Un|Une) [^.?]+)\\. Que vise(?:nt)? (${PIECE}(?: et ${PIECE})?) \\?`, (how, names) => `Regarde ${names} : ${small(how)}.`],
    [`Regarde la case ${SQUARE}\\. (Qui|Laquelle des tiennes) la vise`, (square, who) => `Pars de la case ${square} : ${small(who)} la vise`],
    [`Et (${PIECE}) \\? ((?:Un|Une) [^.?]+)\\.`, (name, how) => `C’est ${name} : ${small(how)}.`],
    [`^Et (${PIECE}) \\?$`, 'C’est $1.'],
    ['^(Une? de (?:tes|ses) [a-z]+)\\. (?:Lequel|Laquelle) \\? ((?:Un|Une) [^.?]+)\\.', (kind, how) => `C’est ${small(kind)} : ${small(how)}.`],
    ['^(Une? de (?:tes|ses) [a-z]+)\\. (?:Lequel|Laquelle) \\?', (kind) => `C’est ${small(kind)}.`],
    [`${P}, déjà\\. Et l’autre \\?`, (name) => `L’une des deux est ${small(name)}.`],
    [`La ligne de ${P} traverse ${P}\\. Où va-t-elle \\?`, 'Prolonge la ligne de $1 à travers $2.'],
    [`Lequel de ses coups attaque ${P} sans rien risquer \\?`, 'Cherche un coup à lui qui attaque $1 sans rien risquer.'],
    ['Lequel est le plus avancé \\?', 'Cherche le plus avancé.'],
    ['Celui-ci\\. Touche-le\\.', 'C’est celui-ci.'],
    [`Regarde autour de ${P}\\. Qui peut`, 'Regarde les cases autour de $1 : qui peut'],
    [`Qui peut approcher ${P} \\?`, 'Regarde autour de $1.'],
    ['En finale, qui ne risque plus le mat \\? Il', 'En finale, il ne risque plus le mat : il'],
    ['Ton roi\\. Touche-le\\.', 'C’est ton roi.'],
    // The way to the better move.
    ['Laquelle de ses pièces peux-tu (clouer|attaquer|chasser) \\?', (does) => `Une de ses pièces peut être ${does.replace(/er$/, 'ée')}.`],
    ['Laquelle de (tes (?:petites )?|ses )pièces (n’est|n’a|est en prise|doit|a besoin|en cache|en vise|attend)([^?]*) \\?', 'Une de $1pièces $2$3.'],
    ['Lequel de tes pions (peut|a)([^?]*) \\?', 'Un de tes pions $1$2.'],
    ['Lequel de ses pions (n’est|n’a|est en prise)([^?]*) \\?', 'Un de ses pions $1$2.'],
    ['Qu’est-ce qui arrête ton pion \\?', 'Cherche ce qui arrête ton pion.'],
    ['Lesquelles de ses pièces', 'Deux de ses pièces'],
    ['Quelle case (attaque deux[^?]*) \\?', 'Une case $1.'],
    ['Quelle ligne peux-tu lui fermer \\?', 'Une de ses lignes peut être fermée.'],
    ['Combien attaquent, combien défendent \\?', 'Compte les attaquants et les défenseurs.'],
    ['Quels échecs as-tu \\? Regarde-les tous\\.', 'Regarde tous tes échecs.'],
    ['Quels échecs (?:as-tu|peux-tu donner) \\?', 'Regarde d’abord tes échecs.'],
    ['Quelles prises as-tu \\?', 'Regarde d’abord tes prises.'],
    ['Que peux-tu attaquer \\?', 'Le meilleur coup attaque quelque chose.'],
    ['Quel coup menace mat \\?', 'Un de tes coups menace mat.'],
    ['Après quel coup peut-il encore jouer \\?', 'Laisse-lui un coup à jouer.'],
    ['Avec quoi pourras-tu mater \\?', 'Garde de quoi faire mat.'],
    ['Et si tu attaquais à ton tour \\?', 'Un de tes coups attaque à son tour.'],
    ['Et si tu commençais par un échec \\?', 'Commence par un échec.'],
    ['Peux-tu prendre la pièce qui attaque \\?', 'La pièce qui attaque peut être prise.'],
    ['Y avait-il urgence \\? Non, un', 'Un'],
    ['Après quel coup son idée ne marche-t-elle plus \\?', 'Cherche le coup après lequel son idée ne marche plus.'],
    ['Et ton roi, est-il à l’abri \\?', 'Pense à ton roi.'],
    ['Où son roi peut-il encore aller \\?', 'Son roi n’a presque plus de cases.'],
    ['Que vaut son attaque sans les dames \\?', 'Avec les dames en moins, son attaque s’éteint.'],
    ['Reprendre, oui\\. Mais avec quelle autre pièce \\?', 'Reprends, mais pas avec cette pièce.'],
    ['Il vient de prendre\\. (?:Avec quoi reprendre|Avec quoi reprends-tu) \\?', 'Il vient de prendre : reprends.'],
    ['Quelle est la bonne reprise \\?', 'Trouve la bonne reprise.'],
    ['Quel coup d’abord, pour qu’(une pièce|un pion) tombe ensuite \\?', 'Un coup d’abord, et $1 tombe ensuite.'],
    ['Avant de reprendre : quelle autre prise attaque \\?', 'Avant de reprendre, cherche une prise qui attaque.'],
    ['Quels échecs a-t-il \\? Et quelles prises \\?', 'Regarde ses échecs, puis ses prises.'],
    // What there was to answer.
    ['^Exact : (.+)$', 'Oui, $1 !'],
    ['Qui l([ea]) défend \\? Personne\\.', 'Rien ne l$1 défend.'],
    ['(Il|Elle) (est défendue?) \\? Oui\\. À l’abri \\? Non : ', '$1 $2, mais '],
    ['(Deux|Trois|Quatre) attaquants, (un seul|deux|trois) défenseurs? : (il|elle) tombe\\.', (many, few, it) => `${big(it)} est attaqué ${times(many)} et défendu ${times(few)}.`],
    [`Qui l([ea]) défendait \\? ${P}\\.`, '$2 l$1 défendait.'],
    [`Qui fermait la voie \\? ${P}\\.`, '$1 fermait la voie.'],
    ['Que perds-tu \\? (.)', (first) => `Tu perds ${first.toLowerCase()}`],
    ['Combien de coups pour répondre \\? Un seul\\.', 'Deux menaces, et un seul coup pour y répondre.'],
    ['Que fait-il devant \\? ', ''],
    [`Il y a échec : tu dois répondre\\. Et ${P} \\? (?:Il|Elle) tombe\\.`, 'Tu dois répondre à l’échec, et $1 tombe.'],
    [`(${SAN} attaque ${PIECE})\\. Que faire \\? Repartir :`, '$1 : il doit repartir, et c’est'],
    [`${S}\\. Où peut fuir ton roi \\? Nulle part\\.`, '$1 : ton roi n’a plus une seule case.'],
    [`Qui arrête ${P} \\? Personne :`, 'Plus rien n’arrête $1 :'],
    ['Et sinon \\? Il a pris', 'Sinon, il a pris'],
    [`(tu prends en attaquant ${PIECE})\\. Et ${SQUARE} \\? Tu reprendras ensuite\\.`, '$1, et tu reprendras en $2 ensuite.'],
    ['Plus précis \\? ', 'Le plus précis : '],
    [`Plus simple \\? (?=${SAN}\\.$)`, 'Le plus simple : '],
    // Why it is not that one.
    ['Un échec, oui\\. Mais est-ce le bon \\?', 'Un échec, oui, mais pas celui-là.'],
    ['Une prise, oui\\. Mais est-ce la bonne \\?', 'Une prise, oui, mais pas celle-là.'],
    ['^Bonne cible, mauvaise pièce\\.$', 'La bonne cible, mais pas avec cette pièce.'],
    ['Rien ici\\. Laquelle de (tes|ses) pièces \\?', 'Touche une de $1 pièces.'],
    ['Laquelle des (tiennes|siennes) \\?', 'Cherche parmi les $1.'],
    [`${P} \\? En danger aussi, mais`, '$1 est en danger aussi, mais'],
    [`${P} \\? En échec, oui\\. Mais qui d’autre est visé \\?`, '$1 est en échec, oui, mais une autre pièce est visée. Cherche encore.'],
    [`${P} \\? Attaquée?, oui, mais`, '$1 est attaqué, mais'],
    [`Qui attaque ${P} \\? Personne\\.`, 'Rien n’attaque $1.'],
    [`Qui attaque ${P} \\? Aucune de tes pièces\\.`, 'Aucune de tes pièces n’attaque $1.'],
    [`${P} \\? Il ne l’attaque pas\\.`, (name) => `Il n’attaque pas ${small(name)}.`],
    [`${P} \\? Pas sur cette ligne\\.`, '$1 n’est pas sur cette ligne.'],
    [`${P} \\? Tu peux, mais il y a mieux\\.`, (name) => `Tu peux prendre ${small(name)} aussi, mais il y a mieux.`],
    ['Et plus loin, sur la même ligne \\?', 'Regarde plus loin sur la même ligne.'],
    [`Qui est juste derrière ${P} \\?`, 'Regarde juste derrière $1.'],
    [`${P} peut-(?:il|elle) bouger \\? Non : (cloué)`, '$1 ne peut pas bouger : $2'],
    [`${P} pourrait\\. Et ensuite \\? (Il|Elle) serait`, (name, it) => `${name} pourrait, mais ${it.toLowerCase()} serait`],
    ['C’est un pion\\. Lequel \\?', 'Cherche parmi ses pions.'],
    ['Le pion passe-t-il tout seul \\? Non\\.', 'Le pion ne passera pas tout seul.'],
    ['Mais quoi \\?|Et les autres \\?', 'Cherche encore.'],
    // The praise.
    [`Personne\\. (${PIECE}) était seule?, tu l’as (prise?)\\.`, '$1 n’avait aucun défenseur. Tu l’as $2 : bien vu !'],
    [`Personne ne défendait ${P} :`, (name) => `${big(name)} n’avait aucun défenseur :`],
    ['(Une?) ([a-z]+) vaut plus qu’(une? [a-z]+)\\. (?:Il|Elle) était (défendue?) \\? Peu importe, tu y gagnes\\.', (a, dear, cheap, guarded) => `Même ${guarded}, ${small(a)} ${dear} vaut plus qu’${cheap} : bien vu !`],
    ['(Défendue?), oui, mais', (guarded) => `Même ${small(guarded)},`],
    [`Non : (il a pris ${PIECE} avec ${PIECE}\\. Tu reprends), et il perd`, (took) => `${big(took)} : il perd`],
    [`${P}, et (?:lui seul|elle seule)\\. Tu l’as (prise?) : plus personne ne défend ${P}\\.`, (guard, taken, name) => `${guard} protégeait ${name}. Tu l’as ${taken} : ${name} n’a plus de défenseur.`],
    [`${P} vise ${P}\\. Derrière, il y a ${P}\\.`, '$1 attaque $2, et $3 est juste derrière.'],
    [`Lui\\. (${PIECE} attaque ${PIECE}, qui doit fuir)\\. Le coup suivant est pour toi\\.`, '$1 : un coup de gagné.'],
    ['^Lui\\. ', ''],
    ['Où peut aller son roi \\? Nulle part\\. La partie est finie\\.', 'Échec et mat : son roi n’a plus une seule case.'],
    [`Il doit d’abord répondre\\. Pendant ce temps, ${P} tombe\\.`, 'Un échec d’abord : il doit y répondre, et $1 tombe ensuite.'],
    ['Sa prise tenait-elle \\? Non :', 'Sa prise ne tenait pas :'],
    [`^(…?${SAN} ne laisse qu’un défenseur à [a-h][1-8]\\.) Et (…?${SAN}) \\? Tout tenait\\.`, 'Il reprend mal : $1 $2 tenait tout.'],
    ['À lui de répondre\\.', 'Il doit s’en occuper tout de suite.'],
    ['Tu l’as vu à temps\\.', 'Bien vu !'],
];

/** What turns a text round. The same sentences come back from one board to the next: they are turned once. */
function turner(turns: readonly Turn[]): (text: string) => string {
    const wordings = turns.map(([asked, stated]) => [new RegExp(asked, 'g'), stated] as const);
    const known = new Map<string, string>();
    return (text) => {
        const said = known.get(text) ?? wordings.reduce((words, [asked, stated]) => (typeof stated === 'string' ? words.replace(asked, stated)
            // The groups found, then the place and the whole text.
            : words.replace(asked, (_, ...found) => stated(...found.slice(0, found.findIndex((one) => typeof one === 'number')).map((one) => one ?? '')))), text);
        known.set(text, said);
        return said;
    };
}

/** A comment. */
export const told = turner(TOLD);
/** An answer played out on the board. */
export const shown = turner([...SHOWN, ...TOLD]);
/** The words of a stop: a title, a question, a hint, an answer, a praise. */
export const stated = turner([...TITLES, ...ASKED, ...SHOWN, ...TOLD]);
