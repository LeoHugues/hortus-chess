# Refonte de l’interface — cadrage

La première couche d’interface a permis de construire et d’éprouver les fonctionnalités. Cette refonte reprend
l’application de bout en bout, en designer : chaque écran, chaque élément à la bonne place, à la bonne taille,
à la bonne couleur, avec des retours maîtrisés. Le thème « Base » (`docs/direction-artistique.md`) reste le
point de départ : fond brun chaud, terre cuite, Bricolage Grotesque, Michel. On le pousse beaucoup plus loin.

## Vision

**Un club d’échecs chaleureux, à la française.** Du bois, du papier, de la lumière de lampe ; un vieux
monsieur moustachu qui t’apprend le jeu. Rien de criard, rien de gadget : des formes simples, pleines, aux
arrondis généreux, dessinées avec soin. L’identité tient à trois choses : **nos pièces**, **Michel** et
**la terre cuite**.

## Règles du système

Elles s’appliquent à tous les chantiers. Les jetons vivent dans `assets/styles/theme.css` ; aucune autre
feuille n’en redéfinit, chacune les lit.

### Profondeur : quatre plans

| Plan | Rôle | Exemples |
|---|---|---|
| 0 · sol | le fond de l’écran | `body`, la pièce autour de l’échiquier |
| 1 · feuille | ce qu’on lit | `.sheet`, rangées, cartes |
| 2 · relief | ce qu’on touche, posé sur une feuille | boutons de feuille, champs, segments, puces |
| 3 · flottant | ce qui passe par-dessus | feuilles de dialogue, toasts, bulles, offres |

Chaque plan a sa couleur (plus claire d’un cran), son ombre et son liseré de lumière en haut. Un élément ne
saute jamais un plan sans raison, et deux éléments voisins d’un même plan ne se distinguent pas par la couleur.

### Contrastes (WCAG)

- Texte courant : **7:1** au moins sur les plans 0 à 2.
- Texte secondaire (`muted`) : **4,5:1** au moins sur le plan le plus clair où il apparaît.
- Texte tertiaire (`faint`) : réservé à ce qui peut ne pas être lu (numéros de coups, séparateurs), **3:1**.
- Texte coloré sur fond teinté (étiquettes sauge, corail, soleil) : **4,5:1**.
- Icône seule porteuse de sens : **3:1** contre son fond.
- Vérifier au calcul, pas à l’œil : `scripts/contrast.mjs` (à créer par le chantier Thème) donne le ratio de
  chaque couple de jetons.

### Typographie

Échelle fixe, en px : 11 (étiquette en capitales) · 13 (méta) · 15 (texte) · 17 (titre d’écran, de rangée
importante) · 20 (titre de section) · 26 (titre de page) · 34 et plus (chiffres vedettes). Graisses : 500 texte,
600 méta et étiquettes, 700 titres, 800 chiffres. **Tous les chiffres qui changent sont en `tabular-nums`**.

### Espace

Grille de 4 px. Gouttière de page 20, intérieur de feuille 16, écarts 4 / 8 / 12 / 16 / 20 / 24 / 32. Cible
tactile de 44 px au moins.

### Mouvement

| Jeton | Durée | Pour |
|---|---|---|
| `--dur-press` | 90 ms | l’appui (échelle, couleur) |
| `--dur-fast` | 160 ms | les changements d’état (onglet, interrupteur, survol) |
| `--dur-base` | 240 ms | les apparitions, les fondus |
| `--dur-slow` | 420 ms | les entrées en scène (feuilles, cartes de célébration) |

Ressort (`--ease-spring`) pour ce qui entre, sortie douce (`--ease-out`) pour ce qui part. **Aucun mouvement ne
déplace la mise en page** : on anime `transform` et `opacity`, jamais une hauteur dont dépend un voisin.

### Stabilité : rien ne bouge sous le doigt

- Sur un écran de jeu, **l’échiquier ne change jamais de taille ni de place** une fois affiché. Sur téléphone il
  prend **toute la largeur**. Ce qui s’adapte à la hauteur restante, c’est la zone qui défile (coups,
  commentaires, moteur), jamais l’échiquier.
