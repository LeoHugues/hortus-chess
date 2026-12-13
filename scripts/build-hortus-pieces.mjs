#!/usr/bin/env node
/**
 * Le jeu Hortus (public/pieces/hortus/*.svg), dessiné par ce script : node scripts/build-hortus-pieces.mjs
 *
 * Des pièces-têtes : les grandes pièces n'ont pas de corps, seulement leur tête (couronne, mitre, créneau, loup)
 * posée sur un pied, le même pour toutes. Le pion est une boule sur des épaules rondes. Toutes tiennent la même
 * place dans la case : même pied, même ligne de base (89), des têtes de largeurs voisines. Le cavalier est un
 * loup, celui du Pic Saint-Loup.
 *
 * Le dessin reste sobre : un seul contour, autour de la silhouette ; à l'intérieur, rien qu'une couture douce
 * entre la tête et son pied. Chaque volume a son modelé : la lumière vient d'en haut à gauche, l'ombre propre
 * tient le flanc droit. Les noirs sont d'un brun-gris moyen plutôt que noirs : ils se lisent sur les cases
 * sombres sans liseré.
 *
 * Le même script écrit le logo (public/icon.svg) : le loup blanc dans une arche terre cuite.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'pieces', 'hortus');

const COLORS = {
    w: { light: '#FFFBF3', shade: '#DCCDB8', line: '#3B2E25', seam: '#B8A48C', mark: '#3B2E25', name: 'blanc' },
    b: { light: '#5E534C', shade: '#433A34', line: '#1E1713', seam: '#2E2621', mark: '#EAD9BE', name: 'noir' },
};
/** Le contour, autour de la silhouette seulement (il est peint derrière les volumes, deux fois plus large). */
const OUTLINE = 2.6;
/** La couture entre deux volumes : fine et douce. */
const SEAM = 1.5;
/** L'ombre propre : le volume éclairé est décalé de tant vers le haut et la gauche. */
const SHADE = { x: -7, y: -2 };

const BASE_Y = 89;
const FOOT_TOP = 79;
const f = (n) => Number(n.toFixed(2));

/** Le pied, commun à toutes les pièces : une dalle large aux coins ronds, aux flancs à peine inclinés. */
function foot(width = 62) {
    const l = 50 - width / 2;
    const r = 50 + width / 2;
    const t = FOOT_TOP;
    const b = BASE_Y;
    return `M${f(l + 4.5)} ${t}H${f(r - 4.5)}Q${f(r - 1.6)} ${t} ${f(r - 1)} ${t + 2.6}L${f(r)} ${b - 3}Q${f(r + 0.3)} ${b} ${f(r - 2.8)} ${b}H${f(l + 2.8)}Q${f(l - 0.3)} ${b} ${f(l)} ${b - 3}L${f(l + 1)} ${t + 2.6}Q${f(l + 1.6)} ${t} ${f(l + 4.5)} ${t}Z`;
}

/** Un rectangle arrondi centré sur l'axe. */
function band(width, top, bottom, radius = Math.min(3, (bottom - top) / 2)) {
    const l = 50 - width / 2;
    const r = 50 + width / 2;
    const k = radius;
    return `M${f(l + k)} ${f(top)}H${f(r - k)}Q${f(r)} ${f(top)} ${f(r)} ${f(top + k)}V${f(bottom - k)}Q${f(r)} ${f(bottom)} ${f(r - k)} ${f(bottom)}H${f(l + k)}Q${f(l)} ${f(bottom)} ${f(l)} ${f(bottom - k)}V${f(top + k)}Q${f(l)} ${f(top)} ${f(l + k)} ${f(top)}Z`;
}

function circle(cx, cy, r) {
    return `M${f(cx - r)} ${f(cy)}A${r} ${r} 0 1 1 ${f(cx + r)} ${f(cy)}A${r} ${r} 0 1 1 ${f(cx - r)} ${f(cy)}Z`;
}

/** Une feuille (deux arcs) de A à B, large de tant en son milieu : le jour qui perce la mitre du fou. */
function leaf([ax, ay], [bx, by], width) {
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const len = Math.hypot(bx - ax, by - ay);
    const px = (-(by - ay) / len) * width;
    const py = ((bx - ax) / len) * width;
    return `M${f(ax)} ${f(ay)}Q${f(mx + px)} ${f(my + py)} ${f(bx)} ${f(by)}Q${f(mx - px)} ${f(my - py)} ${f(ax)} ${f(ay)}Z`;
}

