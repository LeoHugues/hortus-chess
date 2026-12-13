#!/usr/bin/env node
/**
 * Le jeu Hortus (public/pieces/hortus/*.svg), dessiné par ce script : node scripts/build-hortus-pieces.mjs
 *
 * Des Staunton nains, simples et bien centrés, sur une grille de 100 × 100, ligne de base à 89 ; le cavalier est
 * un loup, celui du Pic Saint-Loup. Chaque pièce est faite de quelques volumes (un pied large, un corps court
 * et évasé, une collerette, une tête). Chaque volume a son modelé :
 * la lumière vient d'en haut à gauche, l'ombre propre tient le flanc droit, et un reflet clair court le long
 * de son bord haut et gauche. Un contour fin, chaud, les tient ensemble. Les noirs sont d'un brun-gris moyen
 * plutôt que noirs : ils se lisent sur les cases sombres sans liseré.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'pieces', 'hortus');

const COLORS = {
    w: { light: '#FFFBF3', shade: '#D8C9B4', rim: '#FFFFFF', line: '#3B2E25', detail: '#3B2E25', eye: '#3B2E25', name: 'blanc' },
    b: { light: '#5E534C', shade: '#3F3631', rim: '#A09083', line: '#1E1713', detail: '#1E1713', eye: '#EAD9BE', name: 'noir' },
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

/** Le pied : un seul, large et franc, aux flancs à peine inclinés. */
function foot(width, top = 79.5) {
    const l = 50 - width / 2;
    const r = 50 + width / 2;
    return {
        d: `M${f(l + 5)} ${f(top)}H${f(r - 5)}Q${f(r - 2.6)} ${f(top)} ${f(r - 1.8)} ${f(top + 2.2)}L${f(r - 0.2)} ${f(BASE_Y - 3)}Q${f(r + 0.4)} ${f(BASE_Y)} ${f(r - 2.6)} ${f(BASE_Y)}H${f(l + 2.6)}Q${f(l - 0.4)} ${f(BASE_Y)} ${f(l + 0.2)} ${f(BASE_Y - 3)}L${f(l + 1.8)} ${f(top + 2.2)}Q${f(l + 2.6)} ${f(top)} ${f(l + 5)} ${f(top)}Z`,
        name: 'pied',
    };
}

function circle(cx, cy, r) {
    return `M${f(cx - r)} ${f(cy)}A${r} ${r} 0 1 1 ${f(cx + r)} ${f(cy)}A${r} ${r} 0 1 1 ${f(cx - r)} ${f(cy)}Z`;
}

/** Une fente aux bouts ronds, de (x1, y1) à (x2, y2) : un trou dans la pièce (règle evenodd). */
function slot(x1, y1, x2, y2, r) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const nx = (-(y2 - y1) / len) * r;
    const ny = ((x2 - x1) / len) * r;
    return `M${f(x1 + nx)} ${f(y1 + ny)}L${f(x2 + nx)} ${f(y2 + ny)}A${r} ${r} 0 0 0 ${f(x2 - nx)} ${f(y2 - ny)}L${f(x1 - nx)} ${f(y1 - ny)}A${r} ${r} 0 0 0 ${f(x1 + nx)} ${f(y1 + ny)}Z`;
}

/** Une épaule ronde et large : un dôme aplati posé sur le corps (pion). */
function dome(width, top, bottom) {
    const l = 50 - width / 2;
    const r = 50 + width / 2;
    return `M${f(l + 2)} ${f(bottom)}Q${f(l - 1)} ${f(bottom)} ${f(l)} ${f(bottom - 2.5)}C${f(l + 1)} ${f(top + 1)} ${f(50 - width / 4)} ${f(top)} 50 ${f(top)}C${f(50 + width / 4)} ${f(top)} ${f(r - 1)} ${f(top + 1)} ${f(r)} ${f(bottom - 2.5)}Q${f(r + 1)} ${f(bottom)} ${f(r - 2)} ${f(bottom)}Z`;
}

/**
 * Chaque pièce : ses volumes du fond vers l'avant, puis ses détails (traits et points). Des pièces naines :
 * têtes et couronnes larges et basses, corps courts, un pied large.
 */
