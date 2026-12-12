#!/usr/bin/env node
/*
 * Les contrastes du thème, au calcul (docs/refonte-ui.md, « Contrastes »).
 *
 * Lit les jetons de couleur de assets/styles/theme.css (`--color-*`, références `var()` comprises) et donne le
 * ratio WCAG 2 de chaque couple réellement utilisé dans l'interface, avec son seuil :
 *   7    texte courant (et texte doux) sur les plans 0 à 2 ;
 *   4,5  texte secondaire, texte coloré, encre sur les aplats, étiquettes teintées ;
 *   3    texte tertiaire (faint) et icônes seules porteuses de sens.
 *
 *   node scripts/contrast.mjs          le tableau, code de sortie 1 si un couple est sous son seuil
 *   node scripts/contrast.mjs --json   la même chose en JSON
 *
 * Sans dépendance.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(resolve(root, 'assets/styles/theme.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Every `--color-name: value;` declared in the file (the last one wins, as in CSS). */
const raw = new Map();
for (const [, name, value] of css.matchAll(/--color-([a-z0-9-]+)\s*:\s*([^;]+);/g)) raw.set(name, value.trim());

function hex(name, seen = new Set()) {
    const value = raw.get(name);
    if (value === undefined) throw new Error(`Jeton inconnu : --color-${name}`);
    const ref = value.match(/^var\(--color-([a-z0-9-]+)\)$/);
    if (ref) {
        if (seen.has(name)) throw new Error(`Référence circulaire : --color-${name}`);
        return hex(ref[1], seen.add(name));
    }
    if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`--color-${name} : « ${value} » n'est pas une couleur #RRGGBB`);
    return value.toUpperCase();
}

function luminance(color) {
    const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(color.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

const planes = ['ground', 'sheet', 'raised', 'float'];
const pairs = [];
const pair = (fg, bg, min, use) => pairs.push({ fg, bg, min, use });

// Texte sur les quatre plans (et la barre d'onglets).
for (const bg of planes) {
    const top = bg === 'float';
    pair('text', bg, top ? 4.5 : 7, 'texte courant');
    pair('soft', bg, top ? 4.5 : 7, 'texte doux (champs, libellés)');
    pair('muted', bg, 4.5, 'texte secondaire (méta, étiquettes)');
    pair('faint', bg, 3, 'texte tertiaire (numéros, chevrons)');
}
pair('muted', 'nav', 4.5, 'onglets inactifs');
pair('text', 'nav', 7, 'onglet actif');

// L'encre sur les aplats colorés : boutons, bulles, pastilles.
pair('ink', 'clay', 4.5, 'bouton principal');
pair('ink', 'clay-hover', 4.5, 'bouton principal survolé');
pair('ink', 'clay-press', 4.5, 'bouton principal appuyé');
pair('ink', 'sun', 4.5, 'XP, paliers');
pair('ink', 'sage', 4.5, 'réussite, nœud fait');
pair('ink', 'coral', 4.5, 'erreur, toast d’erreur');
pair('ink', 'text', 7, 'bulle, toast, pastille crème');
pair('ink', 'sand', 4.5, 'avatar sable');
pair('ink', 'lilac', 4.5, 'avatar lilas');
pair('ink', 'blush', 4.5, 'avatar pêche');

// Les étiquettes et les fonds teintés (tag-*, tone-*, notices).
for (const tone of ['sage', 'clay', 'sun', 'coral', 'lilac', 'sand']) {
    const fg = { sage: 'sage-soft', clay: 'clay-soft' }[tone] ?? tone;
    pair(fg, `${tone}-tint`, 4.5, `étiquette ${tone}`);
}
pair('text', 'sage-tint', 7, 'notice de réussite');
pair('text', 'coral-tint', 7, 'notice d’erreur');
pair('text', 'sun-tint', 7, 'notice soleil');
pair('soft', 'line', 4.5, 'étiquette neutre, compteur');
pair('text', 'clay-tint', 7, 'onglet actif sur sa pastille');

// Texte et icônes colorés posés directement sur les plans.
for (const bg of ['ground', 'sheet', 'raised']) {
    pair('clay-soft', bg, 4.5, 'lien');
    pair('coral', bg, 4.5, 'erreur, défaites');
    pair('sage-soft', bg, 4.5, 'victoires, réussite');
    pair('sun', bg, 4.5, 'premier de la ligue, XP');
}
pair('clay', 'nav', 3, 'icône de l’onglet actif');
pair('clay', 'clay-tint', 3, 'icône de l’onglet actif sur sa pastille');
pair('clay', 'sheet', 3, 'icône terre cuite, courbe');
pair('sage', 'sheet', 3, 'pastille de victoire');
pair('coral', 'sheet', 3, 'pastille de défaite');
pair('faint', 'sheet', 3, 'pastille de nulle');

const rows = pairs.map((p) => {
    const value = ratio(hex(p.fg), hex(p.bg));
    return { ...p, fgHex: hex(p.fg), bgHex: hex(p.bg), ratio: Math.round(value * 100) / 100, ok: value >= p.min };
});

if (process.argv.includes('--json')) {
    console.log(JSON.stringify(rows, null, 2));
} else {
    const pad = (s, n) => String(s).padEnd(n);
    console.log(`${pad('texte', 12)}${pad('fond', 12)}${pad('ratio', 8)}${pad('seuil', 7)}usage`);
    for (const r of rows) {
        console.log(`${pad(r.fg, 12)}${pad(r.bg, 12)}${pad(r.ratio.toFixed(2), 8)}${pad(`${r.ok ? '✓' : '✗'} ${r.min}`, 7)}${r.use}`);
    }
    // The planes' lightness (CIE L*): each plane should sit about 5 above the one below, to read without a border.
    const lightness = (color) => {
        const y = luminance(color);
        return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
    };
    console.log('\nPlans (L*) :');
    let previous = null;
    for (const name of [...planes.slice(0, 1), 'nav', ...planes.slice(1)]) {
        const l = lightness(hex(name));
        console.log(`  ${pad(name, 10)}${hex(name)}  L* ${l.toFixed(1)}${previous === null || name === 'nav' ? '' : `  (+${(l - previous).toFixed(1)})`}`);
        if (name !== 'nav') previous = l;
    }
    const bad = rows.filter((r) => !r.ok);
    console.log(bad.length ? `\n${bad.length} couple(s) sous leur seuil.` : `\n${rows.length} couples, tous au-dessus de leur seuil.`);
}
process.exitCode = rows.some((r) => !r.ok) ? 1 : 0;