/** Décale de dx un tracé fait de commandes absolues à paires de coordonnées (M, L, Q, C, Z). */
function shiftX(d, dx) {
    return d.replace(/([MLQC])([^MLQCZ]+)/g, (_, cmd, args) => {
        const n = args.trim().split(/[\s,]+/).map(Number);
        return cmd + n.map((v, i) => f(i % 2 === 0 ? v + dx : v)).join(' ');
    });
}

/**
 * Chaque pièce : ses volumes du fond vers l'avant (le pied en dernier), puis ses marques (l'œil et la gueule du
 * loup). `holes` : des jours percés dans le volume (règle evenodd).
 */
/** Le loup, décalé pour que sa masse (le cou et la crinière) tombe au milieu de la case. */
const WOLF_DX = -1.5;

const PIECES = {
    P: {
        name: 'pion',
        parts: [
            // Les épaules : un dôme large et rond.
            { d: 'M29 80C29 63 37.5 51 50 51C62.5 51 71 63 71 80Z' },
            { d: circle(50, 38.5, 13) },
            { d: foot(54) },
        ],
    },
    R: {
        name: 'tour',
        parts: [
            {
                // Trois merlons, deux créneaux ; le fût s'élargit doucement jusqu'au pied.
                d: 'M22 19.5Q22 16.5 25 16.5H32.5Q35 16.5 35 19V23H43V19Q43 16.5 45.5 16.5H54.5Q57 16.5 57 19V23H65V19Q65 16.5 67.5 16.5H75Q78 16.5 78 19.5V31.5Q78 35 74 36.5L71.5 37.5C70.5 51 70.5 66 72.5 80H27.5C29.5 66 29.5 51 28.5 37.5L26 36.5Q22 35 22 31.5Z',
            },
            { d: foot() },
        ],
        seams: ['M28.6 37.5H71.4'],
    },
    B: {
        name: 'fou',
        parts: [
            { d: band(38, 64, 80, 3) },
            {
                d: 'M50 17C62 22.5 75.5 36.5 75.5 51.5C75.5 63.5 64.5 70.5 50 70.5C35.5 70.5 24.5 63.5 24.5 51.5C24.5 36.5 38 22.5 50 17Z',
                hole: leaf([65, 29], [45.5, 50], 11),
            },
            { d: circle(50, 13.5, 5) },
            { d: foot() },
        ],
    },
    N: {
        name: 'loup',
        parts: [
            {
                // La tête et l'encolure : le museau long, une oreille dressée, la crinière en trois mèches.
                d: shiftX('M31 80C29.5 71 31.5 64 37 59.5C31 58.5 24 57 19 54.8C14.5 52.8 11.3 50 12.2 47.2C12.8 45 15 43.8 18.5 43.3C25.5 42.2 32 39.6 36.5 35C38.5 32.5 40 29 41.5 25.5L45.5 9.5Q46.5 7.5 48 9L57 23.5Q68 22 75.5 27.5Q71 29.5 68.5 33Q77 33.5 82.5 40Q77 41.5 74.5 45Q81 47 84.5 54.5Q79.5 55 77 58C77.5 66 76.5 73 76 80Z', WOLF_DX),
            },
            { d: foot() },
        ],
        marks: [
            { eye: [40 + WOLF_DX, 34] },
            { d: shiftX('M15.5 49C21 50.8 26.5 51.4 31 51Q32.6 50.8 33.4 49.4', WOLF_DX), width: 2 }, // la gueule
        ],
    },
    Q: {
        name: 'dame',
        parts: [
            { d: band(42, 64, 80, 3) },
            {
                // La couronne : cinq pointes sur une coupe large et basse.
                d: 'M24 31.5L34.5 42.5L37.5 26L45 38L50 22.5L55 38L62.5 26L65.5 42.5L76 31.5L71 62.5Q69 70.5 50 70.5Q31 70.5 29 62.5Z',
            },
            { d: circle(24, 29.5, 4.5), seamless: true },
            { d: circle(37.5, 24, 4.5), seamless: true },
            { d: circle(50, 20, 4.8), seamless: true },
            { d: circle(62.5, 24, 4.5), seamless: true },
            { d: circle(76, 29.5, 4.5), seamless: true },
            { d: foot() },
        ],
    },
    K: {
        name: 'roi',
        parts: [
            { d: band(42, 64, 80, 3) },
            {
                d: 'M46.5 31V22H40.5Q39 22 39 20.5V16.5Q39 15 40.5 15H46.5V9.5Q46.5 8 48 8H52Q53.5 8 53.5 9.5V15H59.5Q61 15 61 16.5V20.5Q61 22 59.5 22H53.5V31Z',
            },
            // La couronne : un coussin large, bombé, qui se resserre sur le pied.
            { d: 'M50 29C67 29 78.5 34.5 78.5 45C78.5 55 69.5 60 67 70.5H33C30.5 60 21.5 55 21.5 45C21.5 34.5 33 29 50 29Z' },
            { d: foot() },
        ],
    },
};

