# Direction artistique — thème « Base »

Le premier thème de Hortus Chess. Il reprend la structure des écrans des grandes applications d’échecs (onglets
en bas, cartes de raccourcis, échiquier pleine largeur) sans leur identité, et les formes et la typographie de Companero.

## Principes

- **Un fond brun chaud, des feuilles qui se soulèvent** : le fond `#1A1613`, les cartes (`.sheet`) `#24201C`
  en 22 px d’arrondi avec une ombre douce. Couleurs franches, sans dégradés.
- **Une seule action terre cuite par écran** : `.btn-primary` `#E8692C`, texte encre `#2E1E14`, ourlet intérieur.
  Le reste en boutons de feuille (`.btn-sheet`) ou fantômes.
- **Une table plutôt qu’un échiquier** : le joueur choisit une ambiance (damier, jeu de pièces et couleur de la
  pièce autour), voir « Tables » plus bas. Par défaut, la table Hortus : nos pièces sur notre damier (lin
  `#F2E3CA`, terre `#B97B58`). Coordonnées dans la couleur de la case opposée, minuscules et discrètes (8 px).
- **Des écrans de jeu fixes** : là où l’on joue, rien ne défile et l’échiquier ne bouge jamais (voir « Écrans »).
- **Un coach, au choix** : Michel, un vieil amateur moustachu en casquette de tweed, ou Véra, une entraîneuse au chignon
  tenu par un crayon. Il parle au joueur sur tous les écrans (voir « Les coachs »). Ailleurs dans ce document, « Michel »
  veut dire le coach choisi.
- **Des arches** : chaque vignette (bots, leçons, badges, raccourcis) est une pièce dans une arche colorée,
  comme les cartes de tâches de Companero. Palette « potager d’automne », en aplats sans dégradé ni halo, une
  ombre douce au sol sous la pièce : terre cuite `#D97A4E`, moutarde `#D9A644`, sauge `#8DB07A`, ardoise
  `#7D9DB4`, prune `#A98CB0`, lin `#CFB28E`, vieux rose `#CC8A7C` (classes `tone-clay`, `sun`, `sage`, `teal`,
  `lilac`, `sand`, `coral`). Une activité garde sa pièce et sa couleur partout : la tour prune pour le Rush, le pion
  vieux rose pour Mes erreurs.
- **Typographie** : Bricolage Grotesque, 500 par défaut, 700–800 pour les titres et les chiffres.
  Étiquettes en capitales espacées (`.label`). Nombres à la française (espace fine insécable).
- **Notation française** : R, D, T, F, C dans toutes les listes de coups.
- **Barre d’onglets** : cinq onglets, Accueil, Entraînement, Jouer, Apprendre, Profil ; des icônes seules (leur nom
  pour les lecteurs d’écran), « Entraînement » en pièce de puzzle, « Jouer » au centre, le loup, toujours terre cuite.
  L’onglet courant a son icône pleine, crème, sur une pastille de terre cuite fondue dans la barre. Un chiffre soleil
  sur « Jouer » (les parties où c’est au joueur de jouer), un point terre cuite sur « Accueil » (du nouveau). La barre
  ne fait rien d’autre : chaque page garde son bouton. L’application Android dessine la même avec ses onglets natifs.
- **Cadences** : ultrabullet, bullet, blitz, rapide, classique et « différé » (la partie par correspondance).

## Palette

| Rôle | Couleur |
|---|---|
| Fond | `#1A1613` |
| Barre d’onglets | `#201B17` |
| Feuille / feuille 2 / relief | `#24201C` / `#2A2420` / `#2E2924` |
| Trait | `#3A332C` |
| Texte / doux / atténué | `#F5EDE2` / `#E3D8C9` / `#ADA193` |
| Terre cuite (action) | `#E8692C` |
| Soleil (XP, paliers) | `#F6C453` |
| Sauge (réussite) | `#93C06E` |
| Corail (erreur, gaffe) | `#F0907A` |
| Lilas, sable, pêche (avatars, arches) | `#CDB8F2`, `#D9B48C`, `#F2A27A` |

## Tables

Une table est une ambiance toute prête : un damier, un jeu de pièces et la couleur de la pièce autour de
l’échiquier pendant une partie (`--room`). Changer seulement le damier ou les pièces fait passer la table
en « sur mesure ». Tout est déclaré dans `App\Settings\Settings` (`TABLES`, `BOARDS`, `PIECES`).