- Tout ce qui change de contenu (Michel, statut, pendules, évaluation) a une **taille réservée** : hauteur fixe,
  largeur minimale, `tabular-nums`.
- On ne cache pas avec `hidden` un bloc qui fait sauter ses voisins : on réserve sa place, ou on le fait
  apparaître par-dessus.

### Retours

Chaque geste répond en moins de 100 ms (appui visible). Un résultat (bon coup, erreur, gain d’XP) se dit
ensemble par la couleur, Michel, le son et la vibration, dans cet ordre : la case (0 ms), le son et la vibration
(0 ms), Michel (120 ms), la récompense (400 ms et plus). Jamais deux messages qui se chevauchent au même endroit.

### Icônes et illustrations

Grille de 24, trait de 1,75 à 24 px, extrémités et jointures rondes, 2 px de marge, formes optiquement
équilibrées (un cercle déborde un peu d’un carré). Une variante pleine pour l’état actif de la barre d’onglets.
Les illustrations (arches, vignettes, cadences) sont des aplats aux formes pleines, deux ou trois tons par
dessin, pris dans la palette.

## Chantiers

Chaque chantier a sa branche, ses fichiers, et ne touche pas ceux des autres sans le dire. Les fichiers
partagés (templates des pages) se modifient au plus juste.

| Chantier | Possède | Livre |
|---|---|---|
| **Pièces et échiquier** | `public/pieces/hortus/`, `assets/styles/board.css`, `assets/styles/piece-sets.css`, `scripts/build-piece-css.mjs`, `src/Settings/Settings.php` (pièces, damiers, tables) | le jeu de pièces maison « Hortus », son damier et sa table, utilisés par défaut et dans les arches et avatars |
| **Icônes et cadences** | `templates/_ui/icons.html.twig`, `templates/_ui/cadence.html.twig` (nouveau), `public/icon.svg` | le jeu d’icônes redessiné, les logos des cadences (ultrabullet, bullet, blitz, rapide, classique, par correspondance) posés partout où une cadence s’affiche, les petites illustrations (flamme…) |
| **Michel** | `templates/_ui/michel.html.twig`, `templates/_ui/coach.html.twig`, `assets/chess/ui/Coach.ts`, `assets/styles/michel.css`, `assets/styles/game.css`, les écrans de jeu (bot, en ligne, problèmes, rush, erreurs, leçons, ouvertures, TV) | Michel redessiné, un composant à hauteur fixe toujours en haut de l’écran, des écrans de jeu stables où l’échiquier prend toute la largeur |
| **Bilan de partie** | `templates/analysis/`, `assets/controllers/analysis_controller.ts`, `assets/styles/review.css` | l’écran d’analyse et la page de bilan repensés de fond en comble |
| **Thème** | `assets/styles/theme.css`, `assets/styles/components.css`, les pages hors jeu (accueil, jouer, problèmes, apprendre, regarder, profil, réglages, parties, amis, comptes, connexion) | jetons de profondeur, de contraste, de typographie et de mouvement ; toutes les pages hors jeu reprises une à une |

### Contrats entre chantiers

- **Michel** : `{{ include('_ui/coach.html.twig', {...}) }}` reste l’unique façon de faire parler Michel, avec
  les mêmes paramètres (`text`, `mood`, `tone`, `class`, `attrs`) plus ceux que le chantier Michel ajoute.
  `Coach.say()` garde sa signature. Le bloc a une hauteur fixe : celui qui l’inclut n’a pas à s’en soucier.
- **Pièces** : partout, une pièce se dessine avec `.piece-img` + `piece_class()` ou `_ui/arch.html.twig` ;
  le chantier Pièces décide de l’image.
- **Icônes** : `icon(name, size)` garde ses noms actuels (on en ajoute, on n’en retire pas) ; les cadences
  passent par `{{ include('_ui/cadence.html.twig', {speed: ...}) }}`.
- **Jetons** : les noms actuels de `@theme` restent valables ; le chantier Thème en ajoute (plans, durées,
  échelle typographique) et peut changer leurs valeurs.
