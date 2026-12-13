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

/** Le pied, commun à toutes les pièces : une dalle large aux arrondis généreux, que l'ombre souligne dessous. */
function foot(width = 62) {
    const l = 50 - width / 2;
    const r = 50 + width / 2;
    const t = FOOT_TOP;
    const b = BASE_Y;
    return `M${f(l + 7)} ${t}H${f(r - 7)}C${f(r - 2.5)} ${t} ${f(r - 1)} ${t + 2} ${f(r - 0.3)} ${t + 4.5}L${f(r + 0.4)} ${b - 3}Q${f(r + 0.8)} ${b} ${f(r - 2.5)} ${b}H${f(l + 2.5)}Q${f(l - 0.8)} ${b} ${f(l - 0.4)} ${b - 3}L${f(l + 0.3)} ${t + 4.5}C${f(l + 1)} ${t + 2} ${f(l + 2.5)} ${t} ${f(l + 7)} ${t}Z`;
}
/** L'ombre du pied : par-dessous et à droite, pour en faire sentir l'arrondi. */
const FOOT_SHADE = { x: -4.5, y: -3.2 };
/** L'ombre d'une boule : un croissant en bas à droite. */
const BALL_SHADE = { x: -3, y: -2.4 };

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

/** Transforme les points d'un tracé fait de commandes absolues (M, L, Q, C, H, V, Z). */
function mapXY(d, fx, fy = (y) => y) {
    return d.replace(/([MLQCHV])([^MLQCHVZ]+)/g, (_, cmd, args) => {
        const n = args.trim().split(/[\s,]+/).map(Number);
        if (cmd === 'V') return cmd + n.map((v) => f(fy(v))).join(' ');
        if (cmd === 'H') return cmd + n.map((v) => f(fx(v))).join(' ');
        return cmd + n.map((v, i) => f(i % 2 === 0 ? fx(v) : fy(v))).join(' ');
    });
}
const mapX = (d, fx) => mapXY(d, fx);
/** Le symétrique d'un tracé par rapport à l'axe de la pièce (son sens de parcours s'inverse, sans effet ici). */
const mirror = (d) => mapX(d, (x) => 100 - x);

/** La croix du roi, aux bras qui s'évasent doucement vers leurs bouts. */
const CROSS = 'M47.6 12.6Q47.4 8.6 46.4 5.4H53.6Q52.6 8.6 52.4 12.6Q56.4 12.4 59.6 11.4V18.6Q56.4 17.6 52.4 17.4Q52.5 23 53.4 29.5H46.6Q47.5 23 47.6 17.4Q43.6 17.6 40.4 18.6V11.4Q43.6 12.4 47.6 12.6Z';

/** Le lobe gauche de la couronne du roi (le droit en est le symétrique). */
const KING_LOBE = 'M34 70C29 62.5 21 57.5 21 47C21 37.5 27.5 31 35.5 31C43 31 47.5 37 47.5 45.5V70Z';

/** La couronne de la dame : quatre pointes franches, des creux arrondis, une coupe posée sur le pied. */
function queenCrown() {
    const tips = [[24.5, 31], [40.5, 24], [59.5, 24], [75.5, 31]];
    const valleys = [45, 41, 45];
    let d = `M31.5 ${FOOT_TOP + 1}C30.5 66 26 52 ${tips[0][0]} ${tips[0][1]}`;
    for (let i = 1; i < tips.length; i++) {
        const [px, py] = tips[i - 1];
        const [x, y] = tips[i];
        const mx = (px + x) / 2;
        d += `C${f(px + 3)} ${f(py + 8)} ${f(mx - 3.5)} ${valleys[i - 1]} ${f(mx)} ${valleys[i - 1]}C${f(mx + 3.5)} ${valleys[i - 1]} ${f(x - 3)} ${f(y + 8)} ${x} ${y}`;
    }
    return `${d}C74 52 69.5 66 68.5 ${FOOT_TOP + 1}Z`;
}