| Table | Damier | Pièces | Pièce autour |
|---|---|---|---|
| Hortus (par défaut) | Hortus | Hortus | `#1C1612` |
| Café de la Régence | Noyer | Classique | `#1A1613` |
| Club du dimanche | Tournoi | Mérida | `#131C16` |
| Bibliothèque | Acajou | Celtique | `#1F1414` |
| Grand large | Glacier | Chessnut | `#0F1820` |
| Atelier | Kraft | Papier découpé | `#211B13` |
| Jardin d’hiver | Sauge | Fantaisie | `#141B14` |
| Palais | Marbre | Gravure | `#17171A` |
| Minuit | Minuit | Spatial | `#0D0F16` |

- **14 damiers** dessinés sans image (`repeating-conic-gradient`), avec une texture posée par-dessus en CSS :
  grain (Hortus), bois (noyer, chêne, acajou), pierre (marbre, ardoise), papier (kraft), ou aplat (tournoi,
  glacier, sauge, sable, terre cuite, lavande, minuit).
- **Le jeu Hortus**, dessiné pour l’appli (`public/pieces/hortus/`), puis **12 jeux de pièces** sous licence
  libre repris de Lichess (licences dans `public/pieces/LICENCES.md`). `scripts/build-piece-css.mjs` génère
  `assets/styles/piece-sets.css`. Les arches, avatars et jalons du parcours montrent toujours le jeu Hortus.
- **Le jeu Hortus**, dessiné pièce par pièce dans `scripts/hortus/` (`roi.mjs`, `dame.mjs`, `tour.mjs`,
  `fou.mjs`, `loup.mjs`, `pion.mjs`) ; `node scripts/build-hortus-pieces.mjs` les relance tous, avec le logo.
  Règles communes : viewBox 100 × 100, ligne de base à 90, **le pied de la tour** pour toutes les grandes
  pièces (épaulement bombé, reflet courbe) ; **chaque pièce d’un seul bloc**, sans trait intérieur ; contour de **2,8** centré sur
  le bord ; les couleurs du jeu (`palette.mjs`) : blancs `#FFFBF3`, ombre `#DCCDB8`, contour `#3B2E25` ; noirs
  brun-gris `#5E534C`, ombre `#433A34`, contour `#1E1713`, reflets `#8E8279`, **sans liseré clair**. Les ombres
  (à droite) et les reflets (à gauche) sont **arrondis** et suivent le contour (rubans parallèles, `geo.mjs`),
  jamais des aplats carrés ; l’ombre du flanc droit s’élargit en s’arrondissant vers le pied.
  - Le roi : deux lobes ronds percés chacun d’un jour en goutte, fondus avec le fût et la croix aux bras évasés
    en une seule silhouette ; la croix s’assoit dans le creux des lobes.
  - La dame : quatre branches en coin, larges au creux, chacune coiffée d’une perle ; chaque branche a son ombre
    et son reflet, les perles une ombre en croissant.
  - La tour : silhouette fine, couronne plus étroite que le pied, créneaux arrondis, dessous de la muraille
    cintré vers le haut.
  - Le fou : une mitre à tête ronde fondue dans la forme, fendue d’une entaille profonde, presque verticale,
    jusqu’au milieu de la pièce, avec sa propre ombre (paroi gauche) et son reflet (paroi droite) ; une pointe à
    droite plus basse que la tête ; un tronc qui se resserre avant le pied.
  - Le cavalier est **un loup** : la tête du tracé d’origine (oreille, deux mèches de crinière, œil en amande),
    pivotée de 8° vers la posture du cavalier classique, museau qui déborde du pied à gauche, encolure en
    diagonale franche, ombre du dos qui passe sous chaque mèche.
  - Le pion, **sans pied** : une tête ronde, un col souple et asymétrique (il naît en pente douce du cou et
    rentre vite dessous, en se pinçant), un corps qui s’évase en cloche jusqu’à sa base au bord arrondi ; le
    col porte une ombre douce sur le corps.
- **Le logo** (`public/icon.svg`, icônes Android `ic_launcher_foreground.xml` et `ic_launcher_monochrome.xml`,
  écrits par `scripts/hortus/logo.mjs`) : le loup de notre cavalier, **en buste et en silhouette pleine**, crème
  `#FBF3E6` sur l’orange terre cuite `#E8692C`, l’œil en creux. Même tête que la pièce (`scripts/hortus/tete-loup.mjs`,
  partagé avec `loup.mjs`), sans socle ni ombres : lisible jusqu’à 24 px. Sur Android, le fond de l’icône
  adaptative est la couleur `clay`.
