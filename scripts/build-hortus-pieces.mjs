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

/** Une ellipse en quatre courbes (sans arc, pour rester symétrisable). */
function ellipse(cx, cy, rx, ry) {
    const k = 0.5523;
    return `M${f(cx - rx)} ${f(cy)}C${f(cx - rx)} ${f(cy - ry * k)} ${f(cx - rx * k)} ${f(cy - ry)} ${f(cx)} ${f(cy - ry)}C${f(cx + rx * k)} ${f(cy - ry)} ${f(cx + rx)} ${f(cy - ry * k)} ${f(cx + rx)} ${f(cy)}C${f(cx + rx)} ${f(cy + ry * k)} ${f(cx + rx * k)} ${f(cy + ry)} ${f(cx)} ${f(cy + ry)}C${f(cx - rx * k)} ${f(cy + ry)} ${f(cx - rx)} ${f(cy + ry * k)} ${f(cx - rx)} ${f(cy)}Z`;
}

/** La croix du roi, aux bras qui s'évasent doucement vers leurs bouts. */
const CROSS = 'M47.6 12.6Q47.4 8.6 46.4 5.4H53.6Q52.6 8.6 52.4 12.6Q56.4 12.4 59.6 11.4V18.6Q56.4 17.6 52.4 17.4Q52.5 22.5 53.4 28.5H46.6Q47.5 22.5 47.6 17.4Q43.6 17.6 40.4 18.6V11.4Q43.6 12.4 47.6 12.6Z';
/** Le modelé de la croix, en facettes : lumière sur la moitié gauche du montant et le dessus des bras. */
const CROSS_LIGHT = 'M0 0H50V11.2H100V15H50V100H0Z';

/**
 * Le lobe gauche de la couronne du roi (le droit en est le symétrique) : il naît du pied, s'arrondit, et revient
 * vers le fût ; un jour le perce en son milieu.
 */
const KING_LOBE = 'M33 80C24.5 72 17.5 63 17.5 50.5C17.5 38.5 25.5 31 35 31C43.5 31 48.5 37 48.5 45V80Z';
/** Le jour du lobe : une goutte ronde en haut, effilée vers le pied du fût. */
const KING_LOBE_HOLE = 'M33.5 38C38.6 38 41.6 42.2 41.6 47C41.6 52 40.6 56.5 39.4 61.5C36.6 58.6 25.6 54.6 25.6 46.5C25.6 41.8 28.8 38 33.5 38Z';
/** Le fût du milieu, plus haut que les lobes, porte la croix et descend jusqu'au pied. */
const KING_SPINE = 'M50 26C55.8 26 58.5 33 58.5 43.5C58.5 57 56.5 69 56.5 80H43.5C43.5 69 41.5 57 41.5 43.5C41.5 33 44.2 26 50 26Z';

/**
 * La couronne de la dame : quatre branches larges qui partent bas, chacune coiffée d'une perle, et une coupe qui
 * s'élargit depuis le pied.
 */
function queenCrown() {
    const tips = [[21, 31], [38, 24], [62, 24], [79, 31]];
    const valleys = [50, 46, 50];
    const half = 3.6;
    const [x0, y0] = tips[0];
    let d = `M32.5 ${FOOT_TOP + 1}C28.5 68 20.5 50 ${f(x0 - half)} ${f(y0 + 2)}L${f(x0 + half)} ${f(y0 + 1)}`;
    for (let i = 1; i < tips.length; i++) {
        const [px, py] = tips[i - 1];
        const [x, y] = tips[i];
        const mx = (px + x) / 2;
        const v = valleys[i - 1];
        // Des branches en coin : larges au creux, fines sous la perle.
        d += `C${f(px + half + 1.5)} ${f(py + 12)} ${f(mx - 1.6)} ${f(v - 1)} ${f(mx)} ${v}C${f(mx + 1.6)} ${f(v - 1)} ${f(x - half - 1.5)} ${f(y + 12)} ${f(x - half)} ${f(y + 1)}L${f(x + half)} ${f(y + (i === tips.length - 1 ? 2 : 1))}`;
    }
    return `${d}C79.5 50 71.5 68 67.5 ${FOOT_TOP + 1}Z`;
}