/**
 * La mitre du fou et son ouverture : une entaille qui part du flanc droit et monte en biais vers le sommet,
 * ronde au fond.
 */
/** La mitre pleine, sans son ouverture : elle porte le modelé. */
const MITRE_BODY = 'M50 15C62 20.5 75.5 36.5 75.5 53C75.5 64.5 64.5 71 50 71C35.5 71 24.5 64.5 24.5 53C24.5 37.5 37.5 21 50 15Z';
const MITRE = 'M50 15C58 18.5 67 26.5 72.3 37.5Q64 31.5 56.1 26.7A3.9 3.9 0 0 0 51.9 33.3Q64 39 75 46.5Q75.5 49.8 75.5 53C75.5 64.5 64.5 71 50 71C35.5 71 24.5 64.5 24.5 53C24.5 37.5 37.5 21 50 15Z';

/**
 * Le loup, farouche : museau droit et long, oreille en pointe, crinière en flammes rabattue le long du cou,
 * touffes de poil sous la mâchoire.
 */
const WOLF = 'M30.5 80C29.5 74 30.5 67.5 33 62Q28 61.5 24 63.5Q27 59.5 29.5 57Q24.5 56.5 20.5 57.5Q24 54.5 27 52.5Q19.5 51.8 13.5 48.8Q10.6 47.4 10.6 44.8Q10.6 42.2 13 41.3L35 31L41 25.5L46.6 6.4Q47.6 4.6 48.8 6.4L57 21.5Q66 14.5 77.5 13.5Q70.5 19 68.5 26.5Q77.5 24 86.5 27.5Q78 31 75.5 37.5Q83.5 38.5 89.5 45Q81 45.5 77.5 50C79.5 60.5 78 70.5 76.5 80Z';
/**
 * Le loup est posé sur son pied : décalé pour que sa masse (le cou et la crinière) tombe au milieu de la case, et
 * un peu réduit pour ne pas peser plus que les autres pièces.
 */
const WOLF_DX = -1.5;
const WOLF_SCALE = 0.93;
const wolf = (d) => mapXY(d, (x) => 50 + (x + WOLF_DX - 50) * WOLF_SCALE, (y) => FOOT_TOP + (y - FOOT_TOP) * WOLF_SCALE);

/**
 * Chaque pièce : ses volumes du fond vers l'avant (le pied en dernier), chacun avec son ombre propre, puis ses
 * marques (l'œil et la gueule du loup). Une couture douce sépare un volume de ceux qu'il recouvre.
 */