- **Marques** : dernier coup soleil, sélection terre cuite cerclée, destinations et prises à l’encre, échec
  corail, prémouvements sauge, coup faux d’un exercice en rouge ; toutes translucides pour s’accorder à chaque damier.
- **Les dessins sur l’échiquier** (`domain/coach/Shapes.ts` dit le sens de chaque signe, `ui/BoardArrows.ts` les trace) :
  les mêmes partout, du bilan aux problèmes, aux leçons et aux indices. Un signe n’a qu’un sens.
  - **La forme dit ce que c’est** : une flèche, un coup ; un trait sans pointe, ce qu’une pièce vise de là où elle est
    (une attaque, un clouage, une colonne) ; un cercle, la pièce ou la case dont parle la phrase.
  - **La couleur dit ce que ça vaut pour celui qui lit** : vert `#2E9E50`, le coup à jouer, un seul à la fois ; rouge
    `#DD3B31`, ce que l’adversaire prend ou menace ; bleu `#2F7FD6`, l’idée ; gris `#6E655C`, la réponse au milieu d’une
    combinaison ; orange `#F08A2A`, un coup donné sans explication (l’indice demandé, le moteur). Dans la bulle, le mot
    prend la couleur de son dessin.
  - **Le tracé** : une flèche part du bord de la pièce et s’arrête avant celle qu’elle vise ; le saut du cavalier tourne à
    angle droit, la grande branche d’abord. La première est la plus épaisse, la réponse la plus fine ; numérotées dès
    qu’il y en a deux, trois au plus. Les flèches passent sur les pièces, les traits et les cercles **dessous** ; un
    liseré crème les garde lisibles sur chaque damier. Aucun dessin ne peint une case. Une pièce menacée pulse deux fois.
  - **Rien d’impossible** : une flèche part d’une pièce qui est là et montre un coup qui se joue (`domain/coach/Sketch.ts`
    refuse les autres) ; `tests/js/drawings.ts` le revérifie à part, et que le dessin montre le coup nommé.
- Dans les réglages, l’aperçu change en direct, sans recharger ni remonter la page.

## Écrans

Les pages où l’on joue (partie contre un bot ou en ligne, problèmes, Rush, « Mes erreurs », leçons, ouvertures,
analyse, TV) sont des `.screen` fixés à l’écran, faits de parties à **hauteur fixe** : l’en-tête (56 px, la
progression court à son pied), Michel (`size: 'dock'`), puis la zone de l’échiquier (`.board-area`), puis les
actions (`.board-dock`, 76 px). Dans `.board-area`, l’échiquier et les bandeaux des joueurs (52 px) forment
`.board-stage` : l’échiquier y prend **toute la largeur** tant que la hauteur le permet ; le reste
(`.board-rest` : coups, statut, détails) prend ce qui reste et peut défiler. La taille de l’échiquier ne dépend
donc que de l’écran : rien de ce qui s’affiche ne le fait bouger. Sur grand écran, la colonne fait 34 rem
(40 rem dès 1 024 px de large et 820 px de haut) et l’échiquier y reste centré. La page porte la classe `is-screen` (bloc `body_class`), qui masque la barre d’onglets.
**L’échiquier est au milieu de l’écran** sur tous ces écrans : `ui/BoardCentring.ts` donne à chaque zone la
distance de son haut au milieu de l’écran, et la feuille de style y place le milieu de l’échiquier, tant que le
reste garde sa place dessous (lue une fois par mise en page : l’échiquier ne bouge pas pendant qu’on joue).

- **Pièces capturées** et différence de matériel sous le nom de chaque joueur.
- **Sur un ordinateur** (dès 1 024 px), les pages de départ (Accueil, Entraînement, Apprendre, Profil) portent
  `is-wide` (bloc `page_class`) : deux colonnes sous leur en-tête, une par `.page-col`. Sur un téléphone, ces
  colonnes n’existent pas (`display: contents`) : tout se suit.
- **Entraînement** (`templates/puzzle/index.html.twig`) : d’abord « Ta séance », la seule chose en terre cuite de la
  page ; puis les positions d’un ami, le problème du jour, et « À ta guise » (sans fin, Rush, Mes erreurs). La
  difficulté dit ce que Lichess va chercher (« autour de 1 540 »), pas seulement « Difficile », et se retrouve la
  fois suivante.
