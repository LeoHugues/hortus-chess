/**
 * Le jeu Hortus (public/pieces/hortus/*.svg) et le logo : node scripts/build-hortus-pieces.mjs
 *
 * Chaque pièce a son script dans scripts/hortus/ (roi, dame, tour, fou, loup, pion), qui écrit sa version blanche
 * et sa version noire ; logo.mjs écrit public/icon.svg et les icônes Android. Celui-ci les relance tous.
 * Les règles du dessin sont dans docs/direction-artistique.md.
 */
for (const name of ['roi', 'dame', 'tour', 'fou', 'loup', 'pion', 'vignettes', 'logo']) {
    await import(`./hortus/${name}.mjs`);
}