const PIECES = {
    P: {
        name: 'pion',
        parts: [
            { d: body(22, 58, 44, 80), name: 'corps' },
            { d: circle(50, 42, 11.5), name: 'tête' },
            { d: dome(40, 51.5, 62), name: 'épaules' },
            foot(56),
        ],
    },
    R: {
        name: 'tour',
        parts: [
            { d: body(36, 46, 50, 80), name: 'corps' },
            {
                // Le créneau : trois merlons, deux créneaux.
                d: 'M26 30.5Q26 28 28.5 28H35Q37 28 37 30V34H45V30Q45 28 47 28H53Q55 28 55 30V34H63V30Q63 28 65 28H71.5Q74 28 74 30.5V45Q74 48 71 48H29Q26 48 26 45Z',
                name: 'créneau',
            },
            { d: band(46, 46, 53, 3.2), name: 'collerette' },
            foot(66),
        ],
    },
    B: {
        name: 'fou',
        parts: [
            { d: body(24, 55, 48, 80), name: 'corps' },
            { d: `M50 22C61.5 27 68 36.5 66 45.5Q64.5 52.5 50 52.5Q35.5 52.5 34 45.5C32 36.5 38.5 27 50 22Z${slot(56.5, 31.5, 49, 40.5, 2.5)}`, name: 'mitre', evenodd: true },
            { d: circle(50, 18.5, 4.6), name: 'bouton' },
            { d: band(36, 50.5, 57, 3.2), name: 'collerette' },
            foot(62),
        ],
    },
    N: {
        name: 'loup',
        parts: [
            {
                d: 'M27 80.5C26 71.5 29 64.5 35.5 59.5C37.6 57.9 39.4 56.4 40.2 54.8C35 54.6 29.6 54 24.8 52.8C20.6 51.8 17.8 49.4 17.8 46.4C17.8 43.6 20.2 41.8 23.4 41.2C29.6 39.8 35 36.2 39 31C40.6 28.8 42.4 27 44.6 25.6L46.2 13.2Q46.6 11.4 48 12.6L55.6 21.8C57.2 21.6 58.8 21.7 60.2 22L63.4 11.4Q64 9.8 65.2 11.2L68.6 26.6C75.6 32.6 79 42.4 78.6 53.2C78.2 62.8 80 71 82 80.5Z',
                name: 'tête et encolure',
            },
            foot(64),
        ],
        details: [
            { d: 'M17.9 46.6C22.5 48.4 27.5 49.2 32 49.2', stroke: 1.8 }, // la gueule
            { d: 'M48.4 17.6L52 24', stroke: 1.8 }, // l'oreille
            { d: 'M62.5 31C66.5 37 68 43 66.5 49.5L70.5 52.5L66 56L70 60.5L64.5 63', stroke: 2, join: true }, // la fourrure du cou
            { circle: [20.4, 43.6, 2.6], tone: 'line' }, // la truffe
            { eye: [43.6, 33.4] }, // l'œil
        ],
    },
    Q: {
        name: 'dame',
        parts: [
            { d: body(24, 56, 52, 80), name: 'corps' },
            {
                // La couronne : cinq pointes sur une coupe large et basse.
                d: 'M29 29L38.5 37.5L40.5 25L47.5 35.5L50 22.5L52.5 35.5L59.5 25L61.5 37.5L71 29L67 46.5Q65 52.5 50 52.5Q35 52.5 33 46.5Z',
                name: 'couronne',
            },
            { d: circle(29, 28, 3.6), name: 'perle' },
            { d: circle(40.5, 24, 3.6), name: 'perle' },
            { d: circle(50, 21, 3.8), name: 'perle' },
            { d: circle(59.5, 24, 3.6), name: 'perle' },
            { d: circle(71, 28, 3.6), name: 'perle' },
            { d: band(40, 50.5, 57, 3.2), name: 'collerette' },
            foot(68),
        ],
    },
    K: {
        name: 'roi',
        parts: [
            { d: body(24, 56, 52, 80), name: 'corps' },
            { d: 'M47 28V20.5H42.5Q41 20.5 41 19V16Q41 14.5 42.5 14.5H47V10.5Q47 9 48.5 9H51.5Q53 9 53 10.5V14.5H57.5Q59 14.5 59 16V19Q59 20.5 57.5 20.5H53V28Z', name: 'croix' },
            { d: 'M50 26.5C65 26.5 73.5 29.5 73 35.5C72.5 42 65 46.5 64 52H36C35 46.5 27.5 42 27 35.5C26.5 29.5 35 26.5 50 26.5Z', name: 'couronne' },
            { d: band(42, 50.5, 57, 3.2), name: 'collerette' },
            foot(70),
        ],
        details: [{ d: 'M31.5 37C43.5 35 56.5 35 68.5 37', stroke: 2 }],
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
        const rule = part.evenodd ? ' fill-rule="evenodd" clip-rule="evenodd"' : '';
        defs.push(`<path id="p${i}" d="${part.d}"${rule}/><clipPath id="c${i}"><use href="#p${i}"/></clipPath>`);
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
            body.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c.line}"/>`);
        } else if (detail.eye) {
            // Un œil en amande, incliné vers le museau ; clair sur la pièce noire.
            const [cx, cy] = detail.eye;
            body.push(`<path d="M${f(cx - 3.6)} ${f(cy + 1)}Q${f(cx - 0.6)} ${f(cy - 3)} ${f(cx + 3.4)} ${f(cy - 1.4)}Q${f(cx + 0.8)} ${f(cy + 2.6)} ${f(cx - 3.6)} ${f(cy + 1)}Z" fill="${c.eye}"/>`);
        } else {
            body.push(`<path d="${detail.d}" fill="none" stroke="${c.detail}" stroke-width="${detail.stroke}" stroke-linecap="round" stroke-linejoin="round"/>`);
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

// Le logo : le loup blanc dans une arche terre cuite, sur le fond de l'appli (public/icon.svg).
const wolf = svg('w', 'N').replace('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">', '<svg x="91" y="108" width="330" height="330" viewBox="0 0 100 100">').trimEnd();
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
console.log('Logo écrit dans public/icon.svg');