- **Ta séance** : une pastille par position, à la couleur de ce qu’elle est (corail : tes parties ; soleil : à
  refaire ; prune : le motif du jour ; terre cuite : le défi), puis à celle de son résultat (sauge trouvée, soleil
  avec un indice, corail manquée). Les mêmes pastilles sur la carte, au pied de l’en-tête et au bilan.
- **Mes erreurs** : la liste est rangée par leçon, la plus fréquente d’abord ; ce qui n’est là qu’une fois va dans « Et
  aussi », son nom sur sa ligne. Tant qu’une position n’a pas été trouvée, la question du bilan d’abord (la pièce à
  toucher, ou le coup de l’adversaire), puis « À toi » : le coup à trouver. Ensuite, elle revient avec le coup seul. À la
  fin, « Pourquoi ? », « Que jouer ? » et la règle, comme au bilan.
- **Un même coup, une même explication** : le bilan, « Mes erreurs », la séance et les problèmes disent la même cause, avec
  les mêmes dessins et la même règle. Une phrase ne s’écrit donc pas pour un écran, mais pour une raison
  (`domain/coach/`) ; un écran choisit seulement ce qu’il en montre, et quand.
- **Un coup manqué** (problèmes, séance, Mes erreurs, « À toi » du bilan) : la bulle passe en corail, les cases du coup en
  rouge, et l’adversaire répond sur l’échiquier, une page de la bulle par étape, comme pour « Pourquoi ? » au bilan
  (`domain/coach/Again.ts`). Quand la seule chose à en dire est le coup à trouver, le coach ne le montre pas : il dit où
  regarder. On réessaie, ou on regarde la réponse.
- **Un indice** en dit un peu plus à chaque fois : ce qu’il faut regarder, puis la pièce qui joue, entourée. Il ne nomme
  jamais le coup ; dans un problème, celui-ci ne vient qu’après, en flèche.
- **Barre du bas** : la même partout où l’on s’exerce. À gauche les aides, sans relief ; à droite le geste principal.
  « Suivant » est toujours en terre cuite, y compris dans la revue d’une partie.
- **Une série, un niveau, un badge** gagnés au milieu d’un exercice attendent la fin de l’exercice pour s’afficher
  (`ui/Celebration.ts`, `later`) : jamais par-dessus une solution.
- **Profil** (`templates/profile/_stats.html.twig`) : les chiffres d’un site à la fois, jamais mêlés. La cadence et la
  période choisies, le classement en grand et ce qu’il a gagné ou perdu, sa courbe, puis les résultats en colonnes.
  Chez un ami, d’abord le bilan entre vous deux. Quand l’historique n’est pas encore tout importé, la page dit depuis
  quand elle compte.
- **Parties jouées** : une ligne de filtres (le site, « Filtrer » qui ouvre une feuille) ; chaque filtre choisi devient une
  pastille, retirée d’un toucher. La barre compte toujours le site et la cadence affichés ; un résultat choisi y ressort,
  les autres s’effacent. La liste se prolonge avant qu’on en voie la fin, et on la retrouve où on l’avait laissée.
- **Problèmes** : sous l’échiquier, une seule rangée, jamais de défilement (pas de liste des coups) : les
  flèches ‹ › aux deux bouts (revoir le coup de l’adversaire, puis la solution), et entre elles un jeton (le camp
  au trait, puis le verdict), « Les Blancs jouent », le classement du problème, et une pastille par coup à
  trouver (sauge trouvé, corail manqué, cerclée montrée par la solution). Une fois fini, les motifs remplacent
  la ligne du classement et la barre du prochain palier court au pied de l’en-tête. « Comprendre » : Michel
  reprend la solution coup par coup, avec ses dessins, puis dit l’idée du problème (`domain/coach/PuzzleCoach.ts`).
- **Indice** : d’abord l’idée du problème dans les mots de Michel (« Cherche une fourchette… »), puis une case
  dorée qui clignote doucement sur la pièce à jouer, puis la flèche du coup, en orange.
- **Rush** en plein écran : barre de temps (terre cuite → soleil, rouge clignotant à la fin), score central qui
  grossit à chaque réussite, échiquier qui tremble à chaque erreur.
