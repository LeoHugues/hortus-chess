# Chantiers de décembre 2026

Les retours de Léo et des premiers testeurs (15 décembre 2026), rangés en quatre chantiers. Un agent prend un
chantier entier, dans sa branche, avec ce document comme cahier des charges.

Les causes marquées **vérifié** ont été lues dans le code ou reproduites. Les pistes de design sont des
propositions de départ : l'agent peut faire mieux, à condition de répondre au besoin noté.

## Ordre et dépendances

| | Chantier | Dépend de | Pourquoi cet ordre |
|---|---|---|---|
| 1 | **Le socle** : CI, notifications, petits bugs, composants partagés | rien | court ; soulage les joueurs tout de suite et pose les composants dont les autres ont besoin |
| 2 | **La partie** : l'écran de jeu en ligne | 1 | le plus gros ; en parallèle de 3 et 4 |
| 3 | **Lancer une partie** : page Jouer, cadences, amis | 1 | en parallèle de 2 et 4 |
| 4 | **Le joueur** : profil, Mes parties, Entraînement | 1 | en parallèle de 2 et 3 |

## Règles communes

- Lire d'abord `CLAUDE.md`, `docs/direction-artistique.md` et `docs/refonte-ui.md` (plans, contrastes, espaces,
  mouvement, stabilité de l'échiquier). Ces règles restent valables.
- Téléphone d'abord (375 × 812), une seule action terre cuite par écran, cibles tactiles de 44 px.
- Ne modifier les fichiers d'un autre chantier qu'en cas de nécessité, et le dire dans la PR.
- Montrer des captures avant / après dans la PR. Le compte de démonstration local n'a pas de vrai accès
  Lichess : pour l'écran de partie, prévoir un faux flux, ou une partie contre le Stockfish de Lichess avec un
  compte réel.
- S'arrêter à la PR verte. La mise en production est groupée, et c'est Léo qui la déclenche.

---

## Chantier 1 · Le socle

### 1.1 Mises en production groupées (fait)

Livré avec ce document : fusionner dans `main` ne met plus rien en ligne, la mise en production se lance à la
main (`docs/deploiement.md`, « Le circuit »). L'APK suit la même règle.

### 1.2 Notifications (fait)

**Plus de notification pour les parties à pendule.** Vérifié : `TurnWatcher::SPEEDS` contient `rapid` et
`classical`. Ne garder que `correspondence`. Les défis reçus et acceptés continuent d'être notifiés.

**Une notification vue ou devenue inutile disparaît.** Vérifié : seule l'ouverture de la page Notifications
marque comme lu (`markAllRead`). Il faut marquer comme lues celles d'une partie :

- à l'ouverture de la partie (`SentNotification.path` contient déjà son adresse) ;
- quand un coup arrive alors que la partie est à l'écran, et quand le joueur joue ;
- quand le guetteur constate que ce n'est plus à lui de jouer (il a pu jouer sur lichess.org).

La cloche et la pastille de l'accueil doivent être à jour au retour sur la page. Retirer aussi la notification
du téléphone : `registration.getNotifications({tag})` puis `close()` sur le web ; sur Android, une commande
d'annulation par étiquette (`game-<id>`) à ajouter à `Push.kt`, donc un nouvel APK.

### 1.3 Bugs (fait)

- **L'échiquier saute vers la gauche quand on pose une pièce au bord droit.** Reproduit et mesuré. La pièce
  agrandie tenue en main (`DragFeel`) dépasse à droite et élargit `.screen` (375 → 395 px) ; au même moment,
  `renderMoveList` appelle `scrollIntoView({inline: 'center'})`, qui fait défiler tous les parents, donc
  l'écran entier. Tout revient quand la pièce s'efface, 160 ms plus tard.
  Correction : faire défiler seulement la bande des coups (`container.scrollTo`), et `overflow: clip` sur
  `.screen`. Vérifier aussi l'échiquier d'analyse et les ouvertures, qui utilisent la même liste.
- **La page Problèmes plante (erreur 500) quand Lichess refuse le compte** (accès révoqué ou expiré). Reproduit
  en local avec un jeton invalide. `LichessPuzzles::overview` lance deux requêtes ; la première échoue
  proprement, la seconde, jamais lue, lève son erreur à sa destruction. Le joueur doit voir le message
  « relie ton compte à nouveau ». Regarder les autres méthodes qui lancent plusieurs requêtes.
- **Pièces noires prises : halo lumineux désagréable.** Vérifié : `drop-shadow` clair dans `board.css`
  (`.captured .piece-img.black`). Le remplacer par un fin contour blanc net.
