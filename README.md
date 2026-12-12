# Hortus Chess

Une application d’échecs complète, en français, inspirée de Lichess et de Chess.com, avec une interface soignée
(thème « Base » : fond brun chaud, terre cuite, police Bricolage Grotesque) et un entraîneur, **Michel**, qui
accompagne le joueur dans les problèmes, les leçons, les erreurs et l’analyse.
Web (Symfony + Hotwire) et prête pour les coques natives Hotwire Native.

## Ce que fait l’application

| Onglet | Fonctionnalités |
|---|---|
| **Accueil** | Michel salue selon l’heure (et donne un conseil quand on le touche), série de jours, niveau et XP, suggestions du jour (problème du jour, bot à ta mesure, leçon du jour, mes erreurs, rush), parties en cours et défis reçus sur Lichess, dernières parties |
| **Jouer** | 8 bots (400 → 3000, Stockfish dans le navigateur) avec ou sans pendule, nulle, reprise, indice, partie reprise après fermeture · En ligne via **ton compte Lichess** : recherche d’adversaire, défi d’un ami ou d’un joueur, Stockfish de Lichess niveaux 1–8, propositions de nulle et de reprise, victoire réclamable |
| **Problèmes** | Parcours par niveaux (10 problèmes, paliers Pion → Roi), entraînement classé (Glicko-2), par thème (33 thèmes), problème du jour, Rush 3 / 5 min à trois erreurs (plein écran, barre de temps), problèmes à refaire, tableau de bord (courbe, points forts et faibles) |
| **Mes erreurs** | Chaque partie analysée alimente une liste de positions ratées, à retrouver deux fois de suite |
| **Apprendre** | 8 leçons interactives (explications, coups à trouver, finales à gagner contre le moteur), 15 ouvertures à apprendre coup par coup |
| **Regarder** | Lichess TV en direct (8 chaînes), parties de tes amis |
| **Profil** | Avatar (pièce + couleur), niveau, série, carte d’activité, classements, bilan, 25 badges, amis et ligue de la semaine, réglages (8 tables toutes prêtes, 13 damiers, 12 jeux de pièces libres, sons, vibrations, aides au jeu), comptes liés |
| **Parties** | Toutes les parties (bots, Lichess, Chess.com) avec filtres, import, **analyse** : page de bilan (précision par camp et par phase, courbe, moments clés, suites), un mot de Michel à chaque coup, coups classés (meilleur → gaffe), lignes du moteur, explorateur d’ouvertures (Lichess / maîtres), tables de finales, import PGN / FEN |

## Installation

Prérequis : PHP 8.3 (extensions `intl`, `pdo_sqlite`), Composer, et `zstd` pour importer la base de problèmes.

```bash
composer install
php bin/console importmap:install            # Stimulus, Turbo, chessground, chess.js
php bin/console doctrine:migrations:migrate -n
php bin/console app:puzzles:import data/puzzles/seed.csv   # 250 problèmes fournis
php bin/console doctrine:fixtures:load -n    # optionnel : un monde de démo (voir plus bas)
php bin/console tailwind:build --watch &     # le CSS
php bin/console typescript:build --watch &   # le TypeScript
symfony serve                                 # ou : php -S 127.0.0.1:8000 -t public bin/dev-router.php
```

Compte de démo (fixtures) : `demo@hortus.chess` / `hortus-demo`.

### La vraie base de problèmes

Les 250 problèmes de `data/puzzles/seed.csv` ont été générés par Stockfish (`scripts/generate-seed-puzzles.mjs`).
Pour les ~5 millions de problèmes de Lichess (licence CC0) :

```bash
curl -O https://database.lichess.org/lichess_db_puzzle.csv.zst
php bin/console app:puzzles:import lichess_db_puzzle.csv.zst --min-popularity=80 --min-plays=500
```

Les filtres gardent les problèmes les mieux notés (~1 million) ; `--limit` permet d’essayer sur un échantillon.

### Lichess

Le jeu en ligne passe par l’API Board de Lichess avec le compte du joueur (OAuth PKCE, sans secret).
`LICHESS_CLIENT_ID` (`.env`) est l’identifiant affiché sur la page d’autorisation ; aucune inscription n’est
nécessaire. Le jeton est stocké en base et transmis à la page uniquement sur les écrans qui jouent en direct.
Lichess n’autorise les recherches d’adversaire qu’à partir de 10 minutes : le blitz passe par les défis.

### Chess.com

Seule l’API publique (lecture) est utilisée, pour importer les parties d’un pseudo.

## Développement

```bash
php bin/phpunit                 # PHP : unités et parcours de toutes les pages
npm install && npm test         # TypeScript : domaine (pendule, problèmes, analyse, bots…) et contenus
npm run typecheck
node scripts/check-lessons.mjs  # vérifie avec Stockfish que chaque solution de leçon est la seule bonne
```

Architecture :

- `src/` : Symfony. Entités, services métier (`Rating/Glicko2`, `Progress/` XP, niveaux, séries, badges, `Puzzle/`, `Play/`, `Review/`, `Import/`), contrôleurs fins, endpoints JSON protégés par l’en-tête `X-CSRF-Token`.
- `assets/chess/` : TypeScript découpé en `domain/` (règles sans navigateur, testées, dont les répliques de Michel), `ports/`, `infrastructure/` (Stockfish en Web Worker, Lichess), `ui/` (échiquier chessground, listes de coups, célébrations, Michel).
- `public/pieces/` : les jeux de pièces (licences dans `LICENCES.md`) ; `node scripts/build-piece-css.mjs` régénère `assets/styles/piece-sets.css`.
- `assets/controllers/` : un contrôleur Stimulus par écran.
- `content/` : leçons et ouvertures en YAML.
- `docs/direction-artistique.md` : le thème, les tables, les écrans de jeu et Michel.

## Production

https://chess.thesweetspotgame.cloud, sur le Coolify du VPS (image `docker/prod/Dockerfile`). Chaque fusion dans
`main` passe les tests puis part en production : voir `docs/deploiement.md`.

## Hotwire Native

La configuration des chemins est servie sur `/native/android_v1.json` et `/native/ios_v1.json`
(`src/Native/NativeConfiguration.php`). Le contrôleur `haptics` relaie les vibrations au composant natif
`haptics` (Bridge).

L’appli Android (`android/`, sur le modèle de Companero) se télécharge depuis la dernière *release* GitHub
et se met à jour seule : voir `docs/android.md` (compilation, clé de signature, publication). La coque iOS
reste à créer.

## Licences

Stockfish (`public/engine/`, GPL-3.0) et chessground (GPL-3.0) sont sous licence GPL : une version distribuée
de l’application doit l’être aussi (ou remplacer ces briques). Les problèmes de Lichess sont sous CC0. Les jeux de pièces (`public/pieces/`) sont sous GPL, MIT, Apache 2.0,
CC BY 4.0 ou CC0 : auteurs et licences dans `public/pieces/LICENCES.md`.
En production, FrankenPHP sert les fichiers `.wasm` avec le type `application/wasm`.