- **Jouer** (`templates/play/`) : des décisions dans leur ordre (contre qui, quelle cadence), les options dans une
  feuille, et un seul bouton fixé en bas qui dit ce qu’il va faire, et à qui (« Défier Margot », « Appeler mes
  amis »). Tout est déjà réglé comme la dernière fois. L’écran tient sans défiler, et le bouton ne bouge pas
  quand on change d’adversaire. Ce qui ne se joue pas ici n’est pas masqué : le bouton y mène, avec sa flèche.
- **Attendre quelqu’un** (recherche, défi, appel aux amis) : une feuille au centre, la cadence rappelée, une phrase
  qui dit ce qui se passe si l’on quitte, et « Annuler » sans relief.
- **Partie** (en ligne et contre un bot, `templates/_ui/game.html.twig`) : l’échiquier, les pendules, à qui de
  jouer ; le reste vient quand on en a besoin. En haut, la vignette de la cadence (avec le voyant « en direct »)
  et le titre qui dit l’essentiel, puis la liste des coups en ligne fine, sa hauteur réservée. En bas, **une seule
  barre** sous le pouce : ‹ ›, l’action du moment (« Étudier », « Indice » contre un bot, « Revenir à la partie »
  quand l’échiquier montre autre chose), et ⋯ pour la feuille **Options**, où l’abandon se confirme. Ce qui
  attend une réponse (nulle, reprise, coup à confirmer, victoire à réclamer) vient par-dessus le pied de
  l’échiquier ; le décompte d’un adversaire parti, par-dessus son haut. Contre un bot, on se sert des mêmes pièces.
- **Coups prévus** (différé) : en couleur soleil. Sur la partie, leur nombre seulement ; la feuille les donne en
  arbre (« Si 12…Cf6 › 13.Fg5 »), les variantes en retrait. Les lignes se préparent à l’étude, où la phrase sous
  l’échiquier dit toujours quoi jouer ensuite.
- **Analyse** : deux vues sous un même en-tête (« Bilan » | « Revue ») et un même Michel. L’en-tête est
  une seule rangée de formes rondes de 40 px : le retour, le sélecteur des vues qui prend toute la place, puis la
  loupe et le retournement, qui se replient sur le bilan. Michel y est en buste, sur un halo terre cuite, comme
  partout. Le bilan est une
  page : le résultat, le verdict de Michel (dit une fois, dans sa bulle), les moments à revoir en cartes, puis les
  chiffres : la précision des deux camps et par phase, une courbe à toucher, les coups par classe ; enfin les suites
  (Mes erreurs, rejouer le bot). La revue : l’échiquier fixe avec l’évaluation en bande sur son bord haut, un symbole
  par classe de coup (★ meilleur, ! excellent, ✓ bon, ?! imprécision, ? erreur, ?? gaffe) partout de la même
  couleur, et un mot de Michel à chaque coup. Les couleurs des classes se lisent d’un coup d’œil : les verts pour les bons
  coups, du plus foncé au plus clair (meilleur `#2F9A4C`, excellent `#62B85A`, bon `#A9D88E`), bleu pour le très
  bien `#5FA2E6`, marron clair pour la théorie `#C9A27A`, puis l’orange et le rouge quand ça se gâte
  (imprécision `#F2B13F`, erreur `#EC7A2F`, occasion manquée `#F47A6C`, gaffe `#DC3B2E`).
