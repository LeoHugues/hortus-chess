// Le cavalier du jeu Hortus, un loup, blanc et noir : node scripts/hortus/loup.mjs [dossier] [angle]
// (par défaut public/pieces/hortus, 8°). La tête est le tracé d'origine du loup (× 4), pivotée d'un bloc vers la
// posture du cavalier de référence : museau qui déborde du socle, encolure en diagonale. Le pied est celui de
// la tour. Ombres et reflets sont des rubans parallèles au contour (geo.mjs).
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ribbon, taper, ease, f } from './geo.mjs';
import { PALETTE } from './palette.mjs';
import { wolfHead } from './tete-loup.mjs';

const out = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'pieces', 'hortus');
const ANGLE = +(process.argv[3] ?? 8);
mkdirSync(out, { recursive: true });

const smooth = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
const span = (t, a, b) => (t - a) / (b - a);
const GAP = 1.9;

const { R, JAW, CHIN, SNOUT, BROW, MANE, EYE, NECK, BACK, HEAD } = wolfHead(ANGLE);
const FOOT = 'M20.6 85C20.6 79.3 24.4 76.6 31.5 76.3Q50 75.4 68.5 76.3C75.6 76.6 79.4 79.3 79.4 85L79.6 87.4Q79.8 90 77.2 90L22.8 90Q20.2 90 20.4 87.4Z';

const SHADES = [
    // dos : ruban parallèle au contour, de la pointe de l'oreille au socle, qui suit chaque mèche
    ribbon(R('M45.04 8' + MANE) + BACK, -1.6, (t) => 1.4 * ease(t, 0.04) + 4.4 * smooth(0.1, 0.3, t), 300, 9),
    // dessous de la mâchoire
    ribbon(R('M46.98 56.75' + JAW + CHIN), -1.6, (t) => 2.6 * taper(t, 0.5, 0.9), 120),
];
const FOOT_SHADES = ['M71.6 70C75 77 75.4 84 72.6 95L95 95L95 70Z', 'M10 86.2Q50 88.6 90 86.2L90 96L10 96Z'];
const SHINES = [
    ribbon(R('M26.1 37.84' + BROW), 2.3, (t) => 2.3 + 1.9 * taper(span(t, 0.12, 0.86), 0.6, 0.7), 80, 3), // front et oreille
    ribbon(R('M17.38 58.22' + SNOUT), 2.1, (t) => 2.1 + 1.5 * taper(span(t, 0.08, 0.6)), 80, 3), // chanfrein
    ribbon(NECK, GAP, (t) => GAP + 1.6 * taper(span(t, 0.27, 0.8))), // encolure
    'M25 84.6C26.4 81.9 29.4 80.9 33.9 80.6Q50.4 79.9 66.9 80.6C68.4 80.7 68.4 81.7 66.9 81.7Q50.4 81.2 34 82C30.2 82.2 27.8 83.1 26.4 85C25.8 85.8 24.6 85.4 25 84.6Z', // pied
];

for (const [color, p] of Object.entries(PALETTE)) {
    writeFileSync(join(out, `${color}N.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <!-- Hortus · cavalier ${p.name} (un loup). Jeu original de Hortus Chess, même licence que l’application. -->
  <defs>
    <path id="p0" d="${HEAD}"/><!-- tête et encolure -->
    <clipPath id="c0"><use href="#p0"/></clipPath>
    <path id="p1" d="${FOOT}"/><!-- socle -->
    <clipPath id="c1"><use href="#p1"/></clipPath>
  </defs>
  <g stroke="${p.stroke}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round">
    <!-- tête et encolure : ombres qui suivent le contour, puis contour -->
    <g clip-path="url(#c0)" stroke="none">
      <use href="#p0" fill="${p.fill}"/>
${SHADES.map((d) => `      <path d="${d}" fill="${p.shade}"/>`).join('\n')}
    </g>
    <use href="#p0" fill="none"/>
    <!-- socle -->
    <g clip-path="url(#c1)" stroke="none">
      <use href="#p1" fill="${p.fill}"/>
${FOOT_SHADES.map((d) => `      <path d="${d}" fill="${p.shade}"/>`).join('\n')}
    </g>
    <use href="#p1" fill="none"/>
  </g>
  <!-- reflets -->
  <g fill="${p.shine}">
${SHINES.map((d) => `    <path d="${d}"/>`).join('\n')}
  </g>
  <!-- œil -->
  <path d="${R(EYE)}" fill="${p.eye}"/>
</svg>
`);
}
console.log(`Cavaliers écrits dans ${out}`);
