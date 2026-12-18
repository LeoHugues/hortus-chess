// Le logo de Hortus Chess : node scripts/hortus/logo.mjs
// Le loup du cavalier Hortus (tete-loup.mjs), en buste, crème sur l'orange de l'appli : la silhouette pleine de
// notre pièce, l'œil en creux. Simple, lisible en petit, à nous.
// Écrit public/icon.svg, l'avant-plan de l'icône Android et son icône monochrome (à thème), et les petites icônes
// des notifications : celle de l'appli Android (ic_notification.xml) et celle du site (public/badge.svg, à rendre en
// public/badge-96.png) ; le fond de l'icône Android est la couleur clay (android/app/src/main/res/values/colors.xml).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { f } from './geo.mjs';
import { wolfHead } from './tete-loup.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GROUND = '#E8692C', WOLF = '#FBF3E6';

const { R, EYE, HEAD } = wolfHead(8);
// L'œil est un trou dans la silhouette (pair-impair) : le fond y paraît, et l'icône à thème le garde.
const WOLF_PATH = HEAD + R(EYE);

// Cadrage : la boîte du buste (points du tracé), centrée un peu haut, à 62 % du carré : l'encolure, coupée
// net, descend jusqu'au bas de la zone sûre.
const numbers = [...HEAD.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]);
const xs = numbers.map((p) => p[0]), ys = numbers.map((p) => p[1]);
const BOX = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
const S = f(318 / Math.max(BOX[2] - BOX[0], BOX[3] - BOX[1]));
const TX = f(256 - ((BOX[0] + BOX[2]) / 2) * S), TY = f(250 - ((BOX[1] + BOX[3]) / 2) * S);

writeFileSync(join(ROOT, 'public', 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <!-- Hortus Chess : le loup du cavalier Hortus, crème sur l’orange de l’appli. Dessiné par scripts/hortus/logo.mjs. -->
  <rect width="512" height="512" rx="112" fill="${GROUND}"/>
  <g transform="translate(${TX} ${TY}) scale(${S})">
    <path d="${WOLF_PATH}" fill="${WOLF}" fill-rule="evenodd"/>
  </g>
</svg>
`);

// Android : le même buste, réduit aux trois quarts pour la zone sûre de l'icône adaptative.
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
            <path android:fillColor="${color}" android:fillType="evenOdd" android:pathData="${WOLF_PATH}" />
        </group>
    </group>
</vector>
`;
writeFileSync(join(RES, 'ic_launcher_foreground.xml'), vector('Le loup de public/icon.svg, centré dans la zone sûre de l’icône adaptative (fond : @color/clay).', WOLF));
writeFileSync(join(RES, 'ic_launcher_monochrome.xml'), vector('Le même buste pour l’icône à thème : le système le teinte.', '#FFFFFF'));

// Les notifications : le buste seul, blanc sur transparent (le système n'en garde que la forme et la teinte), aussi
// grand que le carré le permet. Android veut un vecteur de 24 dp ; le navigateur, une image (badge du service worker).
const SN = f(470 / Math.max(BOX[2] - BOX[0], BOX[3] - BOX[1]));
const NX = f(256 - ((BOX[0] + BOX[2]) / 2) * SN), NY = f(256 - ((BOX[1] + BOX[3]) / 2) * SN);
writeFileSync(join(RES, 'ic_notification.xml'), `<?xml version="1.0" encoding="utf-8"?>
<!-- La petite icône des notifications (Push.kt) : le loup du logo, blanc, qu’Android teinte. Écrit par scripts/hortus/logo.mjs. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="512"
    android:viewportHeight="512">
    <group android:translateX="${NX}" android:translateY="${NY}" android:scaleX="${SN}" android:scaleY="${SN}">
        <path android:fillColor="#FFFFFF" android:fillType="evenOdd" android:pathData="${WOLF_PATH}" />
    </group>
</vector>
`);
writeFileSync(join(ROOT, 'public', 'badge.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <!-- La petite icône des notifications du site (public/sw.js) : le loup du logo, blanc sur transparent. Dessiné par scripts/hortus/logo.mjs. -->
  <g transform="translate(${NX} ${NY}) scale(${SN})">
    <path d="${WOLF_PATH}" fill="#FFFFFF" fill-rule="evenodd"/>
  </g>
</svg>
`);
console.log('Logo écrit dans public/icon.svg et public/badge.svg, icônes Android dans android/app/src/main/res/drawable');
