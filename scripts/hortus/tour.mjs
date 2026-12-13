// La tour du jeu Hortus, blanche et noire : node scripts/hortus/tour.mjs [dossier]
// (par défaut public/pieces/hortus). Silhouette fine, couronne aux créneaux arrondis, pied bombé ;
// ombres courbes à droite, reflets à gauche, contour de 2,8, pas de liseré sur la pièce noire.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'pieces', 'hortus');
mkdirSync(out, { recursive: true });

// Silhouettes (viewBox 100 × 100, ligne de base à 90).
const BODY = 'M35.6 37C35.2 50 34.2 60 33 67C32 72.5 29.3 76.5 25 79.5L75 79.5C70.7 76.5 68 72.5 67 67C65.8 60 64.8 50 64.4 37Z';
const CROWN =
    'M28 31.5L27.3 21Q27 17 31 17L34.8 17Q38.5 17 38.5 20.7L38.5 22.4A3.25 3.25 0 0 0 45 22.4L45 20.6Q45 17 48.6 17L51.4 17Q55 17 55 20.6L55 22.4A3.25 3.25 0 0 0 61.5 22.4L61.5 20.7Q61.5 17 65.2 17L69 17Q73 17 72.7 21L72 31.5C71.7 36.5 68.5 40 64 41.2Q50 38.4 36 41.2C31.5 40 28.3 36.5 28 31.5Z';
const FOOT = 'M20.6 85C20.6 79.3 24.4 76.6 31.5 76.3Q50 75.4 68.5 76.3C75.6 76.6 79.4 79.3 79.4 85L79.6 87.4Q79.8 90 77.2 90L22.8 90Q20.2 90 20.4 87.4Z';

// Ombres (découpées par la pièce) : bords intérieurs courbes, lumière en haut à gauche.
const SHADE = {
    body: [
        'M58.2 34C57.6 48 57.4 60 59 68.5C60.2 74 63 77.5 67 81L95 81L95 34Z', // flanc droit
        'M20 44.6Q50 39.4 80 44.6L80 30L20 30Z', // sous la couronne
    ],
    crown: [
        'M65.6 12C67 22 66.8 32 62 44L95 44L95 12Z', // flanc droit
        'M20 39.4Q50 33 80 39.4L80 50L20 50Z', // dessous arrondi
    ],
    foot: [
        'M71.6 70C75 77 75.4 84 72.6 95L95 95L95 70Z', // flanc droit
        'M10 86.2Q50 88.6 90 86.2L90 96L10 96Z', // assise
    ],
};

// Reflets : formes effilées à gauche de chaque volume.
// Décale un tracé en coordonnées absolues (M, L, C, Q uniquement).
const shift = (d, dx, dy) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${+(+x + dx).toFixed(2)} ${+(+y + dy).toFixed(2)}`);
const SHINE = [
    shift('M39.7 45.5C39.6 53 39 60.5 37.6 67.2C37.3 68.4 36.1 68.2 36.2 67C37.2 60 37.6 53 37.6 45.5C37.6 44.2 39.7 44.2 39.7 45.5Z', 2.4, 0), // corps
    shift('M32.2 21.2C33 19.9 35 19.7 35.9 20.4C36.3 20.8 35.9 21.5 35.3 21.5C34.4 21.4 33.6 21.7 32.9 22.2C32.4 22.6 31.8 21.8 32.2 21.2Z', 0.4, 1.3), // merlon gauche
    shift('M47.3 20.9C48 19.8 49.6 19.6 50.4 20.2C50.8 20.6 50.4 21.2 49.8 21.2C49.1 21.2 48.5 21.4 48 21.9C47.6 22.3 47 21.5 47.3 20.9Z', 0.4, 1.3), // merlon central
    shift('M62.6 20.9C63.3 19.8 64.9 19.6 65.7 20.2C66.1 20.6 65.7 21.2 65.1 21.2C64.4 21.2 63.8 21.4 63.3 21.9C62.9 22.3 62.3 21.5 62.6 20.9Z', 0.4, 1.3), // merlon droit
    shift('M31.6 26C31.8 29.8 32.5 32.8 34.6 35.2C35.2 35.9 34.4 36.6 33.7 36C31.2 33.8 30.2 30.4 30 26.1C30 25 31.5 25 31.6 26Z', 1.9, 0), // flanc de la couronne
    shift('M24.6 82.6C26 79.9 29 78.9 33.5 78.6Q50 77.9 66.5 78.6C68 78.7 68 79.7 66.5 79.7Q50 79.2 33.6 80C29.8 80.2 27.4 81.1 26 83C25.4 83.8 24.2 83.4 24.6 82.6Z', 0.4, 2), // pied
];

const PALETTE = {
    w: { name: 'blanc', fill: '#F6EAD4', shade: '#E0C9A3', shine: '#FFFFFF', stroke: '#2E1E14', rim: null },
    b: { name: 'noir', fill: '#2F251E', shade: '#221A15', shine: '#9C8670', stroke: '#140E0A', rim: null },
};

const PARTS = [
    ['body', 'corps', BODY],
    ['crown', 'couronne', CROWN],
    ['foot', 'socle', FOOT],
];

for (const [color, p] of Object.entries(PALETTE)) {
    const defs = PARTS.map(([id, label, d], i) => `    <path id="p${i}" d="${d}"/><!-- ${label} -->\n    <clipPath id="c${i}"><use href="#p${i}"/></clipPath>`).join('\n');
    const parts = PARTS.map(([id, label], i) => {
        const shades = SHADE[id].map((d) => `      <path d="${d}" fill="${p.shade}" stroke="none"/>`).join('\n');
        const rim = p.rim ? `\n      <use href="#p${i}" fill="none" stroke="${p.rim}" stroke-width="5.6"/>` : '';
        return `    <!-- ${label} : ombre arrondie à droite${p.rim ? ', liseré clair' : ''}, contour -->
    <g clip-path="url(#c${i})">
      <use href="#p${i}" fill="${p.fill}" stroke="none"/>
${shades}${rim}
    </g>
    <use href="#p${i}" fill="none"/>`;
    }).join('\n');
    const shine = SHINE.map((d) => `    <path d="${d}"/>`).join('\n');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <!-- Hortus · tour ${p.name}. Jeu original de Hortus Chess, même licence que l’application. -->
  <defs>
${defs}
  </defs>
  <g stroke="${p.stroke}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round">
${parts}
  </g>
  <!-- reflets arrondis -->
  <g fill="${p.shine}">
${shine}
  </g>
</svg>
`;
    writeFileSync(join(out, `${color}R.svg`), svg);
}
console.log(`Tours écrites dans ${out}`);
