#!/usr/bin/env node
/**
 * Le jeu Hortus (public/pieces/hortus/*.svg), dessiné par ce script : node scripts/build-hortus-pieces.mjs
 *
 * Des Staunton simples et bien centrés, sur une grille de 100 × 100, ligne de base à 89. Chaque pièce est
 * faite de quelques volumes (socle à deux gradins, corps évasé, collerette, tête). Chaque volume a son modelé :
 * la lumière vient d'en haut à gauche, l'ombre propre tient le flanc droit, et un reflet clair court le long
 * de son bord haut et gauche. Un contour fin, chaud, les tient ensemble. Les noirs sont d'un brun-gris moyen
 * plutôt que noirs : ils se lisent sur les cases sombres sans liseré.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'pieces', 'hortus');

const COLORS = {
    w: { light: '#FFFBF3', shade: '#D8C9B4', rim: '#FFFFFF', line: '#3B2E25', detail: '#3B2E25', name: 'blanc' },
    b: { light: '#5E534C', shade: '#3F3631', rim: '#A09083', line: '#1E1713', detail: '#1E1713', name: 'noir' },
};
const STROKE = 3;
/** L'ombre propre : le volume éclairé est décalé de tant vers le haut et la gauche. */
const SHADE = { x: -8.5, y: -2.4 };
/** Le reflet : le bord du volume, décalé de tant vers l'intérieur, ne garde que son arc haut et gauche. */
const RIM = { offset: 2.6, width: 2.6 };

const BASE_Y = 89;
const f = (n) => Number(n.toFixed(2));

/** Un rectangle arrondi centré sur l'axe. */
function band(width, top, bottom, radius = Math.min(3, (bottom - top) / 2)) {
    const l = 50 - width / 2;
    const r = 50 + width / 2;
    const k = radius;
    return `M${f(l + k)} ${f(top)}H${f(r - k)}Q${f(r)} ${f(top)} ${f(r)} ${f(top + k)}V${f(bottom - k)}Q${f(r)} ${f(bottom)} ${f(r - k)} ${f(bottom)}H${f(l + k)}Q${f(l)} ${f(bottom)} ${f(l)} ${f(bottom - k)}V${f(top + k)}Q${f(l)} ${f(top)} ${f(l + k)} ${f(top)}Z`;
}

/** Le corps : étroit sous la collerette, il s'évase en courbe creuse jusqu'au socle. */
function body(topWidth, top, bottomWidth, bottom) {
    const tl = 50 - topWidth / 2;
    const tr = 50 + topWidth / 2;
    const bl = 50 - bottomWidth / 2;
    const br = 50 + bottomWidth / 2;
    const h = bottom - top;
    return `M${f(tl)} ${f(top)}H${f(tr)}C${f(tr + 0.5)} ${f(top + h * 0.5)} ${f(br - 6)} ${f(bottom - 3)} ${f(br)} ${f(bottom)}H${f(bl)}C${f(bl + 6)} ${f(bottom - 3)} ${f(tl - 0.5)} ${f(top + h * 0.5)} ${f(tl)} ${f(top)}Z`;
}

/** Le socle, deux gradins : le haut, puis le large en dernier, devant tout. */
function base(width, upperTop = 77) {
    return [
        { d: band(width - 12, upperTop, BASE_Y - 6.5, 2.4), name: 'gradin' },
        { d: band(width, BASE_Y - 7, BASE_Y, 3.2), name: 'socle' },
    ];
}

function circle(cx, cy, r) {
    return `M${f(cx - r)} ${f(cy)}A${r} ${r} 0 1 1 ${f(cx + r)} ${f(cy)}A${r} ${r} 0 1 1 ${f(cx - r)} ${f(cy)}Z`;
}