/** Un œil en amande, étiré vers le museau. */
function eye(x, y) {
    return `M${f(x - 4.5)} ${f(y + 1.6)}Q${f(x - 0.5)} ${f(y - 3)} ${f(x + 4)} ${f(y - 1.6)}Q${f(x + 0.5)} ${f(y + 2.4)} ${f(x - 4.5)} ${f(y + 1.6)}Z`;
}

function svg(color, letter) {
    const c = COLORS[color];
    const piece = PIECES[letter];
    const defs = [];
    const outline = [];
    const volumes = [];
    const seams = [];
    piece.parts.forEach((part, i) => {
        const d = part.hole ? part.d + part.hole : part.d;
        const rule = part.hole ? ' fill-rule="evenodd" clip-rule="evenodd"' : '';
        defs.push(`<path id="p${i}" d="${d}"${rule}/><clipPath id="c${i}"><use href="#p${i}"/></clipPath>`);
        // Le contour : le volume peint dans la couleur du trait, élargi ; les volumes le recouvrent à l'intérieur.
        outline.push(`<use href="#p${i}" fill="${c.line}" stroke="${c.line}" stroke-width="${OUTLINE * 2}" stroke-linejoin="round"/>`);
        volumes.push(
            `<g clip-path="url(#c${i})">`,
            `<use href="#p${i}" fill="${c.shade}"/>`,
            `<use href="#p${i}" x="${SHADE.x}" y="${SHADE.y}" fill="${c.light}"/>`,
            `</g>`,
        );
        // La couture : le bord de ce volume, là seulement où il passe devant un volume déjà peint.
        if (i > 0 && !part.seamless) {
            defs.push(`<clipPath id="u${i}">${piece.parts.slice(0, i).map((_, j) => `<use href="#p${j}"/>`).join('')}</clipPath>`);
            seams.push(`<use href="#p${i}" clip-path="url(#u${i})" fill="none" stroke="${c.seam}" stroke-width="${SEAM}" stroke-linejoin="round"/>`);
        }
    });
    const marks = [];
    for (const d of piece.seams ?? []) {
        marks.push(`<path d="${d}" fill="none" stroke="${c.seam}" stroke-width="${SEAM}" stroke-linecap="round"/>`);
    }
    for (const mark of piece.marks ?? []) {
        if (mark.eye) {
            // Un œil en amande, étiré vers le museau ; clair sur la pièce noire.
            marks.push(`<path d="${eye(...mark.eye)}" fill="${c.mark}"/>`);
        } else {
            marks.push(`<path d="${mark.d}" fill="none" stroke="${c.mark}" stroke-width="${mark.width}" stroke-linecap="round"/>`);
        }
    }
    return [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">',
        `  <!-- Hortus · ${piece.name} ${c.name}. Jeu original de Hortus Chess, même licence que l’application. Dessiné par scripts/build-hortus-pieces.mjs. -->`,
        `  <defs>${defs.join('')}</defs>`,
        ...[...outline, ...volumes, ...seams, ...marks].map((line) => `  ${line}`),
        '</svg>',
        '',
    ].join('\n');
}

for (const color of ['w', 'b']) {
    for (const letter of Object.keys(PIECES)) {
        writeFileSync(join(OUT, `${color}${letter}.svg`), svg(color, letter));
    }
}
console.log(`12 pièces écrites dans ${OUT}`);

