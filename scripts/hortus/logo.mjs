// Le logo de Hortus Chess : node scripts/hortus/logo.mjs
// Le loup du cavalier, d'un seul trait clair sur le fond de l'appli. Le trait part du fond de la mâchoire, suit le
// profil (menton, museau, front, oreille, crinière), puis le bout de la mèche se prolonge en un grand arc de
// cercle — le dos — qui passe à droite et en bas et s'arrête sous le menton.
// Écrit public/icon.svg, l'avant-plan de l'icône Android et son icône monochrome (à thème).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { f } from './geo.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GROUND = '#1A1613', LINE_COLOR = '#F6EAD4', WIDTH = 4.6;

// La tête du cavalier (scripts/hortus/loup.mjs), pivotée du même angle autour du même point.
const ANGLE = 8, PIVOT = [50, 15];
const R = (d) => {
    const r = (ANGLE * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    return d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => {
        const dx = x - PIVOT[0], dy = y - PIVOT[1];
        return `${f(PIVOT[0] + dx * c - dy * s)} ${f(PIVOT[1] + dx * s + dy * c)}`;
    });
};
const pt = (x, y) => R(`${x} ${y}`).split(' ').map(Number);

// Le profil, lissé pour le trait épais (menton, chanfrein, front, oreille), puis la mèche de crinière.
const JAW = 'C43.15 55.61 36.9 58.32 33.59 62.57';
const CHIN = 'C31.6 63.9 28.6 63.4 26.4 62.6C24.6 62.2 19.6 61.2 17.6 59.9C16.9 59.4 16.9 59 17.38 58.22';
const SNOUT = 'C19.4 54.6 22.6 49.8 24.4 46.8C25.6 44.6 25.3 41.4 26.1 37.84';
const BROW = 'C28.4 33.6 31.4 30.6 34 27.8C36.8 24.6 38.8 20.4 40.6 16.6C42 13.4 44.2 9 45.04 8';
const EAR = 'C45.6 7.9 47.2 9.8 48 11.6C48.8 13.6 49.2 16.6 50.46 18.05';
const MANE = 'C54.28 16.12 55.86 15.73 58.2 15.24C61.24 14.61 68.86 16.09 71.96 18.13C72.74 18.65 74 19.84 74.97 20.52C76.48 21.58 76.6 21.75 75.88 21.71C73.01 21.57 65.14 23.09 65.27 23.76C65.3 23.89 65.95 24.2 66.71 24.47';
const EYE = 'M33.37 44.03C33.9 43.39 34.75 40.78 34.92 39.32C34.99 38.73 34.88 38.55 34.48 38.63C33.91 38.74 31.46 40.55 30.59 41.5C30.06 42.08 29.8 44.59 30.22 45.05C30.59 45.45 32.8 44.74 33.37 44.03Z';

// Le grand arc : tangent au bout de la mèche (même direction), de rayon 30, jusqu'à 150° (sous le menton).
const [jx, jy] = pt(46.98, 56.75);
const [mx, my] = pt(66.71, 24.47);
const th = Math.atan2(0.27, 0.76) + (ANGLE * Math.PI) / 180;
const r = 30, C = [mx - Math.sin(th) * r, my + Math.cos(th) * r];
const a0 = (Math.atan2(my - C[1], mx - C[0]) * 180) / Math.PI, a1 = 150;
const end = [C[0] + r * Math.cos((a1 * Math.PI) / 180), C[1] + r * Math.sin((a1 * Math.PI) / 180)];
const large = ((((a1 - a0) % 360) + 360) % 360) > 180 ? 1 : 0;
const LINE = `M${f(jx)} ${f(jy)}` + R(JAW + CHIN + SNOUT + BROW + EAR + MANE) + `A${r} ${r} 0 ${large} 1 ${f(end[0])} ${f(end[1])}`;
const EYE_R = R(EYE);

// Cadrage : le dessin centré dans le carré de 512, assez petit pour la zone sûre des icônes masquables.
const BOX = [10, 6, C[0] + r, C[1] + r];
const S = f(350 / Math.max(BOX[2] - BOX[0], BOX[3] - BOX[1]));
const TX = f(256 - ((BOX[0] + BOX[2]) / 2) * S), TY = f(256 - ((BOX[1] + BOX[3]) / 2) * S);

writeFileSync(join(ROOT, 'public', 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <!-- Hortus Chess : le loup du cavalier Hortus, d’un seul trait clair sur fond sombre. Dessiné par scripts/hortus/logo.mjs. -->
  <rect width="512" height="512" rx="112" fill="${GROUND}"/>
  <g transform="translate(${TX} ${TY}) scale(${S})" fill="none" stroke="${LINE_COLOR}" stroke-width="${WIDTH}" stroke-linecap="round" stroke-linejoin="round">
    <path d="${LINE}"/>
    <path d="${EYE_R}" fill="${LINE_COLOR}" stroke="none"/>
  </g>
</svg>
`);

// Android : le même trait, réduit aux trois quarts pour la zone sûre de l'icône adaptative.
const RES = join(ROOT, 'android', 'app', 'src', 'main', 'res', 'drawable');
const vector = (comment, color) => `<?xml version="1.0" encoding="utf-8"?>
<!-- ${comment} Écrit par scripts/hortus/logo.mjs. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="512"
    android:viewportHeight="512">
    <group android:scaleX="0.75" android:scaleY="0.75" android:pivotX="256" android:pivotY="256">
        <group android:translateX="${TX}" android:translateY="${TY}" android:scaleX="${S}" android:scaleY="${S}">
            <path android:strokeColor="${color}" android:strokeWidth="${WIDTH}" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="${LINE}" />
            <path android:fillColor="${color}" android:pathData="${EYE_R}" />
        </group>
    </group>
</vector>
`;
writeFileSync(join(RES, 'ic_launcher_foreground.xml'), vector('Le loup de public/icon.svg, d’un seul trait, centré dans la zone sûre de l’icône adaptative.', LINE_COLOR));
writeFileSync(join(RES, 'ic_launcher_monochrome.xml'), vector('Le même trait pour l’icône à thème : le système le teinte.', '#FFFFFF'));
console.log('Logo écrit dans public/icon.svg, icônes Android dans android/app/src/main/res/drawable');