- **Coordonnées de l'échiquier** : lettres en minuscules, plus petites, plus effacées, dans le coin le plus
  discret de la case, sans perdre leur lisibilité sur les différents damiers.

### 1.4 Finitions dans toute l'appli (fait)

- **Barre de défilement** : la masquer partout, en CSS. Si Android dessine encore la sienne, la couper dans
  `WebFragment.kt`.
- **Tirer pour rafraîchir** : remplacer la flèche d'origine par une animation maison (une pièce qui se balance,
  la casquette de Michel…). Le plus simple est de la dessiner côté web, pour Android et iPhone à la fois, et de
  couper celle d'Android par `pull_to_refresh_enabled` : `NativeConfiguration` est lue depuis le serveur, sans
  nouvel APK. Jamais sur un écran de jeu.

### 1.5 Composants partagés (fait)

Mode d'emploi : `docs/direction-artistique.md`, « Composants partagés ». Restent aux chantiers suivants :
la page « Trouver un adversaire » garde ses tuiles de cadence (chantier 3), et le bilan victoires / nulles /
défaites du profil compte encore toutes les parties ensemble (chantier 4).

**Le joueur : nom, avatar, lien** (`_ui/player.html.twig` et son équivalent côté page de partie).

- Règle des pseudos : un joueur d'Hortus porte partout son **pseudo Hortus** et son avatar ; un inconnu garde
  son pseudo Lichess. `UserRepository::findOneByLichessUsername` fait déjà la correspondance ; la regrouper pour
  éviter une requête par ligne de liste.
- Nom et avatar mènent au profil. Pour un joueur extérieur : sa fiche (2.5), ou sa page Lichess en attendant.
- À poser partout où un joueur est cité : accueil, parties en cours, défis, Mes parties, notifications,
  demandes d'amis, résultat de partie, textes des notifications. Dans une liste de parties, l'avatar et le nom
  mènent au profil, le reste de la ligne à la partie.
- Bug lié, vérifié : « Toi contre X » sur le profil compare le pseudo Hortus à l'adversaire enregistré, qui est
  un pseudo Lichess. Le bilan est donc vide dès que les deux diffèrent.

**Le sélecteur Lichess / Chess.com** : un bouton à deux logos, soigné, le même partout (profil, Mes parties),
Lichess par défaut, choix retenu. Si un seul compte est relié, pas de sélecteur. Vérifier les conditions
d'usage des deux logos ; à défaut, un monogramme dessiné par nous.

**Le sélecteur de cadence** (`_ui/time_picker.html.twig`) : une rangée de familles avec leur icône (Bullet,
Blitz, Rapide, Classique, Différé), puis seulement les durées de la famille choisie. Deux touchers au plus,
dernier choix retenu. Version filtre (familles seules) pour Mes parties et les statistiques.

---

## Chantier 2 · La partie

**Possède** : `templates/online/game.html.twig`, `online_game_controller.ts`, `LichessBoard.ts`, `game.css`,
`board.css`, `BoardView.ts`, `DragFeel.ts`, `MoveList.ts`, `templates/play/bot.html.twig`,
`bot_game_controller.ts`, `src/Play/PlannedMoves.php`.

### Le besoin

En partie, on regarde l'échiquier, les pendules et à qui c'est de jouer. Tout le reste est secondaire et ne doit
apparaître que lorsqu'on en a besoin. Avant de dessiner, faire l'inventaire des éléments et de leurs états : à
moi / à lui, coup revu, offre reçue, adversaire parti, étude, coups prévus, fin de partie.

| Élément | Importance | Place proposée |
|---|---|---|
| Échiquier, pendules, à qui de jouer | toujours | le centre, rien ne bouge |
| Adversaire et moi | toujours | les deux bandeaux |
| Revenir d'un coup, avancer | souvent | barre du bas, sous le pouce |
| Étudier (et prévoir, en différé) | souvent | barre du bas, mis en valeur |
| Offre de nulle, de reprise, victoire à réclamer | rare, urgent | bandeau par-dessus l'échiquier |
| Liste des coups | rare | ligne fine au-dessus de l'échiquier |
| Discussion | rare | en-tête, avec sa pastille |
| Abandonner, nulle, reprendre, annuler, signaler, voir sur Lichess | rare | feuille « Options » (⋯) |

### 2.1 L'écran (fait)

