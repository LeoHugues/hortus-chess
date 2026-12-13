// Le roi du jeu Hortus, blanc et noir : node scripts/hortus/roi.mjs [dossier]
// (par défaut public/pieces/hortus). Le roi de la première version du jeu — deux lobes ronds percés chacun d'un
// jour en goutte, sous une croix aux bras évasés — mais d'une seule pièce : la couronne, le fût et la croix ne font
// plus qu'une silhouette, sans trait au milieu. Gonflé de la moitié du contour (l'ancien dessin le peignait hors de
// la forme), posé sur le pied de la tour. Contour 2,8, ombres et reflets arrondis qui suivent le contour (geo.mjs),
// pas de liseré sur la pièce noire.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ribbon, taper, f } from './geo.mjs';
import { PALETTE } from './palette.mjs';

const out = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'pieces', 'hortus');
mkdirSync(out, { recursive: true });

const smooth = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
const span = (t, a, b) => (t - a) / (b - a);
const GAP = 1.9;
const mirror = (d) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${f(100 - x)} ${y}`);

// La silhouette, dans le sens horaire (viewBox 100 × 100, ligne de base à 90) : la croix, puis le lobe droit, le
// bas, le lobe gauche, et retour à la croix.
// La couronne est gonflée autour du milieu de sa base (GROW) : un roi aussi charpenté que la dame.
const GROW = 1.05;
const grow = (d) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${f(50 + (x - 50) * GROW)} ${f(80 - (80 - y) * GROW)}`);
const CROSS_TOP = 'M44.6 6.6H55.4Q54.4 10.2 54.2 13.8Q58.4 13.6 61.6 12.6V23.4Q58.4 22.4 54.2 22.2';
const STEM_RIGHT = 'Q54.4 28.6 ' + grow('54.8 33.4');
const LOBE_RIGHT = grow('C56.8 31 60.6 29.7 65 29.7C75.4 29.7 83.8 37.8 83.8 50.5C83.8 63 76.8 72 68.2 80');
const LOBE_LEFT = grow('C23.2 72 16.2 63 16.2 50.5C16.2 37.8 24.6 29.7 35 29.7C39.4 29.7 43.2 31 45.2 33.4');
const CROSS_LEFT = 'Q45.6 28.6 45.8 22.2Q41.6 22.4 38.4 23.4V12.6Q41.6 13.6 45.8 13.8Q45.6 10.2 44.6 6.6Z';
// Les jours, en goutte : ronds en haut, effilés vers le pied du fût. Tracés à rebours pour percer la silhouette.
// Réduits autour de leur centre (HOLE_SCALE) pour laisser plus de matière aux lobes.
const HOLE_SCALE = 0.8, HOLE_CENTER = [34, 48.5], HOLE_SHIFT = 1.8; // HOLE_SHIFT : rapproche les deux jours du milieu
const shrink = (d) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${f(HOLE_CENTER[0] + HOLE_SHIFT + (x - HOLE_CENTER[0]) * HOLE_SCALE)} ${f(HOLE_CENTER[1] + (y - HOLE_CENTER[1]) * HOLE_SCALE)}`);
const HOLE = grow(shrink('M33.5 38C28.8 38 25.6 41.8 25.6 46.5C25.6 54.6 36.6 58.6 39.4 61.5C40.6 56.5 41.6 52 41.6 47C41.6 42.2 38.6 38 33.5 38Z'));
const HOLE_RIGHT = mirror(grow(shrink('M33.5 38C38.6 38 41.6 42.2 41.6 47C41.6 52 40.6 56.5 39.4 61.5C36.6 58.6 25.6 54.6 25.6 46.5C25.6 41.8 28.8 38 33.5 38Z')));
const BODY = CROSS_TOP + STEM_RIGHT + LOBE_RIGHT + grow('L31.8 80') + LOBE_LEFT + CROSS_LEFT + HOLE + HOLE_RIGHT;
const FOOT = 'M20.6 85C20.6 79.3 24.4 76.6 31.5 76.3Q50 75.4 68.5 76.3C75.6 76.6 79.4 79.3 79.4 85L79.6 87.4Q79.8 90 77.2 90L22.8 90Q20.2 90 20.4 87.4Z';

const PARTS = [
    ['corps', BODY, [
        ribbon('M61.6 23.4Q58.4 22.4 54.2 22.2' + STEM_RIGHT, -1.6, (t) => 1.9 * smooth(0, 0.3, t)), // sous le bras droit, le long du montant
        ribbon('M55.4 6.6Q54.4 10.2 54.2 13.8', -1.6, () => 1.6), // le bras du haut, côté droit
        ribbon(grow('M54.8 33.4') + LOBE_RIGHT, -1.6, (t) => 2.4 + 10 * smooth(0.3, 1, t) ** 1.4, 260, 8), // flanc droit : l'ombre s'élargit et s'arrondit vers le pied
        'M20 70.6Q50 77.4 80 70.6L80 82L20 82Z', // le bas de la couronne
    ]],
    ['socle', FOOT, ['M71.6 70C75 77 75.4 84 72.6 95L95 95L95 70Z', 'M10 86.2Q50 88.6 90 86.2L90 96L10 96Z']],
];

const SHINES = [
    ribbon(grow('M31.8 80') + LOBE_LEFT, GAP, (t) => GAP + 2.4 * taper(span(t, 0.12, 0.82), 0.5, 0.7), 240, 3), // le lobe gauche
    ribbon(grow('M45.2 33.4') + CROSS_LEFT.replace(/Z$/, ''), GAP, (t) => GAP + 1.1 * taper(span(t, 0.05, 0.4))), // le montant de la croix
    ribbon(grow('M65 29.7C75.4 29.7 83.8 37.8 83.8 50.5'), GAP, (t) => GAP + 1.3 * taper(span(t, -0.05, 0.4))), // le haut du lobe droit
    'M25 84.6C26.4 81.9 29.4 80.9 33.9 80.6Q50.4 79.9 66.9 80.6C68.4 80.7 68.4 81.7 66.9 81.7Q50.4 81.2 34 82C30.2 82.2 27.8 83.1 26.4 85C25.8 85.8 24.6 85.4 25 84.6Z', // pied
];

for (const [color, p] of Object.entries(PALETTE)) {
    const defs = PARTS.map(([label, d], i) => `    <path id="p${i}" d="${d}"/><!-- ${label} -->\n    <clipPath id="c${i}"><use href="#p${i}"/></clipPath>`).join('\n');
    const parts = PARTS.map(([label, , shades], i) => `    <!-- ${label} -->
    <g clip-path="url(#c${i})" stroke="none">
      <use href="#p${i}" fill="${p.fill}"/>
${shades.map((d) => `      <path d="${d}" fill="${p.shade}"/>`).join('\n')}
    </g>
    <use href="#p${i}" fill="none"/>`).join('\n');
    writeFileSync(join(out, `${color}K.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <!-- Hortus · roi ${p.name}. Jeu original de Hortus Chess, même licence que l’application. -->
  <defs>
${defs}
  </defs>
  <g stroke="${p.stroke}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round">
${parts}
  </g>
  <!-- reflets -->
  <g fill="${p.shine}">
${SHINES.map((d) => `    <path d="${d}"/>`).join('\n')}
  </g>
</svg>
`);
}
console.log(`Rois écrits dans ${out}`);