- **Le parcours du bilan** (`domain/coach/Journey.ts`, `ui/Moments.ts`) : on en sort avec une ou deux choses apprises, pas
  avec un relevé. « Revoir avec Michel » mène d’un moment au suivant ; une barre sous l’en-tête, un segment par moment.
  - **Peu de moments** : trois pour un débutant, cinq au plus ensuite, dont un beau coup quand il y en a un. On garde
    ce qui était trouvable à ce niveau, ce qui revient d’une partie à l’autre, et toujours « Le tournant ». Une leçon
    nouvelle passe avant une leçon déjà donnée ; un coup dont Michel ne sait rien dire n’est pas retenu.
  - **Chercher avant de lire** : la carte ne montre ni le bon coup ni la leçon tant qu’on n’est pas passé par là. Un
    moment s’ouvre sur une question, bulle soleil : une pièce à toucher pour un débutant, un coup à jouer ensuite. « Un
    indice » à la place de « À toi » : d’abord ce qu’il faut regarder, puis la pièce. « Suivant » donne la réponse : on
    peut toujours passer.
  - **Une règle par moment**, sous l’échiquier, une fois « Pourquoi ? » et « Que jouer ? » vus : une phrase courte qui
    vaut pour toutes les parties, sans nom de case. Elle a sa carte et n’est plus répétée dans la bulle ; faute de place,
    elle est la dernière page de la bulle.
  - **La fin** : le bilan s’ouvre sur « À retenir », deux règles au plus. Celle à travailler, avec « Troisième fois en un
    mois » si l’erreur revient, et celle à refaire, celle du beau coup.
  - **Le titre dit la leçon**, en grand, jamais coupé (28 caractères au plus) ; la classe du coup est un signe à côté.
    Quand la place manque, il rétrécit un peu, puis l’évaluation et le signe s’effacent.
  - **Le niveau change le propos** (`domain/coach/Pedagogy.ts`), pas seulement les mots. Débutant : qui attaque quoi, une
    idée par coup, trois demi-coups. Intermédiaire : le nom du motif et le plan, deux idées. Confirmé : deux coups
    comparés avec leurs évaluations, et la suite d’une combinaison à trouver. Il vient du classement (sans classement :
    débutant) ; « Niveau débutant », à côté du titre, le corrige, et le choix est retenu.
- **Les scènes de Michel** (« Revue », `domain/coach/Staging.ts`) : une scène, c’est une position, un dessin et une
  phrase, nés de la même idée. Chacune a sa page dans la bulle : on la touche pour passer à la suivante, un point par
  page, à la couleur de son dessin. En arrivant sur un coup, Michel dit ce qui s’est passé ; il ne donne pas la réponse.
  Elle se demande, à deux boutons toujours sous les coups (`domain/coach/Demonstration.ts`, `ui/SceneBoard.ts`) :
  - **« Pourquoi ? »**, sur la position d’après : le coup qui punit l’erreur, et ce qu’il rapporte. D’un bon coup : ce
    qu’il y avait à voir, puis ce qu’il en fait. D’une occasion manquée : l’occasion.
  - **« Que jouer ? »**, sur la position d’avant (le coup est repris sans bruit) : le bon coup, et ce qui le rend bon.
    Après un coup de l’adversaire : la réponse à lui faire.
  - **« À toi »**, dans la barre : chercher ce coup soi-même.

  Une démonstration s’arrête dès que l’idée se voit : quatre demi-coups au plus (trois pour un débutant, cinq pour un
  joueur confirmé), sauf pour un mat. Elle ne joue jamais un
  coup sans dire à quoi il sert, et finit par ce qu’il en reste (« une pièce de gagnée », « un simple échange »). Le
  bouton est crème tant que Michel y répond, porte une flèche qui tourne quand on peut la revoir, et s’estompe quand il
  n’y a rien à montrer. « Suivant », seule action terre cuite, passe les pages, puis mène au moment suivant.

## Composants partagés

À reprendre tels quels plutôt que de les redessiner ; chacun explique son emploi en tête de fichier.

- **Le joueur** (`templates/_ui/player.html.twig`, et `assets/chess/ui/whoIs.ts` quand le nom arrive de Lichess
  dans le navigateur) : un joueur d’Hortus porte partout son **pseudo Hortus** et son avatar, qui mènent à son
  profil ; un inconnu garde son nom et ses initiales, qui mènent à sa page Lichess ou Chess.com. `App\Player\People`
  fait la correspondance, en une requête par liste (`knowOpponents`, `knowSides`). Dans une ligne qui mène
  ailleurs, le bloc est `.covered` et son lien `.cover` ; le visage et le nom restent au-dessus. Pendant une partie,
  le nom de l’adversaire n’est pas un lien : un pouce qui glisse ferait quitter l’échiquier.
- **La fiche de l’adversaire** (`templates/online/_player_sheet.html.twig`, `player_sheet_controller.ts`) : toucher
  son côté du bandeau l’ouvre par-dessus la partie. Le classement de la cadence jouée en grand, les autres à côté,
  puis voir son profil, signaler, bloquer. Dessinée par le serveur, dans un cadre Turbo.
- **Lichess ou Chess.com** (`templates/_ui/platform_picker.html.twig`) : deux monogrammes à nous (« Li », « Cc »),
  pas les logos des sites, dont l’usage n’est pas clairement ouvert aux applications. Lichess par défaut, choix
  retenu d’une page à l’autre (`App\Settings\Habits`) ; avec un seul compte relié, rien ne s’affiche.