- **Barre du bas unique** : `‹` `›`, **Étudier** large et mis en valeur, `⋯`. Elle remplace la rangée de 5 ou 6
  boutons et la bande de coups actuelle. Pendant qu'on revoit un coup, « Étudier » laisse la place à « Revenir
  à la partie ».
- **Feuille Options** : les actions ci-dessus avec leur libellé. L'abandon se confirme dans la feuille, plus par
  la boîte grise du navigateur (`window.confirm`).
- **Liste des coups** : au-dessus de l'échiquier, fine et légère, hauteur réservée.
- **Retourner l'échiquier** : quitte cet écran, rejoint l'étude.
- **En-tête** : l'icône de la cadence dans une vraie vignette, le titre qui dit l'essentiel (« Rapide 10 + 0 »,
  « Différé · 3 jours par coup »), dessous « Classée » ou « Amicale » et un petit logo Lichess. L'adresse
  `lichess.org/…` part dans Options.
- **Bandeaux des joueurs** : avatar, pseudo et classement sur une ligne, pièces prises dessous, pendule à
  droite, alignés avec soin des deux côtés. En différé, la place de la pendule, vide aujourd'hui, montre le
  temps restant pour jouer.
- Même écran et mêmes composants pour la partie contre un bot, avec ses propres actions.

### 2.2 Prévoir des coups (différé) (fait)

Aujourd'hui, une ligne essayée à l'étude s'enregistre par « Prévoir », et un résumé de deux coups s'affiche sous
l'échiquier. On ne peut ni revoir ni corriger ses lignes. Le serveur sait déjà jouer plusieurs lignes : c'est
surtout l'interface qui manque.

- Une vue « Coups prévus » sur l'échiquier d'étude : la liste des lignes (« si 12…Cf6 → 13.Fg5 → si 13…h6 →
  14.Fh4 »), à toucher pour les dérouler sur l'échiquier, modifier ou supprimer une par une.
- Ajouter une ligne : jouer la réponse attendue, puis la sienne. Les variantes d'une même position se regroupent
  en arbre. Dire clairement qu'une position n'a qu'une réponse prévue, et demander avant de la remplacer.
- Distinguer « quoi qu'il joue » des réponses conditionnelles.
- Sur l'écran de partie, seulement un compteur discret (« 3 lignes prévues ») qui ouvre cette vue.
- Technique : `PlannedMove` garde le coup à jouer et la position, mais pas la réponse attendue de l'adversaire.
  La retrouver par calcul, ou ajouter une colonne (migration sans perte).

### 2.3 Adversaire parti : réclamer la victoire (fait)

Vérifié : Lichess annonce le temps restant de loin en loin, et l'application l'affiche tel quel, dans la petite
ligne de statut, qui peut aussi être effacée par un autre message. Le bouton n'apparaît que si Lichess envoie
exactement zéro.

- Compter les secondes sur le téléphone, et se recaler à chaque annonce de Lichess.
- Bandeau visible par-dessus l'échiquier : « Adversaire parti · victoire dans 0:42 », qui devient à zéro deux
  boutons, **Réclamer la victoire** et « Nulle » (Lichess permet les deux). S'il revient, le bandeau s'en va.

### 2.4 Signaler, bloquer (fait)

- **Lichess n'a pas de signalement dans son API publique** (vérifié). Ouvrir son formulaire, prérempli :
  `https://lichess.org/report?username=<pseudo>&postUrl=<adresse de la partie>&reason=stall`. Le joueur doit
  être connecté à lichess.org dans ce navigateur.
- **Bloquer** est possible dans l'application (`POST /api/rel/block/{pseudo}`), pour ne plus retomber sur
  quelqu'un. Il faut le droit `follow:write` : les joueurs devront relier Lichess à nouveau, donc ne le demander
  qu'au premier blocage, comme pour les problèmes.
- Les deux se trouvent dans Options, dans la fiche de l'adversaire et sur l'écran de fin.

À savoir : réfléchir 5 minutes sur une pendule de 10 est permis. Le décompte de victoire ne court que si
l'adversaire a quitté la partie, et repart de zéro s'il revient. On ne peut donc pas forcer la victoire dans ce
cas, seulement signaler et bloquer.

### 2.5 La fiche de l'adversaire (fait)

Toucher un pseudo en partie ouvre une feuille, sans quitter l'échiquier : avatar, titre, pays, ancienneté,
classement dans la cadence jouée (en grand) et dans les autres, nombre de parties et part de victoires, bilan
face à toi, alerte si Lichess a marqué le compte. Puis : profil, page Lichess, signaler, bloquer.
Sources : `/api/user/{pseudo}` (déjà dans `LichessApi::user`) et `/api/crosstable/{a}/{b}`.