/** La mitre pleine, posée sur le pied, sans son ouverture : elle porte le modelé. */
const MITRE_BODY = 'M50 14C62 19.5 76 35.5 76 52.5C76 63.5 70.5 72 64.5 80H35.5C29.5 72 24 63.5 24 52.5C24 35.5 38 19.5 50 14Z';
/** La mitre et son ouverture : une entaille qui part du flanc droit et monte en biais vers le sommet, ronde au fond. */
const MITRE = 'M50 14C57.5 17.5 66.5 26 71.8 37Q63.8 31 56.1 26.7A3.9 3.9 0 0 0 51.9 33.3Q64 39 74.6 46Q76 49.3 76 52.5C76 63.5 70.5 72 64.5 80H35.5C29.5 72 24 63.5 24 52.5C24 35.5 38 19.5 50 14Z';

/**
 * Le loup, sur le patron du cavalier : un cou rond qui monte du pied, et à la place de la tête du cheval une tête
 * de loup inclinée vers le bas, museau en avant. Une oreille en pointe, deux mèches de crinière derrière la tête,
 * deux touffes sous la mâchoire ; le reste est une seule courbe.
 */
const WOLF = 'M29 80C28.5 72 31 66 36.5 61.5Q31.5 61.5 27.5 63.5Q30.5 59.5 33 57.5Q28.5 56.5 24.5 57Q27.5 54 29.5 52.5L19.5 49.5Q15.5 48.5 15.4 45.5Q15.5 42.6 17.5 41.4L38 24Q41 20.5 44 19L50.5 4.5Q51.5 3 52.8 4.5L59.5 18Q67 13 75.5 13.5Q70.5 18 69.5 23.5Q77.5 22 84.5 26.5Q78 29.5 77 33C81.5 42 80.5 62 76 80Z';

/** Le loup est posé sur son pied, décalé pour que sa masse tombe au milieu de la case, et mis à l'échelle. */
const WOLF_DX = -2;
const WOLF_SCALE = 0.95;
const wolf = (d) => mapXY(d, (x) => 50 + (x + WOLF_DX - 50) * WOLF_SCALE, (y) => FOOT_TOP + (y - FOOT_TOP) * WOLF_SCALE);
const wolfPoint = (x, y) => [f(50 + (x + WOLF_DX - 50) * WOLF_SCALE), f(FOOT_TOP + (y - FOOT_TOP) * WOLF_SCALE)];

/**
 * Chaque pièce : ses volumes du fond vers l'avant (le pied en dernier), chacun avec son ombre propre, puis ses
 * marques (l'œil et la truffe du loup). Une couture douce sépare un volume de ceux qu'il recouvre.
 *
 * Le modelé d'un volume : par défaut, sa forme éclairée décalée vers le haut et la gauche (`shade` règle le
 * décalage) ; ou une région éclairée dessinée (`light`), pour une ombre en facettes.
 */
