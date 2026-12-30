# Hortus Chess

Une application d’échecs complète, en français, inspirée de Lichess et de Chess.com, avec une interface soignée
(thème « Base » : fond brun chaud, terre cuite, police Bricolage Grotesque) et un coach au choix,
**Michel** ou **Véra**, qui accompagne le joueur dans les problèmes, les leçons, les erreurs et l’analyse.
Web (Symfony + Hotwire) et prête pour les coques natives Hotwire Native.

## Ce que fait l’application

| Onglet | Fonctionnalités |
|---|---|
| **Accueil** | Ton coach dit la chose utile du moment, avec son bouton (un défi reçu, une partie où c’est à toi, ta séance, une partie à analyser…), série de jours, niveau et XP, raccourcis (problème du jour, bot à ta mesure, leçon suivante, mes erreurs, rush), amis à défier en un toucher et leurs appels en cours, parties en cours et défis reçus sur Lichess, dernières parties |
| **Jouer** | 8 bots (400 → 3000, Stockfish dans le navigateur), chacun son caractère (ouvertures, goût des attaques ou des échanges, faiblesse en finale), avec ou sans pendule, nulle, reprise, indice, partie reprise après fermeture · En ligne via **ton compte Lichess** : recherche d’un adversaire de ton niveau, défi d’un ami ou d’un joueur, **appel à tous tes amis** (« 3 + 2, qui vient ? » : le premier qui accepte joue), Stockfish de Lichess niveaux 1–8, du blitz au classique et en différé (1 à 14 jours par coup) ; les réglages de la dernière partie sont retenus · mes parties en cours (à toi de jouer d’abord, temps restant), propositions de nulle et de reprise, victoire ou nulle réclamée si l’adversaire est parti, étude libre de la position, coups prévus d’avance en différé (joués même appli fermée), fiche de l’adversaire, signaler et bloquer |
| **Entraînement** | **Ta séance** : dix positions choisies pour toi (tes erreurs à revoir, tes problèmes manqués, ton motif faible, un défi pour finir), qu’on peut quitter et reprendre, avec son bilan. À ta guise, les problèmes de Lichess, avec le compte Lichess du joueur : sans fin, aux 5 difficultés de Lichess, par thème, tableau de bord (courbe, points forts et faibles) ; chaque résultat classé est renvoyé à Lichess, qui garde le classement. Sur un coup manqué, le coach montre ce que l’adversaire répond. **Problème du jour** : le même pour tes amis, hors classement, avec qui l’a trouvé. **Rush** à trois erreurs : la course du jour (les mêmes problèmes pour tous, un seul essai) ou une course de 3 / 5 min pour soi, et les problèmes manqués à revoir |
| **Mes erreurs** | Chaque partie analysée alimente une liste de positions ratées, rangées par ce qu’elles apprennent (« Menaces pas vues », « Prises manquées »…). Tant qu’une position n’a pas été trouvée, le coach pose d’abord la question du bilan ; ensuite, le coup seul. Une position trouvée revient deux jours après, puis une semaine : trouvée trois fois, elle est corrigée. L’explication et la règle à retenir sont celles du bilan ; une position s’envoie à un ami, « trouve mieux que moi » |
| **Apprendre** | 15 leçons interactives (explications, coups à trouver, finales à gagner contre le moteur), 15 ouvertures à apprendre coup par coup, chaque coup avec sa raison (un autre bon coup est reconnu comme tel), 11 finales théoriques (pions, tours, dame contre pion, mats aux pièces légères) jouées contre la **table de finales de Lichess** (défense parfaite, chaque coup jugé), puis les problèmes Lichess du thème |
| **Regarder** | Lichess TV en direct (8 chaînes), parties de tes amis |
| **Notifications** | La cloche de l’accueil (et un point sur l’onglet) : défis reçus à accepter ou refuser, défis envoyés, demandes d’ami, puis l’historique (à toi de jouer, nouveau défi, défi accepté ou refusé, nouvel ami). Celles d’une partie se lisent toutes seules, en l’ouvrant ou en jouant ailleurs. Un défi à un ami prévient son téléphone aussitôt ; un défi avec pendule reste valable tant que la page d’attente est ouverte, un appel aux amis cinq minutes au plus (la notification s’efface dès qu’il est pris ou fini) |
| **Entrer** | Pour les visiteurs, un portail (le principe, l’appli Android à télécharger ou, sur iPhone, le site à ajouter à l’écran d’accueil). On n’entre qu’avec le **lien d’invitation** d’un joueur (3 en attente chacun, 7 jours, un seul usage) : l’appli crée le compte Pocket ID de l’ami, il ajoute sa clé d’accès, il est l’ami de tous, puis un accueil en quelques étapes (choisir son coach, notifications, Lichess, Chess.com, choisir sa table) |
| **Profil** | Avatar (pièce + couleur), niveau, série, carte d’activité, **statistiques** par site et par cadence sur une semaine, un mois, trois mois ou un an (courbe de classement, victoires, nulles et défaites), bilan avec chaque ami, 28 badges, amis et ligue de la semaine, réglages (Michel ou Véra pour coach, 8 tables toutes prêtes, 13 damiers, 12 jeux de pièces libres, sons, vibrations, aides au jeu), comptes liés |
| **Parties** | Toutes les parties (bots, Lichess, Chess.com), par site, cadence et résultat, en une liste qui se prolonge toute seule ; import des nouvelles, et de l’historique jusqu’à un an en tâche de fond ; **analyse** : page de bilan (trois à cinq moments à revoir avec ton coach, chacun avec sa question et sa règle, puis ce qu’il faut retenir ; précision par camp et par phase, courbe, suites), à ton niveau (débutant, intermédiaire, confirmé), un mot du coach à chaque coup, « Pourquoi ? » et « Que jouer ? » montrés sur l’échiquier, coups classés (meilleur → gaffe), lignes du moteur, explorateur d’ouvertures (Lichess / maîtres), tables de finales, import PGN / FEN |

