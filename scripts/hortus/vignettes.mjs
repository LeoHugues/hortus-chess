// Les vignettes du jeu Hortus : node scripts/hortus/vignettes.mjs (relancé par scripts/build-hortus-pieces.mjs)
//
// Hors de l'échiquier, les pièces Hortus posent dans des arches (sur une ombre), des avatars et les jalons du
// parcours (board.css : .arch, .avatar, .path-node). Sur l'échiquier, leur pied est à 90 sur 100, au ras de la
// case ; dans une vignette, ce pied large tombait sous l'ombre et le loup, dont la tête déborde à gauche du pied,
// paraissait décalé. Chaque vignette est la pièce elle-même, cadrée autrement (seule la viewBox change) :
// - centrée sur la largeur de son dessin (le contour, reflets et ombres compris dedans) ;
// - le bas du pied (90 + le demi-trait) à BASE sur 100, pour se poser au milieu de l'ombre des arches.
// Écrit public/pieces/_vignettes/*.svg (le « _ » les tient hors de la liste des jeux, build-piece-css.mjs).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { f } from './geo.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = join(ROOT, 'public', 'pieces', 'hortus');
const OUT = join(ROOT, 'public', 'pieces', '_vignettes');
const BASE = 87.5, FOOT = 91.4;

mkdirSync(OUT, { recursive: true });
for (const color of ['w', 'b']) {
    for (const piece of ['K', 'Q', 'R', 'B', 'N', 'P']) {
        const svg = readFileSync(join(SOURCE, `${color}${piece}.svg`), 'utf8');
        // La largeur du dessin : les points des contours (les chemins nommés des <defs>), extrémités et points de
        // contrôle (qui ne dépassent la courbe que de peu), sauf les arcs, comptés par leur rayon autour de leurs bouts.
        let x0 = Infinity, x1 = -Infinity;
        const see = (x, r = 0) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); };
        for (const [, d] of svg.matchAll(/<path id="p\d+" d="([^"]+)"/g)) {
            let x = 0;
            for (const [, command, args] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
                const n = (args.match(/-?\d*\.?\d+/g) ?? []).map(Number);
                if (command === 'A') {
                    for (let i = 0; i + 6 < n.length; i += 7) { see(x, n[i]); x = n[i + 5]; see(x, n[i]); }
                } else if (command === 'H') {
                    for (const v of n) see((x = v));
                } else if (command === 'V' || command === 'Z') {
                    continue;
                } else {
                    for (let i = 0; i + 1 < n.length; i += 2) see((x = n[i]));
                }
            }
        }
        const dx = (x0 + x1) / 2 - 50, dy = FOOT - BASE;
        writeFileSync(join(OUT, `${color}${piece}.svg`), svg
            .replace('viewBox="0 0 100 100"', `viewBox="${f(dx)} ${f(dy)} 100 100"`)
            .replace(/<!-- (Hortus · [^.]+)\./, '<!-- $1, en vignette (scripts/hortus/vignettes.mjs).'));
    }
}
console.log('Vignettes écrites dans public/pieces/_vignettes');