### 2.6 Sensations sur l'échiquier (fait)

- Déplacement : légère traînée de la couleur de la pièce, brève.
- Prise : la pièce mangée grandit un peu en devenant transparente.
- Seulement `transform` et `opacity`, moins de 250 ms, rien qui retarde le coup suivant. Coupées si l'animation
  est désactivée dans les réglages ou si le téléphone demande moins de mouvement. À essayer en blitz.
- Valables sur tous les échiquiers (bots, problèmes, analyse).

### C'est fini quand

Les deux types de partie ont leur nouvel écran, l'échiquier ne bouge jamais, aucune action actuelle n'a disparu,
le décompte descend seconde par seconde jusqu'au bouton, et plusieurs lignes prévues se créent, se revoient et
se suppriment.

---

## Chantier 3 · Lancer une partie

**Possède** : `templates/play/index.html.twig`, `templates/online/seek.html.twig`, `games.html.twig` et
`challenge.html.twig`, `seek_controller.ts`, `challenge_wait_controller.ts`, `TimeControl.php`,
`PlayController`, `OnlineController`, `templates/home/`.

### 3.1 La page Jouer (fait)

Constat : l'onglet « En ligne » fait presque trois écrans de haut et aligne une cinquantaine de pastilles.

- Onglets : **En ligne** à gauche, présélectionné ; **Contre un bot** à droite.
- Retirer « Mes parties en cours » et « Trouver un adversaire ». La recherche devient le contenu de l'onglet.
- Le Stockfish de Lichess passe dans « Contre un bot », présenté comme un adversaire de plus, avec son niveau.
- Trois décisions, dans cet ordre : **contre qui** (un joueur de mon niveau, un ami, un pseudo Lichess),
  **quelle cadence** (le sélecteur partagé), **options** repliées (classée, couleur). Un seul bouton terre cuite
  fixé en bas, dont le libellé suit le choix : « Chercher un adversaire », « Défier Margot ».
- Réglages de la dernière partie retenus : relancer la même prend un seul toucher.

Attention : la page des parties en cours (`online_games`) reste, car « Tout voir » de l'accueil y mène et c'est
le seul endroit où retrouver et annuler un défi envoyé. L'adresse `online_seek` doit rediriger vers l'onglet :
plusieurs écrans y renvoient, dont la fin de partie.

La recherche avec pendule a sa page d'attente (`templates/online/search.html.twig`) : elle dure tant qu'on y reste.

### 3.2 Blitz et bullet (fait ; l'adresse de Lichess reste à essayer sur téléphone)

Vérifié dans le code de Lichess : pour une application comme la nôtre, la règle dépend de l'adversaire.

| | Inconnu (recherche) | Joueur choisi | Stockfish de Lichess | Nos bots |
|---|---|---|---|---|
| Bullet | non | non | non | oui |
| Blitz | non | **oui** | oui | oui |
| Rapide, classique, différé | oui | oui | oui | oui (sauf différé) |

Il y a bien des parties classées en blitz et en bullet sur Lichess, mais il ne laisse pas les autres applications
y chercher un inconnu. L'astuce du différé ne s'applique donc pas. Ce qu'on peut faire :

1. **Recherche de blitz entre nous** : un joueur publie « 3 + 2, qui vient ? », visible sur l'accueil des autres
   et notifiée. Le premier qui accepte déclenche un défi Lichess entre les deux, joué et classé dans
   l'application. C'est la vraie réponse au besoin. La recherche expire au bout de quelques minutes.
2. **Blitz ou bullet contre un inconnu** : un bouton « Jouer sur Lichess ↗ » ouvre `https://lichess.org/#pool/3+0`,
   qui lance directement la recherche ; la partie revient ensuite par l'import. Cette adresse n'est pas
   documentée : l'essayer sur téléphone, avec et sans l'appli Lichess.
3. **Bullet contre nos bots** : les cadences 1 + 0 et 2 + 1 existent déjà, le gabarit les masque.

Le bullet entre nous demanderait notre propre serveur de parties : hors périmètre. On peut aussi écrire à
Lichess pour demander l'accès aux cadences rapides ; leur code montre une exception pour au moins une autre
application.

