// Le fou du jeu Hortus, blanc et noir : node scripts/hortus/fou.mjs [dossier]
// (par défaut public/pieces/hortus). La mitre du fou de la première version, rapprochée du fou de référence :
// une tête ronde fondue dans la mitre (plus de boule à part), une entaille profonde, presque verticale, qui descend
// du sommet jusqu'au milieu de la pièce, une pointe à droite plus basse que la tête, un tronc qui se resserre avant
// le pied de la tour. Contour 2,8, ombres et reflets arrondis qui suivent le contour (geo.mjs) ; l'entaille a les
// siens. Pas de liseré sur la pièce noire.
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

// La silhouette, dans le sens horaire (viewBox 100 × 100, ligne de base à 90), relevée sur le fou de référence.
const HEAD_RIGHT = 'C53.4 9.4 56.2 12.2 56.2 16.2C56.2 19.6 54.4 22.4 52.8 25.6'; // la tête, côté droit
const CUT_LEFT = 'C50.6 29.6 47.8 35 47.2 41C46.8 45 46.8 48 47 50.8'; // l'entaille, paroi gauche
const CUT_END = 'A3.1 3.1 0 0 0 53.2 50.8'; // fond arrondi
const CUT_RIGHT = 'C53 46 53.4 42 54.4 38C55.4 33 57 29.2 59.2 27'; // paroi droite, jusqu'à la pointe
const TIP = 'C60.2 25.6 61.6 25.6 62.4 27'; // la pointe
const FLANK_RIGHT = 'C65.6 31 70.6 38 72 45C73.2 51 72.8 56 71.4 61C70 65.8 67.6 69 66.8 72C66.2 75 70 77.6 74 79.5';
const FLANK_LEFT = 'C30 77.6 33.8 75 33.2 72C32.6 69 29.4 65.8 28 61C26.6 56 26.8 49 28.2 43.4C30 36 34.4 29.6 39.4 24.4C41.6 22 43 19.6 43 16.4';
const HEAD_LEFT = 'C43 12.2 45.8 9.4 49.6 9.4';
const BODY = 'M49.6 9.4' + HEAD_RIGHT + CUT_LEFT + CUT_END + CUT_RIGHT + TIP + FLANK_RIGHT + 'L26 79.5' + FLANK_LEFT + HEAD_LEFT + 'Z';
const FOOT = 'M20.6 85C20.6 79.3 24.4 76.6 31.5 76.3Q50 75.4 68.5 76.3C75.6 76.6 79.4 79.3 79.4 85L79.6 87.4Q79.8 90 77.2 90L22.8 90Q20.2 90 20.4 87.4Z';

const PARTS = [
    ['corps', BODY, [
        ribbon('M49.6 9.4' + HEAD_RIGHT, -1.6, (t) => 2.6 * smooth(0, 0.45, t)), // la tête, côté droit
        ribbon('M52.8 25.6' + CUT_LEFT, -1.6, (t) => 2.6 + 1.2 * smooth(0.3, 1, t)), // la paroi gauche de l'entaille, à l'ombre
        ribbon('M62.4 27' + FLANK_RIGHT, -1.6, (t) => 3 + 9 * smooth(0.25, 0.92, t), 240, 4), // flanc droit, l'ombre gagne vers le bas du tronc
        'M20 70.6Q50 77.4 80 70.6L80 82L20 82Z', // le bas du tronc, sous la taille
    ]],
    ['socle', FOOT, ['M71.6 70C75 77 75.4 84 72.6 95L95 95L95 70Z', 'M10 86.2Q50 88.6 90 86.2L90 96L10 96Z']],
];

const SHINES = [
    ribbon('M26 79.5' + FLANK_LEFT, GAP, (t) => GAP + 2.4 * taper(span(t, 0.24, 0.98), 0.5, 0.7), 240, 3), // flanc gauche
    ribbon('M43 16.4' + HEAD_LEFT + 'C51 9.4 53.6 10.6 54.6 12.4', GAP, (t) => GAP + 1.5 * taper(span(t, 0.08, 0.7))), // la tête
    ribbon('M53.2 50.8' + CUT_RIGHT, GAP, (t) => GAP + 1.3 * taper(span(t, 0.12, 0.88))), // la paroi droite de l'entaille, dans la lumière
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
    writeFileSync(join(out, `${color}B.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <!-- Hortus · fou ${p.name}. Jeu original de Hortus Chess, même licence que l’application. -->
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
console.log(`Fous écrits dans ${out}`);
