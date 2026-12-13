// Le pion du jeu Hortus, blanc et noir : node scripts/hortus/pion.mjs [dossier]
// (par défaut public/pieces/hortus). D'un seul bloc, relevé sur le pion de référence : une tête ronde, un col
// souple qui se pince dessous, puis un corps qui s'évase en cloche jusqu'à sa base — sans le pied des grandes
// pièces. Contour 2,8, ombres et reflets arrondis qui suivent le contour (geo.mjs), pas de liseré sur la pièce
// noire.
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

// La silhouette, dans le sens horaire (viewBox 100 × 100, ligne de base à 90), relevée sur la référence puis
// élargie (SX) et allongée (SY) depuis le milieu de la base. Le pion n'a pas le pied des grandes pièces : son
// corps s'évase lui-même jusqu'à la base, au bord arrondi.
const SX = 1.16, SY = 1.03;
const g = (d) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${f(50 + (x - 50) * SX)} ${f(90 - (90 - y) * SY)}`);
const HEAD_RIGHT = g('C56.4 22.2 61.6 27.4 61.6 33.8C61.6 37.6 59.8 40.4 57.4 42'); // la tête, jusqu'au cou
// Le col n'est pas symétrique : il naît en pente douce du cou, s'arrondit plus bas, et rentre vite, en se
// pinçant plus serré que le cou.
const COLLAR_RIGHT = g('C60.8 43.6 63.8 46.8 63.8 50.6C63.8 52.8 60.2 54.2 56.8 55.4');
const BODY_RIGHT = g('C58.8 60.6 62.6 65 66.6 69.2C70.6 73.6 73.4 79 74.2 84.4C74.6 87 74.8 89.6 72.4 89.6'); // le corps, en cloche, jusqu'à la base
const BASE = g('L27.6 89.6');
const BODY_LEFT = g('C25.2 89.6 25.4 87 25.8 84.4C26.6 79 29.4 73.6 33.4 69.2C37.4 65 41.2 60.6 43.2 55.4');
const COLLAR_LEFT = g('C39.8 54.2 36.2 52.8 36.2 50.6C36.2 46.8 39.2 43.6 42.6 42');
const HEAD_LEFT = g('C40.2 40.4 38.4 37.6 38.4 33.8C38.4 27.4 43.6 22.2 50 22.2');
const BODY = g('M50 22.2') + HEAD_RIGHT + COLLAR_RIGHT + BODY_RIGHT + BASE + BODY_LEFT + COLLAR_LEFT + HEAD_LEFT + 'Z';

const PARTS = [
    ['corps', BODY, [
        ribbon(g('M50 22.2') + HEAD_RIGHT, -1.6, (t) => 3.6 * smooth(0.05, 0.55, t) * (1 - 0.35 * smooth(0.8, 1, t))), // la tête : un croissant en bas à droite
        ribbon(g('M57.4 42') + COLLAR_RIGHT, -1.6, (t) => 2.8 * taper(span(t, -0.1, 1.1), 0.55, 0.3)), // le col
        g('M40 55Q50 59 60 55Q50 62.4 40 55Z'), // sous le col, l'ombre qu'il porte sur le corps
        ribbon(g('M56.8 55.4') + BODY_RIGHT, -1.6, (t) => 2.4 + 9.6 * smooth(0.15, 0.85, t) ** 1.3, 240, 6), // le flanc droit : l'ombre s'élargit et s'arrondit vers la base
        'M10 85.6Q50 88.6 90 85.6L90 96L10 96Z', // l'assise
    ]],
];

const SHINES = [
    ribbon(g('M42.6 42') + HEAD_LEFT + g('C53 22.2 55.6 23.4 57.4 25.4'), GAP, (t) => GAP + 2.2 * taper(span(t, 0.2, 0.92), 0.5, 0.6)), // la tête
    ribbon(g('M43.2 55.4') + COLLAR_LEFT, GAP, (t) => GAP + 1.1 * taper(span(t, 0.12, 0.8))), // le col
    ribbon(g('M27.6 89.6') + BODY_LEFT, GAP, (t) => GAP + 2.2 * taper(span(t, 0.14, 0.86), 0.5, 0.6)), // le corps
    g('M28.8 83.6C30.4 81.6 33.4 80.8 37.6 80.6Q50 80.2 62.4 80.6C63.8 80.7 63.8 81.7 62.4 81.7Q50 81.4 37.8 81.8C34.4 82 32 82.6 30.2 84.2C29.4 84.9 28.2 84.3 28.8 83.6Z'), // un reflet au bas du corps
];

for (const [color, p] of Object.entries(PALETTE)) {
    const defs = PARTS.map(([label, d], i) => `    <path id="p${i}" d="${d}"/><!-- ${label} -->\n    <clipPath id="c${i}"><use href="#p${i}"/></clipPath>`).join('\n');
    const parts = PARTS.map(([label, , shades], i) => `    <!-- ${label} -->
    <g clip-path="url(#c${i})" stroke="none">
      <use href="#p${i}" fill="${p.fill}"/>
${shades.map((d) => `      <path d="${d}" fill="${p.shade}"/>`).join('\n')}
    </g>
    <use href="#p${i}" fill="none"/>`).join('\n');
    writeFileSync(join(out, `${color}P.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <!-- Hortus · pion ${p.name}. Jeu original de Hortus Chess, même licence que l’application. -->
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
console.log(`Pions écrits dans ${out}`);