## Installation

Prérequis : PHP 8.3 (extensions `intl`, `pdo_sqlite`) et Composer.

```bash
composer install
php bin/console importmap:install            # Stimulus, Turbo, chessground, chess.js
php bin/console doctrine:migrations:migrate -n
php bin/console doctrine:fixtures:load -n    # optionnel : un monde de démo (voir plus bas)
php bin/console tailwind:build --watch &     # le CSS
php bin/console typescript:build --watch &   # le TypeScript
symfony serve                                 # ou : php -S 127.0.0.1:8000 -t public bin/dev-router.php
```

Compte de démo (fixtures) : `demo@hortus.chess` / `hortus-demo`.

### Lichess

Le jeu en ligne et les problèmes passent par l’API de Lichess avec le compte du joueur (OAuth PKCE, sans
secret). Les problèmes ne sont pas stockés : Lichess les choisit (`/api/puzzle/next`, `/api/puzzle/batch`),
reçoit chaque résultat et tient le classement (`src/Lichess/LichessPuzzles.php`) ; l’application n’en garde
que l’XP, les badges, les séances (`src/Training/`), qui a trouvé le problème du jour, et les courses de Rush.
`LICHESS_CLIENT_ID` (`.env`) est l’identifiant affiché sur la page d’autorisation ; aucune inscription n’est
nécessaire. Le jeton est stocké en base et transmis à la page uniquement sur les écrans qui jouent en direct.
Cadences : Lichess n’autorise aux applications que le rapide et le classique en recherche publique, le blitz
en plus pour les défis et contre son Stockfish, jamais le bullet ; les parties en différé (1 à 14 jours par
coup) passent partout, et une recherche en différé attend dans le salon de Lichess (`OnlineSetup`, `TimeControl`).
Pour le blitz, un joueur appelle ses amis (`src/Play/GameCalls.php`, table `game_call`) : au premier qui
accepte, le serveur crée le défi Lichess avec le compte de l’un et l’accepte avec celui de l’autre. Contre un
inconnu, le blitz et le bullet renvoient à `lichess.org/#pool/3+2`, adresse que Lichess ne documente pas.

### Chess.com

Seule l’API publique (lecture) est utilisée, pour importer les parties d’un pseudo.

## Développement

```bash
php bin/phpunit                 # PHP : unités et parcours de toutes les pages
npm install && npm test         # TypeScript : domaine (pendule, problèmes, analyse, bots…) et contenus
npm run typecheck
node scripts/check-lessons.mjs  # vérifie avec Stockfish que chaque solution de leçon est la seule bonne
node scripts/check-endgames.mjs # vérifie auprès de la table de finales de Lichess le verdict de chaque finale
```