- **La cadence** (`templates/_ui/time_picker.html.twig`) : une rangée de familles avec leur signe, puis seulement les
  durées de la famille choisie. Choisir une famille choisit déjà sa durée habituelle ; la dernière cadence jouée
  revient la fois suivante. Les familles servent aussi seules, pour choisir une cadence à regarder (profil, filtres).

## Les coachs

Le joueur choisit son coach à l’inscription, puis quand il veut dans *Réglages → Thème*
(`App\Settings\Settings::COACHES`). Un visiteur (portail, invitation) voit Michel. Les deux disent la même chose, au même
moment, avec les mêmes dessins sur l’échiquier et les mêmes leçons dans le même ordre : seuls les mots et le visage
changent. **L’un des deux n’apparaît jamais chez un joueur qui a choisi l’autre**, sauf dans le choix lui-même et dans
l’annonce de l’accueil, faite une fois à ceux qui étaient là avant Véra (`templates/home/_meet_vera.html.twig`).

- **Michel** (`templates/_ui/michel.html.twig`) : casquette de tweed, moustache blanche en guidon, sourcils broussailleux,
  lunettes rondes, gilet sauge et nœud papillon terre cuite.
- **Véra** (`templates/_ui/vera.html.twig`) : chignon auburn tenu par un crayon, mèche argentée, deux pions terre cuite en
  boucles d’oreilles, veste prune sur un chemisier crème.

Ils sont dessinés en SVG, de la même main : des aplats à deux tons, sans contour (sauf les lunettes de Michel). Partout
(l’accueil, les pages, le dock des écrans de jeu, les fins de partie), le coach apparaît de la même façon : son buste
hors de toute vignette, sur un halo terre cuite, à la taille qu’il a dans le bilan (120 px), sa bulle montant de ses
épaules au haut de sa tête. Sous lui, l’échiquier se tient toujours au même écart (20 px), au lieu de chercher le milieu
de l’écran. Six humeurs (`data-mood`), chacune avec ses yeux, ses sourcils, sa bouche et la pose de sa tête : `neutral`, `happy` (yeux plissés), `think` (tête penchée, un sourcil levé, trois petites bulles), `wow`
(yeux ronds, bouche en O, éclats soleil), `oops` (yeux en « > < », goutte de sueur), `cheer` (rire, étoiles).
Il respire, cligne des yeux, sa moustache et sa bouche bougent quand il parle ; il hoche la tête à chaque
humeur, sautille de joie (`cheer`) et secoue la tête quand ça rate (`oops`). Véra a les mêmes humeurs et les mêmes
gestes, et ses boucles d’oreilles se balancent.

- **La voix de Michel** : il rassure et raconte. Il tutoie, phrases courtes, chaleureux, jamais méchant, un peu vieille
  France (« disait mon vieux maître »).
- **La voix de Véra** : elle questionne et défie. La question d’abord, puis la réponse (« Qui défend ce fou ? Son cavalier
  f6, et lui seul. ») ; sa question à elle : « Que veut-il ? ». Un compliment est sobre (« Tu as pris au bon moment »),
  jamais de point d’exclamation, jamais de moquerie, et jamais une question sans que la réponse vienne, d’elle ou du joueur.
- **Écrire une phrase**, c’est l’écrire dans les deux voix, côte à côte. Dans un gabarit ou un service :
  `say('Michel', 'Véra')`. Dans le bilan (`assets/chess/domain/coach/`) : la même chose, ou une table `Each` qui ne
  compile pas s’il en manque une. Tous les jours : `assets/chess/domain/Michel.ts` et `Vera.ts`, les mêmes fonctions. Dans
  `content/` : le bloc `vera:`, à côté des mots de Michel. Les coups sont en gras. Des tests vérifient que chaque raison a
  ses mots dans les deux voix, que ce qu’elles affirment est vrai sur l’échiquier, et qu’aucun écran ne montre l’autre.
- **Varier une phrase** (`assets/chess/domain/coach/Variants.ts`) : les phrases qui reviennent d’une partie à l’autre
  ont trois tournures par voix. La première est celle d’origine, que les tests relisent sur l’échiquier ; les deux
  autres disent autant et pas plus : mêmes pièces, mêmes coups, même temps, un mot coloré là où il y en avait un.
  Changer une phrase d’origine demande de changer sa ligne ici, sinon elle ne varie plus. Le tirage dépend de la
  position : un bilan rouvert garde ses mots, et « Mes erreurs » dit la même erreur comme le bilan. Une tournure qui
  ajouterait une page à tourner est écartée (place estimée, à quelques cas près). La règle « À retenir » ne varie pas.