const PIECES = {
    P: {
        name: 'pion',
        parts: [
            // Le corps : des épaules rondes qui s'évasent jusqu'au pied ; l'ombre du flanc s'effile vers le bas.
            { d: 'M32 80C32.5 70 36 60.5 42.5 53H57.5C64 60.5 67.5 70 68 80Z', light: 'M0 0H53Q57.5 66 62.5 82H0Z' },
            { d: circle(50, 34, 12), shade: { x: -2.6, y: -3.4 } },
            // Le collier, sous la tête.
            { d: band(31, 47, 54, 3.5), shade: { x: -4, y: -2.4 } },
            { d: foot(54), shade: FOOT_SHADE },
        ],
    },
    R: {
        name: 'tour',
        parts: [
            {
                // Trois merlons, deux créneaux ; le fût, en cône, s'élargit jusqu'au pied.
                d: 'M24 19.5Q24 16.5 27 16.5H33.5Q36 16.5 36 19V23H44V19Q44 16.5 46.5 16.5H53.5Q56 16.5 56 19V23H64V19Q64 16.5 66.5 16.5H73Q76 16.5 76 19.5V31.5Q76 35 72.5 36.3L69.5 37.4L73.5 80H26.5L30.5 37.4L27.5 36.3Q24 35 24 31.5Z',
                light: 'M0 0H64V37.4L66.5 82H0Z',
            },
            { d: foot(), shade: FOOT_SHADE },
        ],
        seams: ['M30.6 37.5H69.4'],
    },
    B: {
        name: 'fou',
        parts: [
            { d: MITRE, body: MITRE_BODY },
            { d: circle(50, 10.5, 5), shade: BALL_SHADE },
            { d: foot(), shade: FOOT_SHADE },
        ],
    },
    N: {
        name: 'loup',
        parts: [
            { d: wolf(WOLF), shade: { x: -7, y: -2.5 } },
            { d: foot(), shade: FOOT_SHADE },
        ],
        marks: [
            // La truffe, au bout du museau.
            { fill: wolf('M15.6 44.2Q15.4 42.6 17.4 41.5L21.4 38.1Q23.2 40.6 22 43Q19.4 45.8 15.6 44.2Z'), tone: 'line' },
            // L'œil, en biais dans l'axe du museau, sous un sourcil qui descend.
            { fill: wolf('M30.8 35.4L40.6 27.4Q42.8 31.6 40.2 34.4Q36.6 37.6 30.8 35.4Z'), glint: [...wolfPoint(38, 32.4), 1.1] },
        ],
    },
    Q: {
        name: 'dame',
        parts: [
            { d: queenCrown() },
            { d: circle(21, 28.5, 5.4), shade: BALL_SHADE, seamless: true },
            { d: circle(38, 21.5, 5.4), shade: BALL_SHADE, seamless: true },
            { d: circle(62, 21.5, 5.4), shade: BALL_SHADE, seamless: true },
            { d: circle(79, 28.5, 5.4), shade: BALL_SHADE, seamless: true },
            { d: foot(), shade: FOOT_SHADE },
        ],
    },
    K: {
        name: 'roi',
        parts: [
            { d: CROSS, light: CROSS_LIGHT },
            { d: KING_LOBE, hole: KING_LOBE_HOLE, shade: { x: -5, y: -2.5 } },
            { d: mirror(KING_LOBE), hole: mirror(KING_LOBE_HOLE), shade: { x: -5, y: -2.5 } },
            { d: KING_SPINE, shade: { x: -4.5, y: -2 } },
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
        // Le modelé suit la forme pleine du volume (sans ses jours), pour qu'une ouverture ne se dédouble pas.
        const body = part.body ?? (part.hole ? part.d : null);
        const lit = body ? `m${i}` : `p${i}`;
        if (body) defs.push(`<path id="m${i}" d="${body}"/>`);
        if (part.light) defs.push(`<clipPath id="l${i}"><path d="${part.light}"/></clipPath>`);
        // Le contour : le volume peint dans la couleur du trait, élargi ; les volumes le recouvrent à l'intérieur.
        outline.push(`<use href="#p${i}" fill="${c.line}" stroke="${c.line}" stroke-width="${OUTLINE * 2}" stroke-linejoin="round"/>`);
        volumes.push(
            `<g clip-path="url(#c${i})">`,
            `<use href="#p${i}" fill="${c.shade}"/>`,
            part.light
                ? `<use href="#${lit}" clip-path="url(#l${i})" fill="${c.light}"/>`
                : `<use href="#${lit}" x="${(part.shade ?? SHADE).x}" y="${(part.shade ?? SHADE).y}" fill="${c.light}"/>`,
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