Architecture :

- `src/` : Symfony. Entités, services métier (`Progress/` XP, niveaux, séries, badges, `Puzzle/`, `Play/`, `Review/`, `Import/`), contrôleurs fins, endpoints JSON protégés par l’en-tête `X-CSRF-Token`.
- `assets/chess/` : TypeScript découpé en `domain/` (règles sans navigateur, testées, dont les répliques des deux coachs, `Michel.ts` et `Vera.ts`), `ports/`, `infrastructure/` (Stockfish en Web Worker, Lichess), `ui/` (échiquier chessground, listes de coups, célébrations, le coach).
- `assets/chess/domain/coach/` : ce que le coach dit d’un coup, au bilan comme dans « Mes erreurs », la séance et les problèmes. Chaque phrase y est écrite dans les deux voix, côte à côte (`Voice.ts`) ; les faits, les dessins et l’ordre des leçons sont les mêmes pour Michel et Véra. `Evidence.ts` garde les lignes du moteur, `Mistake.ts` y lit la cause d’une erreur (ce qui est perdu, ce que le coup avait à y voir, ce que le meilleur coup y change), `MistakeWords.ts` la dit. `Staging.ts` en fait des scènes : une position, son dessin, sa phrase ; `Sketch.ts` refuse un dessin que l’échiquier ne permet pas, `Shapes.ts` dit le sens de chaque signe. `Demonstration.ts` répond à « Pourquoi ? » (`Unfolding.ts` pour une erreur, `Merits.ts` pour un bon coup) et à « Que jouer ? » (`Advice.ts`), sans relancer le moteur ; `BeatWords.ts` a leurs mots. `Journey.ts` choisit les moments du bilan, `Lessons.ts` leur donne un titre et une règle, `Quiz.ts` une question (`Looking.ts` : une pièce à toucher ; `Finding.ts` : un coup à trouver), `Praise.ts` dit un beau coup ; `Pedagogy.ts` règle le tout sur le niveau du joueur. `Again.ts` reprend une erreur hors de son bilan, avec les lignes que le bilan a gardées (le moteur ne les refait que s’il en manque), et lit de la même façon un coup essayé à sa place, ou un coup raté dans un problème ; `PuzzleCoach.ts` a les indices et la solution des problèmes. Côté écran, `ui/QuizBoard.ts` pose une question sur l’échiquier et `ui/Telling.ts` déroule une réponse : le bilan, « Mes erreurs » et les problèmes s’en servent tous les trois. Côté serveur, `src/Training/Lessons.php` donne aux leçons gardées avec les erreurs le nom qu’elles ont dans la liste. Des tests y veillent : la raison qu’un entraîneur donnerait, position par position (`tests/js/reasons.ts`), chaque affirmation du coach, dans les deux voix, relue sur l’échiquier (`tests/js/facts.ts` pour la bulle, `tests/js/beats.ts` pour les démonstrations, `tests/js/stops.ts` pour les moments, leurs questions et leurs indices), et chaque dessin (`tests/js/drawings.ts`) ; `tests/js/again.test.ts` qu’un même coup a la même cause, la même démonstration et la même règle partout où on le retrouve ; `tests/js/vera.test.ts` vérifie qu’aucune raison ne reste sans mots chez l’un ou l’autre. Une explication fausse ? `scripts/record-review.ts` puis `scripts/keep-moments.ts` gardent la position, et la bonne raison s’écrit dans `reasons.ts`.
- `public/pieces/` : les jeux de pièces (licences dans `LICENCES.md`) ; `node scripts/build-piece-css.mjs` régénère `assets/styles/piece-sets.css`.
- `assets/controllers/` : un contrôleur Stimulus par écran.
- `assets/chess/ui/freshness.ts` : les pages à jour. Une page qui montre ce qui change ailleurs (parties en cours, défis, notifications…) le déclare par le bloc Twig `fresh` (`return` : relue quand on y revient ou qu’on revient dans l’appli ; `live` : aussi toutes les 45 secondes) ; une action qui change ces pages le dit avec `tellNews()` (`ui/news.ts`). Les écrans de jeu se rattrapent eux-mêmes (événement `hortus:return`). Dans l’appli Android, seul l’onglet affiché demande au serveur ; les autres se rattrapent quand on y revient (`hortus:tab`).
- `assets/chess/ui/sheets.ts` : les fenêtres (`<dialog>`). On les ouvre par `openSheet`, jamais par `showModal` ; elles se ferment avant que Turbo garde la page quittée, sinon « Retour » les ramènerait ouvertes et mortes. Ce qui passe un instant par-dessus la page (célébration, confettis, message) porte `data-turbo-temporary`. `tests/js/sheets.test.ts` y veille.
- `assets/chess/ui/modules.ts` : le code des échiquiers n'est chargé que par les pages qui en ont un (contrôleurs marqués `stimulusFetch: 'lazy'`), puis mis en cache pour la suite. Un module qui n'arrive pas est redemandé, puis la page rechargée une fois. `tests/js/modules.test.ts` garde les autres pages légères.
- `src/Controller/Frames.php` et `assets/chess/ui/frames.ts` : une page n'attend jamais Lichess ; ce qu'il répond arrive dans un `<turbo-frame>` demandé à la même adresse.
- `src/Settings/Settings.php` (`COACHES`) et `src/Twig/CoachExtension.php` : le coach choisi, côté serveur. Dans un gabarit, une phrase du coach s’écrit `say('Michel', 'Véra')`. `tests/Functional/CoachTest.php` passe sur les écrans avec chacun des deux.
- `content/` : leçons, finales et ouvertures en YAML, dans les deux voix (le bloc `vera:` à côté des mots de Michel).
- `docs/direction-artistique.md` : le thème, les tables, les écrans de jeu et les coachs.