/** Chaque pièce : ses volumes du fond vers l'avant, puis ses détails (traits et points à l'encre). */
const PIECES = {
    P: {
        name: 'pion',
        scale: 1.06,
        parts: [
            { d: body(19, 52, 40, 78), name: 'corps' },
            { d: circle(50, 40, 12), name: 'tête' },
            { d: band(30, 50, 56, 3), name: 'collerette' },
            ...base(52, 76.5),
        ],
    },
    R: {
        name: 'tour',
        scale: 1.04,
        parts: [
            { d: body(32, 38, 44, 78), name: 'corps' },
            {
                // Le créneau : trois merlons, deux créneaux.
                d: 'M28 21.5Q28 19 30.5 19H36.5Q38.5 19 38.5 21V25.5H45V21Q45 19 47 19H53Q55 19 55 21V25.5H61.5V21Q61.5 19 63.5 19H69.5Q72 19 72 21.5V35.5Q72 38 69.5 38H30.5Q28 38 28 35.5Z',
                name: 'créneau',
            },
            { d: band(42, 36.5, 42.5, 3), name: 'collerette' },
            ...base(58),
        ],
        details: [{ d: 'M34 29.5H66', stroke: 2 }],
    },
    B: {
        name: 'fou',
        scale: 1.04,
        parts: [
            { d: body(19, 50, 42, 78), name: 'corps' },
            { d: 'M50 17.5C59 23 64.5 31.5 63 40Q62 46.5 50 46.5Q38 46.5 37 40C35.5 31.5 41 23 50 17.5Z', name: 'mitre' },
            { d: circle(50, 14, 4.2), name: 'bouton' },
            { d: band(30, 45, 51, 3), name: 'collerette' },
            ...base(54),
        ],
        details: [{ d: 'M55.5 26.5L47.5 36', stroke: 2.8 }],
    },
    N: {
        name: 'cavalier',
        scale: 0.95,
        parts: [
            {
                d: 'M29 77.5C30 67.5 37 60.5 46.5 54.5C40.5 52.5 33 54.5 26.5 55C21.5 55.3 18.2 51.6 18.8 47.3C19.4 43 22.6 40 26.5 37C30.5 32.5 34.5 27 38.5 23C42 19.4 45.8 16.6 49.8 15.4L53.2 8.8C56 10.6 58 13.6 59.2 16.8C70.5 20.8 79.4 33 80.4 47.6C81.2 59.6 78.6 69.8 76 77.5Z',
                name: 'tête et encolure',
            },
            ...base(60),
        ],
        details: [
            { d: 'M60.5 19.5C69.5 25 74.5 37 73.5 52.5', stroke: 2 }, // la crinière
            { d: 'M19.6 50.6C21.6 51 23.6 51 25.4 50.4', stroke: 1.8 }, // la bouche
            { circle: [40.4, 29.6, 2.7] }, // l'œil
            { circle: [23.4, 45.6, 1.3] }, // le naseau
        ],
    },
    Q: {
        name: 'dame',
        scale: 1.02,
        parts: [
            { d: body(20, 51, 46, 78), name: 'corps' },
            {
                // La couronne : cinq pointes, une coupe qui se resserre.
                d: 'M28.5 25.5L37.5 34L41.5 22L50 32.5L58.5 22L62.5 34L71.5 25.5L66.5 41.5Q64.5 47 50 47Q35.5 47 33.5 41.5Z',
                name: 'couronne',
            },
            { d: circle(28.5, 24.5, 3.4), name: 'perle' },
            { d: circle(41.5, 20.5, 3.4), name: 'perle' },
            { d: circle(50, 17.5, 3.6), name: 'perle' },
            { d: circle(58.5, 20.5, 3.4), name: 'perle' },
            { d: circle(71.5, 24.5, 3.4), name: 'perle' },
            { d: band(36, 45.5, 51.5, 3), name: 'collerette' },
            ...base(64),
        ],
    },
    K: {
        name: 'roi',
        parts: [
            { d: body(20, 51, 46, 78), name: 'corps' },
            { d: 'M47 23V16.5H42.5Q41 16.5 41 15V12.5Q41 11 42.5 11H47V6.5Q47 5 48.5 5H51.5Q53 5 53 6.5V11H57.5Q59 11 59 12.5V15Q59 16.5 57.5 16.5H53V23Z', name: 'croix' },
            { d: 'M50 21C63.5 21 71.5 24.5 71 30.5C70.5 36.5 64 41.5 63 46.5H37C36 41.5 29.5 36.5 29 30.5C28.5 24.5 36.5 21 50 21Z', name: 'couronne' },
            { d: band(38, 45.5, 51.5, 3), name: 'collerette' },
            ...base(66),
        ],
        details: [{ d: 'M33 31.5C44.5 29.5 55.5 29.5 67 31.5', stroke: 2 }],
    },
};

function svg(color, letter) {
    const c = COLORS[color];
    const piece = PIECES[letter];
    const defs = [
        `<linearGradient id="rim" x1="0" y1="0" x2="1" y2="0.35"><stop offset="0" stop-color="${c.rim}" stop-opacity="${color === 'w' ? 1 : 0.9}"/><stop offset="0.55" stop-color="${c.rim}" stop-opacity="0"/></linearGradient>`,
    ];
    const body = [];
    piece.parts.forEach((part, i) => {
        defs.push(`<path id="p${i}" d="${part.d}"/><clipPath id="c${i}"><use href="#p${i}"/></clipPath>`);
        body.push(
            `<!-- ${part.name} -->`,
            `<g clip-path="url(#c${i})">`,
            `<use href="#p${i}" fill="${c.shade}"/>`,
            `<use href="#p${i}" x="${SHADE.x}" y="${SHADE.y}" fill="${c.light}"/>`,
            `<use href="#p${i}" x="${RIM.offset}" y="${RIM.offset}" fill="none" stroke="url(#rim)" stroke-width="${RIM.width}"/>`,
            `</g>`,
            `<use href="#p${i}" fill="none" stroke="${c.line}" stroke-width="${STROKE}" stroke-linejoin="round"/>`,
        );
    });
    for (const detail of piece.details ?? []) {
        if (detail.circle) {
            const [cx, cy, r] = detail.circle;
            body.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c.detail}"/>`);
        } else {
            body.push(`<path d="${detail.d}" fill="none" stroke="${c.detail}" stroke-width="${detail.stroke}" stroke-linecap="round"/>`);
        }
    }
    // Une pièce un peu plus grande ou plus petite que sa grille, à partir du milieu de sa ligne de base.
    const scale = piece.scale ?? 1;
    const open = scale === 1 ? [] : [`<g transform="translate(50 ${BASE_Y}) scale(${scale}) translate(-50 -${BASE_Y})">`];
    const close = scale === 1 ? [] : ['</g>'];
    return [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">',
        `  <!-- Hortus · ${piece.name} ${c.name}. Jeu original de Hortus Chess, même licence que l’application. Dessiné par scripts/build-hortus-pieces.mjs. -->`,
        `  <defs>${defs.join('')}</defs>`,
        ...[...open, ...body, ...close].map((line) => `  ${line}`),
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