// Le logo : le loup blanc dans une arche terre cuite, sur le fond de l'appli (public/icon.svg).
const wolf = svg('w', 'N').replace('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">', '<svg x="116.5" y="137" width="300" height="300" viewBox="0 0 100 100">').trimEnd();
const logo = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">',
    '  <!-- Hortus Chess : le loup du Pic Saint-Loup, cavalier du jeu Hortus, dans une arche terre cuite. Dessiné par scripts/build-hortus-pieces.mjs. -->',
    '  <rect width="512" height="512" rx="112" fill="#1A1613"/>',
    '  <path d="M124 400V244a132 132 0 0 1 264 0v156a20 20 0 0 1-20 20H144a20 20 0 0 1-20-20z" fill="#D97A4E"/>',
    '  <ellipse cx="256" cy="402" rx="104" ry="13" fill="#281408" fill-opacity=".18"/>',
    ...wolf.split('\n').map((line) => `  ${line}`),
    '</svg>',
    '',
].join('\n');
writeFileSync(join(OUT, '..', '..', 'icon.svg'), logo);

// L'icône Android (VectorDrawable) : le même loup, mêmes volumes, dans la zone sûre de l'icône adaptative ;
// et l'icône monochrome (à thème), le loup seul, que le système teinte.
const RES = join(OUT, '..', '..', '..', 'android', 'app', 'src', 'main', 'res', 'drawable');
const W = COLORS.w;
const wolfParts = PIECES.N.parts.map((part) => part.d);
const androidWolf = [
    ...wolfParts.map((d) => `<path android:fillColor="${W.line}" android:strokeColor="${W.line}" android:strokeWidth="${OUTLINE * 2}" android:strokeLineJoin="round" android:pathData="${d}" />`),
    ...wolfParts.flatMap((d, i) => [
        '<group>',
        `    <clip-path android:pathData="${d}" />`,
        `    <path android:fillColor="${W.shade}" android:pathData="${d}" />`,
        `    <group android:translateX="${SHADE.x}" android:translateY="${SHADE.y}">`,
        `        <path android:fillColor="${W.light}" android:pathData="${d}" />`,
        '    </group>',
        '</group>',
        ...(i > 0 ? ['<group>', `    <clip-path android:pathData="${wolfParts[0]}" />`, `    <path android:strokeColor="${W.seam}" android:strokeWidth="${SEAM}" android:pathData="${d}" />`, '</group>'] : []),
    ]),
    ...PIECES.N.marks.map((mark) => mark.eye
        ? `<path android:fillColor="${W.mark}" android:pathData="${eye(...mark.eye)}" />`
        : `<path android:strokeColor="${W.mark}" android:strokeWidth="${mark.width}" android:strokeLineCap="round" android:pathData="${mark.d}" />`),
];
const vector = (comment, body) => [
    '<?xml version="1.0" encoding="utf-8"?>',
    `<!-- ${comment} Écrit par scripts/build-hortus-pieces.mjs. -->`,
    '<vector xmlns:android="http://schemas.android.com/apk/res/android"',
    '    android:width="108dp"',
    '    android:height="108dp"',
    '    android:viewportWidth="512"',
    '    android:viewportHeight="512">',
    ...body.map((line) => `    ${line}`),
    '</vector>',
    '',
].join('\n');
const indent = (lines, n) => lines.flatMap((line) => line.split('\n')).map((line) => ' '.repeat(n) + line);
writeFileSync(join(RES, 'ic_launcher_foreground.xml'), vector('L’arche et le loup de public/icon.svg, centrés dans la zone sûre de l’icône adaptative.', [
    '<group android:scaleX="0.75" android:scaleY="0.75" android:pivotX="256" android:pivotY="256" android:translateY="-20">',
    '    <path android:fillColor="#D97A4E" android:pathData="M124,400V244a132,132 0,0 1,264 0v156a20,20 0,0 1,-20 20H144a20,20 0,0 1,-20 -20z" />',
    '    <group android:scaleX="3" android:scaleY="3" android:translateX="116.5" android:translateY="137">',
    ...indent(androidWolf, 8),
    '    </group>',
    '</group>',
]));
writeFileSync(join(RES, 'ic_launcher_monochrome.xml'), vector('Le loup seul, pour l’icône à thème : le système le teinte.', [
    '<group android:scaleX="3.1" android:scaleY="3.1" android:translateX="112" android:translateY="107">',
    ...wolfParts.map((d) => `    <path android:fillColor="#FFFFFF" android:pathData="${d}" />`),
    '</group>',
]));
console.log('Logo écrit dans public/icon.svg, icônes Android dans android/app/src/main/res/drawable');