## Production

https://chess.thesweetspotgame.cloud, sur le Coolify du VPS (image `docker/prod/Dockerfile`). Chaque fusion dans
`main` regroupe ce qui est prêt ; la mise en production se lance à la main : voir `docs/deploiement.md`.

## Hotwire Native

La configuration des chemins est servie sur `/native/android_v2.json` (l’appli à onglets natifs),
`/native/android_v1.json` (les appareils pas encore mis à jour) et `/native/ios_v1.json`
(`src/Native/NativeConfiguration.php`). Le contrôleur `haptics` relaie les vibrations au composant natif
`haptics` (Bridge). L’appli dessine sa propre barre d’onglets et gère le retour (feuilles d’abord, puis
l’écran d’avant) : voir `docs/android.md`.

L’appli Android (`android/`, sur le modèle de Companero) se télécharge depuis la dernière *release* GitHub
et se met à jour seule : voir `docs/android.md` (compilation, clé de signature, publication). Elle
reçoit les notifications « À toi de jouer », « Nouveau défi », les réponses aux défis et les demandes d’ami
(Firebase Cloud Messaging ; le guet `app:notifications:watch` pour les tours et les défis venus de Lichess, les
autres au moment même). Chacune est aussi gardée dans la page « Notifications » (`src/Notification/Notifier.php`).

Sur iPhone, l’appli est le site ajouté à l’écran d’accueil depuis Safari (appli web), avec les mêmes
notifications par Web Push : voir `docs/iphone.md`.

## Licences

Stockfish (`public/engine/`, GPL-3.0) et chessground (GPL-3.0) sont sous licence GPL : une version distribuée
de l’application doit l’être aussi (ou remplacer ces briques). Les motifs tactiques des bilans
(`assets/chess/domain/coach/Tagger.ts`) sont portés du tagueur de Lichess (lichess-puzzler, AGPL-3.0) : le code source
de l’application doit rester accessible à ses joueurs, ce que fait ce dépôt public. L’évaluation classique de
Stockfish, par concept (`assets/chess/domain/board/ClassicalEval.ts`, avec laquelle le coach raconte, dans le bilan, ce
qu’un camp a construit : espace, activité des pièces, roi exposé…), est générée depuis le Stockfish Evaluation Guide (hxim,
GPL-3.0) par `python scripts/build-classical-eval.py <index.html du guide>`. Les jeux de pièces (`public/pieces/`) sont sous GPL, MIT, Apache 2.0,
CC BY 4.0 ou CC0 : auteurs et licences dans `public/pieces/LICENCES.md`.
En production, FrankenPHP sert les fichiers `.wasm` avec le type `application/wasm`.