Livré ainsi : dans « Un ami », la pastille « Tous » appelle tous les amis, en blitz, rapide ou classique, pour cinq
minutes (`src/Play/GameCalls.php`). Quitter la page d'attente retire l'appel. Dans « Mon niveau », Bullet et Blitz
changent le bouton en « Jouer sur Lichess ↗ ». `#pool/3+0` a été vérifié dans le code de Lichess : connecté, la
recherche part seule ; sinon elle attend un toucher.

### 3.3 Les amis sur l'accueil (fait)

Petite section horizontale : avatars, pseudos, et un bouton pour défier, qui ouvre Jouer avec l'ami déjà choisi.
Toucher l'avatar mène au profil. Les recherches de blitz en cours s'y affichent. Un ami sans compte Lichess
relié est visible, mais pas défiable.

Livré ainsi : les appels en cours sont au-dessus, avec ce qui attend le joueur (« Qui vient jouer ? »), parce qu'ils
ne durent que quelques minutes.

### C'est fini quand

Une partie rapide se lance en deux touchers depuis l'accueil, aucune liste de toutes les cadences ne subsiste,
et l'écran tient sans défiler sur 375 × 812 dans le cas courant.

---

## Chantier 4 · Le joueur

**Possède** : `templates/profile/`, `templates/games/`, `templates/puzzle/`, `_ui/nav.html.twig`,
`_ui/chart.html.twig`, `GameRepository`, `GameImporter`, `ProfileController`, `GamesController`,
`PuzzleController`.

### 4.1 Le profil (fait)

- Statistiques avec graphiques : parties gagnées, nulles, perdues sur **la semaine, le mois, 3 mois, l'année**,
  courbe de classement, par cadence, avec le sélecteur Lichess / Chess.com.
- Garder le profil lisible : les chiffres vedettes d'abord, le détail ensuite. Les badges et l'XP restent.
- Même page pour un ami, avec le bilan entre vous.
- Pour les graphiques, suivre le skill `dataviz`.

Points techniques, vérifiés :

- `GameRepository::latestRatings` mélange Lichess et Chess.com : le classement affiché est celui de la dernière
  partie, quelle que soit la plateforme. À séparer.
- Le premier import ne remonte qu'à **3 mois et 300 parties par site** : les statistiques sur un an seraient
  fausses. Importer plus loin en tâche de fond, ou dire depuis quand on compte.
- Courbe Lichess : `/api/user/{pseudo}/rating-history`. Pour Chess.com, la reconstruire avec le classement
  enregistré à chaque partie.

### 4.2 Mes parties (fait)

- **Une seule ligne de filtres** : le sélecteur de plateforme (Lichess par défaut, Chess.com, bots) et un bouton
  « Filtrer » qui ouvre une feuille avec cadences et résultats. Les filtres actifs restent visibles et se
  retirent d'un toucher.
- **Défilement continu** : la suite se charge en arrivant en bas, avec un indicateur discret. Garder la position
  au retour d'une partie.
- Bug lié, vérifié : la barre victoires / nulles / défaites ignore la plateforme et le résultat choisis.

### 4.3 Entraînement (ex-Problèmes) (fait)

- La page et l'onglet s'appellent **Entraînement** ; la section principale, **Problèmes**. Les adresses ne
  changent pas.
- Le bouton devient **Résoudre** (pas plus long), fixé au-dessus de la barre d'onglets comme « Jouer » sur
  l'accueil.
- **Difficulté** : les cinq pastilles deviennent un réglage sur une ligne. Lichess choisit des problèmes par
  rapport au classement du joueur (− 600, − 300, 0, + 300, + 600) : montrer le niveau visé (« autour de
  1 540 ») avec − et +, ou un curseur à cinq crans.
- Reprendre les libellés « Problèmes » dans les en-têtes, boutons de retour et `NativeConfiguration`.

### C'est fini quand

Un joueur relié aux deux sites voit ses chiffres séparés et justes sur chaque période, Mes parties montre des
parties dès le premier écran, et lancer un problème demande un seul toucher.

---

## Choix retenus par défaut

À corriger ici par Léo avant de lancer le chantier concerné.

| Question | Par défaut |
|---|---|
| Pseudos « entre nous » (la dictée disait deux fois Lichess) | pseudo Hortus pour les joueurs d'Hortus, pseudo Lichess pour les autres |
| Notifications en classique (30 min et plus) | coupées aussi : on est sur l'échiquier |
| Blitz | recherche entre nous dans l'application, et lien vers Lichess pour les inconnus |
| Partie contre un bot | suit le nouvel écran de partie |
| « S'entraîner comme Jouer » | un bouton fixé en bas de la page Entraînement, pas un second bouton sur l'accueil |
