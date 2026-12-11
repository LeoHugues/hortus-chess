# Direction artistique — thème « Base »

Le premier thème de Hortus Chess. Il reprend la structure des écrans des grandes applications d’échecs (onglets
en bas, cartes de raccourcis, échiquier pleine largeur) sans leur identité, et les formes et la typographie de Companero.

## Principes

- **Un fond brun chaud, des feuilles qui se soulèvent** : le fond `#1A1613`, les cartes (`.sheet`) `#24201C`
  en 22 px d’arrondi avec une ombre douce. Couleurs franches, sans dégradés.
- **Une seule action terre cuite par écran** : `.btn-primary` `#E8692C`, texte encre `#2E1E14`, ourlet intérieur.
  Le reste en boutons de feuille (`.btn-sheet`) ou fantômes.
- **Un échiquier en noyer**, dessiné sans image (`repeating-conic-gradient`) : clair `#EEDFC4`, foncé `#B5835A`.
  Quatre autres bois au choix (sauge, ardoise, sable, terre cuite). Coordonnées dans la couleur de la case opposée.
- **Des arches** : chaque vignette (bots, leçons, badges, raccourcis) est une pièce dans une arche colorée,
  comme les cartes de tâches de Companero. Six tons : sauge, lilas, terre, soleil, corail, sable.
- **Typographie** : Bricolage Grotesque, 500 par défaut, 700–800 pour les titres et les chiffres.
  Étiquettes en capitales espacées (`.label`). Nombres à la française (espace fine insécable).
- **Notation française** : R, D, T, F, C dans toutes les listes de coups.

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

## Mouvement

Apparitions en « pop » (380 ms, léger rebond) et feuilles qui montent (520 ms). Les gains d’XP flottent au centre,
les badges et niveaux s’affichent dans une carte de célébration. Sons courts synthétisés (Web Audio), vibrations
dans l’application native.

Tout est défini dans `assets/styles/app.css` (jetons `@theme` et couche `components`).