const PIECES = {
    P: {
        name: 'pion',
        parts: [
            // Le corps : des épaules rondes qui s'évasent jusqu'au pied.
            { d: 'M32 80C32.5 70 36 60.5 42.5 53H57.5C64 60.5 67.5 70 68 80Z' },
            { d: circle(50, 34, 12), shade: BALL_SHADE },
            // Le collier, sous la tête.
            { d: band(31, 47, 54, 3.5), shade: { x: -5, y: -2 } },
            { d: foot(54), shade: FOOT_SHADE },
        ],
    },
    R: {
        name: 'tour',
        parts: [
            {
                // Trois merlons, deux créneaux ; le fût s'élargit doucement jusqu'au pied.
                d: 'M22 19.5Q22 16.5 25 16.5H32.5Q35 16.5 35 19V23H43V19Q43 16.5 45.5 16.5H54.5Q57 16.5 57 19V23H65V19Q65 16.5 67.5 16.5H75Q78 16.5 78 19.5V31.5Q78 35 74 36.5L71.5 37.5C70.5 51 70.5 66 72.5 80H27.5C29.5 66 29.5 51 28.5 37.5L26 36.5Q22 35 22 31.5Z',
            },
            { d: foot(), shade: FOOT_SHADE },
        ],
        seams: ['M28.6 37.5H71.4'],
    },
    B: {
        name: 'fou',
        parts: [
            { d: band(34, 64, 80, 3) },
            { d: MITRE, body: MITRE_BODY },
            { d: circle(50, 11.5, 5), shade: BALL_SHADE },
            { d: foot(), shade: FOOT_SHADE },
        ],
    },
    N: {
        name: 'loup',
        parts: [
            { d: wolf(WOLF), shade: { x: -6, y: -3 } },
            { d: foot(), shade: FOOT_SHADE },
        ],
        marks: [
            // L'œil, en biais sous un sourcil qui descend vers le museau.
            { fill: wolf('M33.2 38.4L44.8 30.9Q46.6 35.8 43.4 38.1Q38.8 40.6 33.2 38.4Z'), glint: [f(50 + (41.6 + WOLF_DX - 50) * WOLF_SCALE), f(FOOT_TOP + (35.4 - FOOT_TOP) * WOLF_SCALE), 1.1] },
            // La truffe.
            { fill: wolf('M10.9 43.8Q11 41.7 13.4 41.1L18 39.3Q19 42 17.5 44Q14.6 45.8 10.9 43.8Z'), tone: 'line' },
            // La gueule, d'un trait, retroussée au bout.
            { d: wolf('M14.5 46.8L25 49.6L28.2 47.4'), width: 2 },
        ],
    },
    Q: {
        name: 'dame',
        parts: [
            { d: queenCrown() },
            { d: circle(24.5, 28.5, 5.2), shade: BALL_SHADE, seamless: true },
            { d: circle(40.5, 21.5, 5.2), shade: BALL_SHADE, seamless: true },
            { d: circle(59.5, 21.5, 5.2), shade: BALL_SHADE, seamless: true },
            { d: circle(75.5, 28.5, 5.2), shade: BALL_SHADE, seamless: true },
            { d: foot(), shade: FOOT_SHADE },
        ],
        seams: ['M31.2 70Q50 73.5 68.8 70'],
    },
    K: {
        name: 'roi',
        parts: [
            { d: CROSS, shade: { x: -3, y: -1.5 } },
            { d: KING_LOBE, shade: { x: -5, y: -2.5 } },
            { d: mirror(KING_LOBE), shade: { x: -5, y: -2.5 } },
            // Le fût du milieu, plus haut que les lobes, porte la croix.
            { d: 'M50 26.5C55.8 26.5 58.5 33.5 58.5 44C58.5 54 57.5 62 57.5 70H42.5C42.5 62 41.5 54 41.5 44C41.5 33.5 44.2 26.5 50 26.5Z', shade: { x: -4.5, y: -2 } },
            // Le bandeau, sur lequel la couronne est assise.
            { d: band(40, 63, 80, 3) },
            { d: foot(), shade: FOOT_SHADE },
        ],
    },
};

