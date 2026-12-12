# Jeux de pièces

`hortus` est le jeu de la maison, dessiné pour Hortus Chess. Les autres sont repris du dépôt de Lichess
(`public/piece/`, https://github.com/lichess-org/lila), avec les licences indiquées par son fichier `COPYING.md`. Seuls des jeux compatibles avec la GPL de Hortus Chess sont gardés
(pas de licence « non commerciale »).

| Dossier | Nom dans l’app | Auteur | Licence |
|---|---|---|---|
| `hortus` | Hortus | Hortus Chess (dessin original du projet) | celle de l’application |
| `cburnett` | Classique | Colin M.L. Burnett | GPLv2+ |
| `merida` | Mérida | Armando Hernandez Marroquin | GPLv2+ |
| `chessnut` | Chessnut | Alexis Luengas | Apache 2.0 |
| `fantasy` | Fantaisie | Maurizio Monge | MIT |
| `celtic` | Celtique | Maurizio Monge | MIT |
| `spatial` | Spatial | Maurizio Monge | MIT |
| `mpchess` | Gravure | Maxime Chupin | GPLv3+ |
| `papercut` | Papier découpé | Nikolay Anzarov | CC BY 4.0 |
| `firi` | Firi | James Faure | CC BY 4.0 |
| `totoy` | Totoy | Kosal Sen | CC BY 4.0 |
| `kiwen-suwi` | Kiwen | neverRare | CC BY 4.0 |
| `rhosgfx` | Rhos | RhosGFX | CC0 1.0 |

Après l’ajout d’un jeu (un dossier, douze fichiers `wK.svg` … `bP.svg`) : `node scripts/build-piece-css.mjs`,
puis l’ajouter à `App\Settings\Settings::PIECES`.
