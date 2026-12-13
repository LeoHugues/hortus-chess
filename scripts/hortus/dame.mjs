// La dame du jeu Hortus, blanche et noire : node scripts/hortus/dame.mjs [dossier]
// (par défaut public/pieces/hortus). La couronne de la première version du jeu, inchangée — quatre branches en
// coin, larges au creux, chacune coiffée d'une perle, sur une coupe qui part du pied — posée sur le pied de la tour.
// Elle est gonflée de la moitié du contour : l'ancien dessin peignait le contour hors de la forme, celui-ci le
// centre sur le bord. Contour 2,8 ; chaque branche a son ombre (flanc droit) et son reflet (flanc gauche), qui
// suivent le contour (geo.mjs) ; l'ombre du flanc droit de la coupe s'élargit en s'arrondissant vers le pied ;
// les perles ont l'ombre en croissant. Pas de liseré sur la pièce noire.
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

// La couronne, dans le sens horaire (viewBox 100 × 100, ligne de base à 90) : le flanc gauche monte du pied à la
// première branche, puis chaque creux descend et remonte vers la branche suivante, et le flanc droit redescend.
const TIPS = [[21, 31], [38, 24], [62, 24], [79, 31]];
const VALLEYS = [51.2, 47.2, 51.2];
const HALF = 4.8; // demi-largeur du bout de chaque branche, sous la perle
const BOTTOM = [31.3, 68.7, 80]; // la coupe entre dans le pied
const LEFT_FLANK = 'C27.3 68 19.3 50 16.2 33';
const RIGHT_FLANK = 'C80.7 50 72.7 68 68.7 80';
const DOWN = [], UP = []; // les flancs droits (à l'ombre) et gauches (dans la lumière) des branches
const start = (i) => [TIPS[i][0] + HALF, TIPS[i][1] + (i === TIPS.length - 1 ? 2 : 1)];
let crown = `M${BOTTOM[0]} ${BOTTOM[2]}` + LEFT_FLANK + `L${f(start(0)[0])} ${f(start(0)[1])}`;
for (let i = 1; i < TIPS.length; i++) {
    const [px, py] = TIPS[i - 1], [x, y] = TIPS[i], mx = (px + x) / 2, v = VALLEYS[i - 1];
    const [sx, sy] = start(i - 1);
    const down = `C${f(px + HALF + 1.5)} ${f(py + 12)} ${f(mx - 1.6)} ${f(v - 1)} ${f(mx)} ${v}`;
    const up = `C${f(mx + 1.6)} ${f(v - 1)} ${f(x - HALF - 1.5)} ${f(y + 12)} ${f(x - HALF)} ${f(y + 1)}`;
    DOWN.push(`M${f(sx)} ${f(sy)}` + down);
    UP.push(`M${f(mx)} ${v}` + up);
    crown += down + up + `L${f(start(i)[0])} ${f(start(i)[1])}`;
}
const CROWN = crown + RIGHT_FLANK + 'Z';
const PEARL_R = 6.6;
const PEARLS = TIPS.map(([x, y]) => [x, y - 2.5, PEARL_R]);
const circle = ([cx, cy, r]) => `M${f(cx - r)} ${f(cy)}A${r} ${r} 0 1 1 ${f(cx + r)} ${f(cy)}A${r} ${r} 0 1 1 ${f(cx - r)} ${f(cy)}Z`;
const FOOT = 'M20.6 85C20.6 79.3 24.4 76.6 31.5 76.3Q50 75.4 68.5 76.3C75.6 76.6 79.4 79.3 79.4 85L79.6 87.4Q79.8 90 77.2 90L22.8 90Q20.2 90 20.4 87.4Z';

const [rx, ry] = start(TIPS.length - 1);
const PARTS = [
    ['couronne', CROWN, [
        ...DOWN.map((g) => ribbon(g, -1.6, (t) => 3.6 * (1 - smooth(0.55, 1, t)))), // le flanc droit de chaque branche
        ribbon(`M${f(rx)} ${f(ry)}` + RIGHT_FLANK, -1.6, (t) => 3.2 + 10.5 * smooth(0.3, 1, t) ** 1.4, 240, 8), // le flanc droit de la coupe : l'ombre s'élargit et s'arrondit en arrivant au pied
        'M20 70.6Q50 77.4 80 70.6L80 82L20 82Z', // le bas de la coupe
    ]],
    ...PEARLS.map((p, i) => [`perle ${i + 1}`, circle(p), null]),
    ['socle', FOOT, ['M71.6 70C75 77 75.4 84 72.6 95L95 95L95 70Z', 'M10 86.2Q50 88.6 90 86.2L90 96L10 96Z']],
];
const lit = ([x, y, r]) => circle([x - 1.4, y - 1.4, r]); // la perle : ombre en croissant, en bas à droite

const SHINES = [
    ribbon(`M${BOTTOM[0]} ${BOTTOM[2]}` + LEFT_FLANK, GAP, (t) => GAP + 2.2 * taper(span(t, 0.2, 0.9), 0.5, 0.6), 200, 3), // flanc gauche de la coupe
    ...UP.map((g) => ribbon(g, GAP, (t) => GAP + 1.2 * taper(span(t, 0.3, 0.86)))), // le flanc gauche de chaque branche
    ...PEARLS.map(([x, y]) => circle([x - 1.8, y - 1.8, 0.9])), // les perles
    'M25 84.6C26.4 81.9 29.4 80.9 33.9 80.6Q50.4 79.9 66.9 80.6C68.4 80.7 68.4 81.7 66.9 81.7Q50.4 81.2 34 82C30.2 82.2 27.8 83.1 26.4 85C25.8 85.8 24.6 85.4 25 84.6Z', // pied
];

for (const [color, p] of Object.entries(PALETTE)) {
    const defs = PARTS.map(([label, d], i) => `    <path id="p${i}" d="${d}"/><!-- ${label} -->\n    <clipPath id="c${i}"><use href="#p${i}"/></clipPath>`).join('\n');
    const parts = PARTS.map(([label, , shades], i) => `    <!-- ${label} -->
    <g clip-path="url(#c${i})" stroke="none">
      <use href="#p${i}" fill="${shades ? p.fill : p.shade}"/>
${shades ? shades.map((d) => `      <path d="${d}" fill="${p.shade}"/>`).join('\n') : `      <path d="${lit(PEARLS[i - 1])}" fill="${p.fill}"/>`}
    </g>
    <use href="#p${i}" fill="none"/>`).join('\n');
    writeFileSync(join(out, `${color}Q.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <!-- Hortus · dame ${p.name === 'blanc' ? 'blanche' : 'noire'}. Jeu original de Hortus Chess, même licence que l’application. -->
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
console.log(`Dames écrites dans ${out}`);