function svg(color, letter) {
    const c = COLORS[color];
    const piece = PIECES[letter];
    const defs = [];
    const outline = [];
    const volumes = [];
    piece.parts.forEach((part, i) => {
        const d = part.hole ? part.d + part.hole : part.d;
        const rule = part.hole ? ' fill-rule="evenodd" clip-rule="evenodd"' : '';
        defs.push(`<path id="p${i}" d="${d}"${rule}/><clipPath id="c${i}"><use href="#p${i}"/></clipPath>`);
        // Le modelé suit la forme pleine du volume (sans son ouverture), pour que l'entaille ne se dédouble pas.
        const lit = part.body ? `m${i}` : `p${i}`;
        if (part.body) defs.push(`<path id="m${i}" d="${part.body}"/>`);
        // Le contour : le volume peint dans la couleur du trait, élargi ; les volumes le recouvrent à l'intérieur.
        outline.push(`<use href="#p${i}" fill="${c.line}" stroke="${c.line}" stroke-width="${OUTLINE * 2}" stroke-linejoin="round"/>`);
        volumes.push(
            `<g clip-path="url(#c${i})">`,
            `<use href="#p${i}" fill="${c.shade}"/>`,
            `<use href="#${lit}" x="${(part.shade ?? SHADE).x}" y="${(part.shade ?? SHADE).y}" fill="${c.light}"/>`,
            `</g>`,
        );
        // La couture : le bord de ce volume, là seulement où il passe devant un volume déjà peint ; les volumes
        // suivants la recouvrent.
        if (i > 0 && !part.seamless) {
            defs.push(`<clipPath id="u${i}">${piece.parts.slice(0, i).map((_, j) => `<use href="#p${j}"/>`).join('')}</clipPath>`);
            volumes.push(`<use href="#p${i}" clip-path="url(#u${i})" fill="none" stroke="${c.seam}" stroke-width="${SEAM}" stroke-linejoin="round"/>`);
        }
    });
    const marks = [];
    for (const d of piece.seams ?? []) {
        marks.push(`<path d="${d}" fill="none" stroke="${c.seam}" stroke-width="${SEAM}" stroke-linecap="round"/>`);
    }
    for (const mark of piece.marks ?? []) {
        if (mark.fill) {
            // Une marque pleine (l'œil du loup) : claire sur la pièce noire.
            marks.push(`<path d="${mark.fill}" fill="${c[mark.tone ?? 'mark']}"/>`);
            // Un reflet dans l'œil sombre de la pièce blanche : il le garde ouvert, et vif.
            if (mark.glint && color === 'w') marks.push(`<circle cx="${mark.glint[0]}" cy="${mark.glint[1]}" r="${mark.glint[2]}" fill="${c.light}"/>`);
        } else {
            marks.push(`<path d="${mark.d}" fill="none" stroke="${c.mark}" stroke-width="${mark.width}" stroke-linecap="round"/>`);
        }
    }
    return [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">',
        `  <!-- Hortus · ${piece.name} ${c.name}. Jeu original de Hortus Chess, même licence que l’application. Dessiné par scripts/build-hortus-pieces.mjs. -->`,
        `  <defs>${defs.join('')}</defs>`,
        ...[...outline, ...volumes, ...marks].map((line) => `  ${line}`),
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
const logoWolf = svg('w', 'N').replace('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">', '<svg x="116.5" y="137" width="300" height="300" viewBox="0 0 100 100">').trimEnd();
const logo = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">',
    '  <!-- Hortus Chess : le loup du Pic Saint-Loup, cavalier du jeu Hortus, dans une arche terre cuite. Dessiné par scripts/build-hortus-pieces.mjs. -->',
    '  <rect width="512" height="512" rx="112" fill="#1A1613"/>',
    '  <path d="M124 400V244a132 132 0 0 1 264 0v156a20 20 0 0 1-20 20H144a20 20 0 0 1-20-20z" fill="#D97A4E"/>',
    '  <ellipse cx="256" cy="402" rx="104" ry="13" fill="#281408" fill-opacity=".18"/>',
    ...logoWolf.split('\n').map((line) => `  ${line}`),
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
        `    <group android:translateX="${(PIECES.N.parts[i].shade ?? SHADE).x}" android:translateY="${(PIECES.N.parts[i].shade ?? SHADE).y}">`,
        `        <path android:fillColor="${W.light}" android:pathData="${d}" />`,
        '    </group>',
        '</group>',
        ...(i > 0 ? ['<group>', `    <clip-path android:pathData="${wolfParts[0]}" />`, `    <path android:strokeColor="${W.seam}" android:strokeWidth="${SEAM}" android:pathData="${d}" />`, '</group>'] : []),
    ]),
    ...PIECES.N.marks.map((mark) => mark.fill
        ? `<path android:fillColor="${W[mark.tone ?? 'mark']}" android:pathData="${mark.fill}" />${mark.glint ? `\n<path android:fillColor="${W.light}" android:pathData="${circle(...mark.glint)}" />` : ''}`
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