- **Où il parle** : consignes des problèmes, réactions dans le Rush, corrections dans « Mes erreurs » et les
  ouvertures, la leçon entière, le bilan et chaque coup de l’analyse. Sur l’accueil, il dit la chose la plus
  utile du moment, son bouton dessous (`src/Home/`), et donne un conseil quand on le touche.
- **Bulle** : feuille claire, texte encre (13:1 et plus sur chaque teinte), teintée en sauge (réussite), corail
  (erreur) ou soleil. Sur les écrans et dans les dialogues, elle a une **hauteur fixe** (3 lignes, 4 pour une
  leçon, plus une ligne de titre si besoin) : une réplique trop longue descend d’abord dans la place libre
  sous la bulle, jamais sur l’échiquier (son ombre est courte, 6 px au plus, pour ne pas y tomber) ; au-dessus
  du bilan, qui se décale d’autant, elle peut gagner quelques lignes. Ensuite seulement elle passe à 14 puis
  13 px, puis montre « … » et s’ouvre d’un toucher par-dessus l’échiquier. Dans les problèmes, les leçons et
  les parties, les mots s’écrivent un à un, mais tout le texte est posé dès le départ (les mots non dits sont
  seulement transparents) : rien ne bouge. Dans l’analyse (bilan, coup par coup), on lit : ses mots sont là
  tout de suite, avec l’échiquier. Dans « Revue », la bulle ne grandit pas : ce qui n’y tient pas va à la page
  suivante, coupé entre deux phrases, ou après une virgule quand une phrase est trop longue à elle seule.
- **Ordre des retours** : la case et le son tout de suite, Michel 120 ms après (`REACTION_DELAY`), la récompense
  (confettis, XP) vers 450 ms.
- Les noms de joueurs viennent des pseudos : ils sont échappés avant d’entrer dans ses bulles.

## Mouvement

Apparitions en « pop » (380 ms, léger rebond) et feuilles qui montent (520 ms). Les gains d’XP flottent au centre,
les badges et niveaux s’affichent dans une carte de célébration. Sons courts synthétisés (Web Audio), vibrations
dans l’application native, y compris dans les menus (onglets, choix, interrupteurs).

**Un coup joué** (`assets/chess/ui/MoveEffects.ts`) laisse une traînée brève de la couleur de la pièce ; la pièce
prise grandit un peu en s’effaçant. Sur tous les échiquiers, en moins de 250 ms, avec `transform` et `opacity`
seulement : le coup suivant n’attend jamais. Pas de traînée pour une pièce posée à la main. Rien si l’animation est
coupée dans les réglages, ou si le téléphone demande moins de mouvement.

**Tirer pour rafraîchir** (`assets/chess/ui/PullToRefresh.ts`) : un pion descend avec le doigt en se balançant ;
assez bas, la casquette de Michel (ou le chignon de Véra) lui tombe sur la tête (on peut lâcher) et il oscille pendant que la page se met
à jour. Seulement en haut des pages qui peuvent être en retard (bloc Twig `fresh`), jamais sur un écran de jeu.
Aucune **barre de défilement** nulle part (`theme.css`).

Tout est défini dans `assets/styles/app.css` (jetons `@theme` et couche `components`).
- **Les graphiques** : la courbe (`templates/_ui/chart.html.twig`) et les colonnes de résultats
  (`templates/_ui/results_chart.html.twig`), dessinées par le serveur en SVG, lues au doigt ou à la souris par
  `chart_controller.ts` (un trait et une bulle), et doublées d’une table pour les lecteurs d’écran. Une seule échelle,
  des repères ronds, pas de chiffre sur chaque point. La courbe est terre cuite.
- **Victoires, nulles, défaites** (`templates/_ui/record.html.twig`) : toujours dans cet ordre et ces couleurs (sauge
  clair, gris chaud, rouge des gaffes), avec leur nombre et leur nom : jamais la couleur seule.
- **Le réglage pas à pas** (`.stepper`) : une valeur entre − et +, pour un choix ordonné de quelques crans.
